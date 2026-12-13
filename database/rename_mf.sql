-- Minhas Finanças — renomeia o banco existente para o prefixo mf_
-- Rode UMA vez no Supabase (SQL Editor > New query > colar > Run), só se o banco foi criado
-- com os nomes antigos (entries / entry_months). Os dados, a RLS e as permissões são mantidos.
-- O site em produção só volta a funcionar quando a versão com os nomes mf_ estiver no ar.

begin;

alter table public.entries      rename to mf_entries;
alter table public.entry_months rename to mf_entry_months;

-- restrições (inclui chaves primárias e estrangeiras; renomeia também o índice de cada uma)
do $$
declare
  c record;
begin
  for c in
    select con.conname, rel.relname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace ns on ns.oid = rel.relnamespace
    where ns.nspname = 'public'
      and rel.relname in ('mf_entries', 'mf_entry_months')
      and con.conname not like 'mf\_%'
  loop
    execute format('alter table public.%I rename constraint %I to %I', c.relname, c.conname, 'mf_' || c.conname);
  end loop;
end $$;

alter index if exists public.entries_user_id_idx      rename to mf_entries_user_id_idx;
alter index if exists public.entry_months_user_id_idx rename to mf_entry_months_user_id_idx;

alter policy "entries: dono"      on public.mf_entries      rename to "mf_entries: dono";
alter policy "entry_months: dono" on public.mf_entry_months rename to "mf_entry_months: dono";

alter function public.set_updated_at() rename to mf_set_updated_at;
alter trigger entries_updated_at on public.mf_entries rename to mf_entries_updated_at;

-- a função de importação cita as tabelas pelo nome: é recriada com os nomes novos
drop function if exists public.import_backup(jsonb);

create or replace function public.mf_import_backup(payload jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'não autenticado';
  end if;

  delete from public.mf_entries where user_id = uid;

  insert into public.mf_entries (id, user_id, type, description, amount, category, freq, date,
                              due_day, start_month, installments, paid_before, end_month)
  select (e ->> 'id')::uuid, uid, e ->> 'type', e ->> 'description', (e ->> 'amount')::numeric,
         e ->> 'category', e ->> 'freq', (e ->> 'date')::date, (e ->> 'dueDay')::smallint,
         e ->> 'startMonth', (e ->> 'installments')::integer, (e ->> 'paidBefore')::integer,
         e ->> 'endMonth'
  from jsonb_array_elements(coalesce(payload -> 'entries', '[]'::jsonb)) as e;

  insert into public.mf_entry_months (entry_id, user_id, ym, paid, amount)
  select split_part(k.key, '|', 1)::uuid, uid, split_part(k.key, '|', 2), p.paid, o.amount
  from (
    select key from jsonb_object_keys(coalesce(payload -> 'paid', '{}'::jsonb)) as key
    union
    select key from jsonb_object_keys(coalesce(payload -> 'overrides', '{}'::jsonb)) as key
  ) as k
  left join lateral (select (payload -> 'paid' ->> k.key)::boolean as paid) as p on true
  left join lateral (select (payload -> 'overrides' ->> k.key)::numeric as amount) as o on true
  -- ignora chaves de lançamentos que não estão no backup
  where exists (select 1 from public.mf_entries x
                where x.user_id = uid and x.id::text = split_part(k.key, '|', 1));
end $$;

revoke all on function public.mf_import_backup(jsonb) from public, anon;
grant execute on function public.mf_import_backup(jsonb) to authenticated;

commit;
