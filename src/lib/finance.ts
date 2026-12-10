import { useSyncExternalStore } from "react";

export type EntryType = "receita" | "despesa";
export type Freq = "fixa" | "variavel" | "parcelada";
export interface Entry {
  id: string;
  type: EntryType;
  description: string;
  amount: number;
  category: string;
  freq: Freq;
  date?: string; // YYYY-MM-DD (variável)
  dueDay?: number; // fixa/parcelada
  startMonth: string; // YYYY-MM
  installments?: number;
  paidBefore?: number;
  endMonth?: string; // YYYY-MM (fixa encerrada)
}
export interface Data {
  entries: Entry[];
  paid: Record<string, boolean>; // `${id}|${ym}`
  overrides: Record<string, number>;
}
export interface Occurrence {
  entry: Entry;
  ym: string;
  amount: number;
  due: string; // YYYY-MM-DD
  paid: boolean;
  label?: string | undefined;
  key: string;
}

export const EXPENSE_CATEGORIES = ["Moradia", "Mercado", "Transporte", "Contas", "Dívidas", "Família", "Lazer", "Outros"];
export const INCOME_CATEGORIES = ["Salário", "Extra", "Outros"];

const pad = (n: number) => String(n).padStart(2, "0");
export const ymOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const todayStr = () => { const d = new Date(); return `${ymOf(d)}-${pad(d.getDate())}`; };
export function addMonths(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y ?? 2000, (m ?? 1) - 1 + n, 1);
  return ymOf(d);
}
export function monthDiff(a: string, b: string) {
  const [ay, am] = a.split("-").map(Number);
  const [by, bm] = b.split("-").map(Number);
  return ((by ?? 0) - (ay ?? 0)) * 12 + ((bm ?? 0) - (am ?? 0));
}
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export function monthLabel(ym: string, short = false) {
  const [y, m] = ym.split("-").map(Number);
  const name = MONTHS[(m ?? 1) - 1] ?? "";
  return short ? `${name.slice(0, 3)}/${String(y).slice(2)}` : `${name} ${y}`;
}
export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const fmtDate = (s: string) => { const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };

export function dueFor(ym: string, day: number) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y ?? 2000, m ?? 1, 0).getDate();
  return `${ym}-${pad(Math.min(Math.max(day, 1), last))}`;
}

export function occurrencesFor(data: Data, ym: string): Occurrence[] {
  const out: Occurrence[] = [];
  for (const e of data.entries) {
    const key = `${e.id}|${ym}`;
    let due: string | undefined;
    let label: string | undefined;
    let preset = false;
    if (e.freq === "variavel") {
      if (!e.date || e.date.slice(0, 7) !== ym) continue;
      due = e.date;
    } else {
      const diff = monthDiff(e.startMonth, ym);
      if (diff < 0) continue;
      if (e.freq === "fixa" && e.endMonth && ym > e.endMonth) continue;
      due = dueFor(ym, e.dueDay ?? 1);
      if (e.freq === "parcelada") {
        const total = e.installments ?? 1;
        const n = diff + 1;
        if (n > total) continue;
        label = `${n}/${total}`;
        preset = n <= (e.paidBefore ?? 0);
      }
    }
    const amount = e.freq === "fixa" ? (data.overrides[key] ?? e.amount) : e.amount;
    out.push({ entry: e, ym, amount, due, label, key, paid: data.paid[key] ?? preset });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

export function summary(data: Data, ym: string) {
  const occ = occurrencesFor(data, ym);
  const sum = (t: EntryType, f?: (o: Occurrence) => boolean) =>
    occ.filter((o) => o.entry.type === t && (!f || f(o))).reduce((s, o) => s + o.amount, 0);
  const receitas = sum("receita");
  const despesas = sum("despesa");
  return { occ, receitas, despesas, saldo: receitas - despesas, faltaPagar: sum("despesa", (o) => !o.paid) };
}

export const isOverdue = (o: Occurrence, today = todayStr()) => !o.paid && o.due < today;

export function parseMoney(s: string) {
  const v = s.replace(/R\$|\s/g, "");
  if (v.includes(",")) return Number(v.replace(/\./g, "").replace(",", "."));
  // sem vírgula: "106.43" é decimal, "1.500" é milhar
  return Number(/^\d+\.\d{1,2}$/.test(v) ? v : v.replace(/\./g, ""));
}

/** Despesas vencidas e não pagas de meses anteriores a `ym`. */
export function overdueBefore(data: Data, ym: string, today = todayStr()) {
  const first = data.entries.map((e) => e.startMonth).sort()[0];
  const out: Occurrence[] = [];
  for (let m = first; m && m < ym; m = addMonths(m, 1))
    out.push(...occurrencesFor(data, m).filter((o) => o.entry.type === "despesa" && isOverdue(o, today)));
  return out;
}

/** Ao mudar o valor de uma fixa em `ym`, mantém o valor antigo nos meses anteriores. */
export function keepPastAmounts(data: Data, next: Entry, ym: string): Data {
  const old = data.entries.find((e) => e.id === next.id);
  if (old?.freq !== "fixa" || next.freq !== "fixa" || old.amount === next.amount) return data;
  const overrides = { ...data.overrides };
  for (let m = old.startMonth; m < ym; m = addMonths(m, 1)) overrides[`${old.id}|${m}`] ??= old.amount;
  return { ...data, overrides };
}

// ---- store ----
const KEY = "financas-v1";
const empty: Data = { entries: [], paid: {}, overrides: {} };
let data: Data = empty;
let loaded = false;
let month = "";
const listeners = new Set<() => void>();
let snap = { data, month };

function load() {
  if (loaded || typeof window === "undefined") return false;
  loaded = true;
  try { const raw = localStorage.getItem(KEY); if (raw) data = normalize(JSON.parse(raw)); } catch { /* ignore */ }
  month = ymOf(new Date());
  snap = { data, month };
  return true;
}
function emit() { snap = { data, month }; listeners.forEach((l) => l()); }
function save(next: Data) { data = next; localStorage.setItem(KEY, JSON.stringify(data)); emit(); }

export function normalize(raw: unknown): Data {
  const r = raw as Partial<Data>;
  if (!r || !Array.isArray(r.entries)) throw new Error("Arquivo inválido");
  return { entries: r.entries, paid: r.paid ?? {}, overrides: r.overrides ?? {} };
}

const serverSnap = { data: empty, month: "" };
export function useFinance() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); if (load()) emit(); return () => listeners.delete(l); },
    () => snap,
    () => serverSnap,
  );
}

export const actions = {
  setMonth(m: string) { month = m; emit(); },
  upsert(e: Entry, fromMonth?: string) {
    if (fromMonth) data = keepPastAmounts(data, e, fromMonth);
    const exists = data.entries.some((x) => x.id === e.id);
    save({ ...data, entries: exists ? data.entries.map((x) => (x.id === e.id ? e : x)) : [...data.entries, e] });
  },
  remove(id: string) {
    const strip = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith(id + "|")));
    save({ entries: data.entries.filter((x) => x.id !== id), paid: strip(data.paid), overrides: strip(data.overrides) });
  },
  togglePaid(o: Occurrence) { save({ ...data, paid: { ...data.paid, [o.key]: !o.paid } }); },
  setOverride(key: string, value: number | null) {
    const overrides = { ...data.overrides };
    if (value === null) delete overrides[key]; else overrides[key] = value;
    save({ ...data, overrides });
  },
  exportJson() { return JSON.stringify(data, null, 2); },
  importJson(text: string) {
    const next = normalize(JSON.parse(text));
    const ok = next.entries.every((e) => e && typeof e.id === "string" && typeof e.description === "string" &&
      Number.isFinite(e.amount) && /^\d{4}-\d{2}$/.test(e.startMonth) &&
      ["receita", "despesa"].includes(e.type) && ["fixa", "variavel", "parcelada"].includes(e.freq));
    if (!ok) throw new Error("Arquivo inválido");
    save(next);
  },
};
