-- Minhas Finanças — schema do Supabase
-- Rode este arquivo inteiro no Supabase: SQL Editor > New query > colar > Run.
-- Pode ser executado mais de uma vez sem perder dados.
-- Banco criado antes do prefixo mf_? Rode database/rename_mf.sql em vez deste.

-- ---------------------------------------------------------------------------
-- Lançamentos (receitas e despesas)
-- ---------------------------------------------------------------------------
create table if not exists public.mf_entries (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type         text not null check (type in ('receita', 'despesa')),
  description  text not null check (char_length(description) between 1 and 200),
  amount       numeric(12, 2) not null check (amount >= 0),
  category     text not null check (char_length(category) between 1 and 50),
  freq         text not null check (freq in ('fixa', 'variavel', 'parcelada')),
  date         date,                                  -- variável
  due_day      smallint check (due_day between 1 and 31), -- fixa/parcelada
  start_month  text not null check (start_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  installments integer check (installments >= 1),
  paid_before  integer check (paid_before >= 0),
  end_month    text check (end_month ~ '^\d{4}-(0[1-9]|1[0-2])$'), -- fixa encerrada
  sort_order   integer check (sort_order >= 0),          -- posição escolhida no ranking
  note         text check (char_length(note) <= 500),    -- observação (avulsa)
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint mf_entries_variavel_tem_data check (freq <> 'variavel' or date is not null),
  constraint mf_entries_id_user_unique unique (id, user_id)
);
create index if not exists mf_entries_user_id_idx on public.mf_entries (user_id);
-- bancos criados antes da coluna de ordem
alter table public.mf_entries add column if not exists sort_order integer check (sort_order >= 0);
-- bancos criados antes da observação das avulsas (REGRAS.md #4)
alter table public.mf_entries add column if not exists note text check (char_length(note) <= 500);

-- ---------------------------------------------------------------------------
-- Dados por mês de cada lançamento: status pago/recebido e valor ajustado
-- (equivale às chaves `${id}|YYYY-MM` do app)
-- ---------------------------------------------------------------------------
create table if not exists public.mf_entry_months (
  entry_id uuid not null,
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ym       text not null check (ym ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  paid     boolean,                                   -- null = padrão do lançamento
  amount   numeric(12, 2) check (amount > 0),         -- null = valor padrão
  primary key (entry_id, ym),
  -- garante que o mês pertence a um lançamento do mesmo usuário
  foreign key (entry_id, user_id) references public.mf_entries (id, user_id) on delete cascade
);
create index if not exists mf_entry_months_user_id_idx on public.mf_entry_months (user_id);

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

-- ---------------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------------
create or replace function public.mf_set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists mf_entries_updated_at on public.mf_entries;
create trigger mf_entries_updated_at before update on public.mf_entries
  for each row execute function public.mf_set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: cada usuário só enxerga e altera os próprios dados
-- ---------------------------------------------------------------------------
alter table public.mf_entries      enable row level security;
alter table public.mf_entry_months enable row level security;
alter table public.mf_closed_months enable row level security;

-- visitantes sem login não têm acesso algum
revoke all on public.mf_entries, public.mf_entry_months, public.mf_closed_months from anon;
grant select, insert, update, delete on public.mf_entries, public.mf_entry_months, public.mf_closed_months to authenticated;

drop policy if exists "mf_entries: dono" on public.mf_entries;
create policy "mf_entries: dono" on public.mf_entries
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "mf_entry_months: dono" on public.mf_entry_months;
create policy "mf_entry_months: dono" on public.mf_entry_months
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "mf_closed_months: dono" on public.mf_closed_months;
create policy "mf_closed_months: dono" on public.mf_closed_months
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Importar backup: substitui todos os dados do usuário em uma única transação.
-- security invoker => roda com as permissões (e a RLS) de quem chamou.
-- ---------------------------------------------------------------------------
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
