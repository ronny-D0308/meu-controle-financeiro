import type { Data, Entry } from "./finance";

/** Linha da tabela public.mf_entries. */
export interface EntryRow {
  id: string;
  type: Entry["type"];
  description: string;
  amount: number | string; // numeric pode vir como string
  category: string;
  freq: Entry["freq"];
  date: string | null;
  due_day: number | null;
  start_month: string;
  installments: number | null;
  paid_before: number | null;
  end_month: string | null;
  sort_order: number | null;
}
/** Linha da tabela public.mf_entry_months (status e valor ajustado de um mês). */
export interface MonthRow {
  entry_id: string;
  ym: string;
  paid: boolean | null;
  amount: number | string | null;
}

export const toEntryRow = (e: Entry): EntryRow => ({
  id: e.id,
  type: e.type,
  description: e.description,
  amount: e.amount,
  category: e.category,
  freq: e.freq,
  date: e.date ?? null,
  due_day: e.dueDay ?? null,
  start_month: e.startMonth,
  installments: e.installments ?? null,
  paid_before: e.paidBefore ?? null,
  end_month: e.endMonth ?? null,
  sort_order: e.sortOrder ?? null,
});

export function fromRows(entryRows: EntryRow[], monthRows: MonthRow[]): Data {
  const entries = entryRows.map((r): Entry => {
    const e: Entry = {
      id: r.id,
      type: r.type,
      description: r.description,
      amount: Number(r.amount),
      category: r.category,
      freq: r.freq,
      startMonth: r.start_month,
    };
    if (r.date !== null) e.date = r.date;
    if (r.due_day !== null) e.dueDay = r.due_day;
    if (r.installments !== null) e.installments = r.installments;
    if (r.paid_before !== null) e.paidBefore = r.paid_before;
    if (r.end_month !== null) e.endMonth = r.end_month;
    if (r.sort_order !== null) e.sortOrder = r.sort_order;
    return e;
  });
  const paid: Data["paid"] = {};
  const overrides: Data["overrides"] = {};
  for (const m of monthRows) {
    const key = `${m.entry_id}|${m.ym}`;
    if (m.paid !== null) paid[key] = m.paid;
    if (m.amount !== null) overrides[key] = Number(m.amount);
  }
  return { entries, paid, overrides };
}

export interface SyncPlan {
  deleteEntries: string[];
  upsertEntries: Entry[];
  upsertMonths: { entry_id: string; ym: string; paid: boolean | null; amount: number | null }[];
  deleteMonths: { entry_id: string; ym: string }[];
}

/** O que precisa ser gravado no banco para ir de `prev` a `next`. */
export function planSync(prev: Data, next: Data): SyncPlan {
  const before = new Map(prev.entries.map((e) => [e.id, e]));
  const nextIds = new Set(next.entries.map((e) => e.id));
  const plan: SyncPlan = {
    deleteEntries: prev.entries.filter((e) => !nextIds.has(e.id)).map((e) => e.id),
    // ações sempre criam um objeto novo para o lançamento alterado
    upsertEntries: next.entries.filter((e) => before.get(e.id) !== e),
    upsertMonths: [],
    deleteMonths: [],
  };
  const keys = new Set([
    ...Object.keys(prev.paid),
    ...Object.keys(prev.overrides),
    ...Object.keys(next.paid),
    ...Object.keys(next.overrides),
  ]);
  for (const key of keys) {
    const [entry_id = "", ym = ""] = key.split("|");
    if (!nextIds.has(entry_id)) continue; // removido: o banco apaga em cascata
    const paid = next.paid[key];
    const amount = next.overrides[key];
    if (paid === prev.paid[key] && amount === prev.overrides[key]) continue;
    if (paid === undefined && amount === undefined) plan.deleteMonths.push({ entry_id, ym });
    else plan.upsertMonths.push({ entry_id, ym, paid: paid ?? null, amount: amount ?? null });
  }
  return plan;
}

export const isEmptyPlan = (p: SyncPlan) =>
  !p.deleteEntries.length &&
  !p.upsertEntries.length &&
  !p.upsertMonths.length &&
  !p.deleteMonths.length;
