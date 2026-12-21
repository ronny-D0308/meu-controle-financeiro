-- Minhas Finanças — fechamento de mês (REGRAS.md #3) e observação das avulsas (REGRAS.md #4)
-- Rode UMA vez no Supabase (SQL Editor > New query > colar > Run) ANTES de usar ou publicar a
-- versão com o botão "Fechar mês" e o campo de observação. Não altera nenhum dado existente.

begin;

-- Observação das despesas/receitas avulsas (REGRAS.md #4)
alter table public.mf_entries add column if not exists note text check (char_length(note) <= 500);

-- ---------------------------------------------------------------------------
-- Meses fechados (REGRAS.md #3): cópia congelada dos lançamentos do mês
-- ---------------------------------------------------------------------------
create table if not exists public.mf_closed_months (
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ym             text not null check (ym ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  closed_at      timestamptz not null default now(),
  items          jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  carry_entry_id uuid, -- lançamento "Saldo do mês anterior" criado no mês seguinte
  primary key (user_id, ym)
);

alter table public.mf_closed_months enable row level security;
revoke all on public.mf_closed_months from anon;
grant select, insert, update, delete on public.mf_closed_months to authenticated;

drop policy if exists "mf_closed_months: dono" on public.mf_closed_months;
create policy "mf_closed_months: dono" on public.mf_closed_months
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- a importação de backup passa a restaurar também os meses fechados e as observações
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
                              due_day, start_month, installments, paid_before, end_month, sort_order, note)
  select (e ->> 'id')::uuid, uid, e ->> 'type', e ->> 'description', (e ->> 'amount')::numeric,
         e ->> 'category', e ->> 'freq', (e ->> 'date')::date, (e ->> 'dueDay')::smallint,
         e ->> 'startMonth', (e ->> 'installments')::integer, (e ->> 'paidBefore')::integer,
         e ->> 'endMonth', (e ->> 'sortOrder')::integer, nullif(e ->> 'note', '')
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

  delete from public.mf_closed_months where user_id = uid;

  insert into public.mf_closed_months (ym, user_id, closed_at, items, carry_entry_id)
  select c.key, uid, (c.value ->> 'closedAt')::timestamptz, coalesce(c.value -> 'items', '[]'::jsonb),
         (c.value ->> 'carryEntryId')::uuid
  from jsonb_each(coalesce(payload -> 'closed', '{}'::jsonb)) as c;
end $$;

revoke all on function public.mf_import_backup(jsonb) from public, anon;
grant execute on function public.mf_import_backup(jsonb) to authenticated;

commit;
