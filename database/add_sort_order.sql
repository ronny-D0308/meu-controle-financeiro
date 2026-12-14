-- Minhas Finanças — adiciona a ordem escolhida no ranking de contas
-- Rode UMA vez no Supabase (SQL Editor > New query > colar > Run) ANTES de publicar a versão
-- que permite mudar a ordem. Não altera nenhum dado existente.

begin;

alter table public.mf_entries add column if not exists sort_order integer check (sort_order >= 0);

-- a importação de backup passa a gravar a ordem também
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
                              due_day, start_month, installments, paid_before, end_month, sort_order)
  select (e ->> 'id')::uuid, uid, e ->> 'type', e ->> 'description', (e ->> 'amount')::numeric,
         e ->> 'category', e ->> 'freq', (e ->> 'date')::date, (e ->> 'dueDay')::smallint,
         e ->> 'startMonth', (e ->> 'installments')::integer, (e ->> 'paidBefore')::integer,
         e ->> 'endMonth', (e ->> 'sortOrder')::integer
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
