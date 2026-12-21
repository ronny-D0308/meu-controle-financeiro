import type { Session } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { getSupabase } from "./supabase";
import { fromRows, isEmptyPlan, planSync, toClosedRow, toEntryRow, type ClosedRow, type EntryRow, type MonthRow, type SyncPlan } from "./sync";

export type EntryType = "receita" | "despesa";
/** "variavel" aparece na tela como "Avulsa": lançamento único numa data (gasto não programado). */
export type Freq = "fixa" | "variavel" | "parcelada";
export interface Entry {
  id: string;
  type: EntryType;
  description: string;
  amount: number;
  category: string;
  freq: Freq;
  date?: string; // YYYY-MM-DD (avulsa)
  dueDay?: number; // fixa/parcelada
  startMonth: string; // YYYY-MM
  installments?: number;
  paidBefore?: number;
  endMonth?: string; // YYYY-MM (fixa encerrada)
  sortOrder?: number; // posição escolhida no ranking de contas
  note?: string; // observação (avulsa, REGRAS.md #4)
}
export interface Data {
  entries: Entry[];
  paid: Record<string, boolean>; // `${id}|${ym}`
  overrides: Record<string, number>;
  /** Meses fechados (REGRAS.md #3), por YYYY-MM. */
  closed?: Record<string, ClosedMonth>;
}
/** Cópia congelada de um lançamento no mês em que o mês foi fechado. */
export interface ClosedItem {
  id: string;
  type: EntryType;
  description: string;
  category: string;
  freq: Freq;
  amount: number;
  due: string; // YYYY-MM-DD
  paid: boolean;
  label?: string;
  sortOrder?: number;
  note?: string;
}
export interface ClosedMonth {
  closedAt: string; // ISO
  items: ClosedItem[];
  /** Lançamento "Saldo do mês anterior" criado no mês seguinte ao fechar. */
  carryEntryId?: string;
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
/** Categoria reservada do lançamento criado ao levar o saldo de um mês fechado. */
export const CARRY_CATEGORY = "Saldo anterior";
export const CARRY_DESCRIPTION = "Saldo do mês anterior";
export const isCarry = (o: Occurrence) => o.entry.category === CARRY_CATEGORY;
export const isClosed = (data: Data, ym: string) => !!data.closed?.[ym];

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

function frozen(ym: string, c: ClosedMonth): Occurrence[] {
  return c.items.map((it) => {
    const entry: Entry = { id: it.id, type: it.type, description: it.description, amount: it.amount, category: it.category, freq: it.freq, startMonth: ym, date: it.due };
    if (it.sortOrder !== undefined) entry.sortOrder = it.sortOrder;
    if (it.note) entry.note = it.note;
    return { entry, ym, amount: it.amount, due: it.due, paid: it.paid, label: it.label, key: `${it.id}|${ym}` };
  });
}

export function occurrencesFor(data: Data, ym: string): Occurrence[] {
  // REGRAS.md #3: mês fechado mostra a cópia congelada, não muda com edições posteriores
  const closed = data.closed?.[ym];
  if (closed) return frozen(ym, closed).sort((a, b) => a.due.localeCompare(b.due));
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
    // REGRAS.md #1: fixas e parceladas guardam o valor antigo dos meses anteriores à edição
    const amount = e.freq === "variavel" ? e.amount : (data.overrides[key] ?? e.amount);
    out.push({ entry: e, ym, amount, due, label, key, paid: data.paid[key] ?? preset });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

export function summary(data: Data, ym: string) {
  const occ = occurrencesFor(data, ym);
  // o lançamento "Saldo do mês anterior" não é receita/despesa do mês: entra como saldo anterior
  const regular = occ.filter((o) => !isCarry(o));
  const sum = (t: EntryType, f?: (o: Occurrence) => boolean) =>
    regular.filter((o) => o.entry.type === t && (!f || f(o))).reduce((s, o) => s + o.amount, 0);
  const receitas = sum("receita");
  const despesas = sum("despesa");
  const carryIn = occ.filter(isCarry).reduce((s, o) => s + (o.entry.type === "receita" ? o.amount : -o.amount), 0);
  return { occ, receitas, despesas, carryIn, saldo: receitas - despesas, faltaPagar: sum("despesa", (o) => !o.paid) };
}

/** Primeiro mês com lançamentos ou fechamento. */
const firstMonth = (data: Data) => [...data.entries.map((e) => e.startMonth), ...Object.keys(data.closed ?? {})].sort()[0];

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * REGRAS.md #2/#3 — saldo que vem automaticamente dos meses anteriores ainda abertos: o saldo
 * final de cada mês passa para o seguinte. Um mês fechado zera essa conta: o saldo dele só segue
 * se o usuário aceitou levá-lo, como o lançamento "Saldo do mês anterior" no mês seguinte.
 */
export function carryInto(data: Data, ym: string): number {
  let total = 0;
  for (let m = firstMonth(data); m && m < ym; m = addMonths(m, 1)) {
    if (data.closed?.[m]) { total = 0; continue; }
    const s = summary(data, m);
    total += s.receitas - s.despesas + s.carryIn;
  }
  return round2(total);
}

/** Números do mês com o saldo anterior apresentado separadamente. */
export function monthBalance(data: Data, ym: string) {
  const s = summary(data, ym);
  const carry = round2(carryInto(data, ym) + s.carryIn);
  return {
    ...s,
    /** Saldo final do mês anterior (positivo ou negativo). */
    carry,
    /** Receitas do mês + saldo positivo do mês anterior. */
    receitasComSaldo: round2(s.receitas + Math.max(carry, 0)),
    /** Despesas do mês + saldo negativo do mês anterior. */
    despesasComSaldo: round2(s.despesas + Math.max(-carry, 0)),
    /** Só o mês: receitas − despesas. */
    saldoMes: round2(s.receitas - s.despesas),
    /** Saldo previsto ao fim do mês, já com o saldo anterior (vai para o próximo mês). */
    saldoFinal: round2(s.receitas - s.despesas + carry),
  };
}

interface RankBase {
  /** Valor descontado nesta linha. */
  amount: number;
  paid: boolean;
  /** Saldo depois de deduzir esta linha e as anteriores do ranking. */
  balance: number;
  /** Fração da receita do mês consumida pela linha (null sem receita). */
  share: number | null;
}
/** Uma conta (fixa ou parcelada) ou todas as despesas avulsas do mês juntas. */
export type RankRow =
  | (RankBase & { kind: "conta"; occurrence: Occurrence })
  | (RankBase & { kind: "avulsas"; items: Occurrence[] });

/**
 * Ranking das despesas do mês com saldo acumulado, a partir de `start`. As avulsas (gastos não
 * programados) entram numa linha só. Ordem: pendentes antes das pagas; dentro de cada grupo,
 * posição escolhida pelo usuário (sortOrder) e, sem ela, maior → menor valor.
 */
export function expenseRanking(occ: Occurrence[], receitas: number, start = receitas): RankRow[] {
  const despesas = occ.filter((o) => o.entry.type === "despesa" && !isCarry(o));
  const avulsas = despesas.filter((o) => o.entry.freq === "variavel");
  type Row =
    | Omit<Extract<RankRow, { kind: "conta" }>, "balance" | "share">
    | Omit<Extract<RankRow, { kind: "avulsas" }>, "balance" | "share">;
  type Item = { row: Row; order: number; name: string };
  const items: Item[] = despesas
    .filter((o) => o.entry.freq !== "variavel")
    .map((o) => ({
      row: { kind: "conta" as const, occurrence: o, amount: o.amount, paid: o.paid },
      order: o.entry.sortOrder ?? Infinity,
      name: o.entry.description,
    }));
  if (avulsas.length) {
    items.push({
      row: {
        kind: "avulsas" as const,
        items: [...avulsas].sort((a, b) => a.due.localeCompare(b.due)),
        amount: round2(avulsas.reduce((s, o) => s + o.amount, 0)),
        paid: avulsas.every((o) => o.paid),
      },
      order: Infinity,
      name: "Despesas avulsas",
    });
  }
  let balance = start;
  return items
    .sort((a, b) =>
      Number(a.row.paid) - Number(b.row.paid) ||
      a.order - b.order ||
      b.row.amount - a.row.amount ||
      a.name.localeCompare(b.name, "pt-BR"))
    .map(({ row }) => {
      balance = round2(balance - row.amount);
      return { ...row, balance, share: receitas > 0 ? row.amount / receitas : null } as RankRow;
    });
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
  const out: Occurrence[] = [];
  for (let m = firstMonth(data); m && m < ym; m = addMonths(m, 1)) {
    if (data.closed?.[m]) continue; // mês fechado não pode mais ser alterado
    out.push(...occurrencesFor(data, m).filter((o) => o.entry.type === "despesa" && !isCarry(o) && isOverdue(o, today)));
  }
  return out;
}

/**
 * REGRAS.md #1 — valores editados não alteram o histórico: ao mudar o valor de uma fixa ou
 * parcelada a partir de `ym`, os meses anteriores ficam com o valor antigo.
 */
export function keepPastAmounts(data: Data, next: Entry, ym: string): Data {
  const old = data.entries.find((e) => e.id === next.id);
  if (!old || old.freq === "variavel" || next.freq !== old.freq || old.amount === next.amount) return data;
  const overrides = { ...data.overrides };
  for (let m = old.startMonth; m < ym; m = addMonths(m, 1)) overrides[`${old.id}|${m}`] ??= old.amount;
  return { ...data, overrides };
}

/**
 * REGRAS.md #3 — fecha o mês: congela uma cópia dos lançamentos e, se `carry`, cria no mês
 * seguinte o lançamento "Saldo do mês anterior" com o saldo final (receita se positivo, despesa se negativo).
 */
export function closeMonthData(data: Data, ym: string, carry: boolean, now = new Date(), newId = () => crypto.randomUUID()): Data {
  if (data.closed?.[ym]) return data;
  const items: ClosedItem[] = occurrencesFor(data, ym).map((o) => {
    const it: ClosedItem = { id: o.entry.id, type: o.entry.type, description: o.entry.description, category: o.entry.category, freq: o.entry.freq, amount: o.amount, due: o.due, paid: o.paid };
    if (o.label) it.label = o.label;
    if (o.entry.sortOrder !== undefined) it.sortOrder = o.entry.sortOrder;
    if (o.entry.note) it.note = o.entry.note;
    return it;
  });
  const closedMonth: ClosedMonth = { closedAt: now.toISOString(), items };
  let { entries, paid } = data;
  const saldo = monthBalance(data, ym).saldoFinal;
  const next = addMonths(ym, 1);
  if (carry && saldo !== 0 && !data.closed?.[next]) {
    const e: Entry = { id: newId(), type: saldo > 0 ? "receita" : "despesa", description: CARRY_DESCRIPTION, amount: Math.abs(saldo), category: CARRY_CATEGORY, freq: "variavel", date: `${next}-01`, startMonth: next };
    entries = [...entries, e];
    paid = { ...paid, [`${e.id}|${next}`]: true }; // é saldo, não conta a pagar
    closedMonth.carryEntryId = e.id;
  }
  return { ...data, entries, paid, closed: { ...data.closed, [ym]: closedMonth } };
}

/** Reabre o mês: volta a ser calculado pelas contas atuais e remove o saldo levado ao mês seguinte. */
export function reopenMonthData(data: Data, ym: string): Data {
  const c = data.closed?.[ym];
  if (!c) return data;
  const closed = { ...data.closed };
  delete closed[ym];
  const id = c.carryEntryId;
  const carryEntry = id ? data.entries.find((e) => e.id === id) : undefined;
  // não mexe no saldo se o mês seguinte também já foi fechado
  if (!id || !carryEntry || closed[carryEntry.startMonth]) return { ...data, closed };
  const strip = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith(id + "|")));
  return { entries: data.entries.filter((e) => e.id !== id), paid: strip(data.paid), overrides: strip(data.overrides), closed };
}

export interface ClearReport {
  /** Lançamentos apagados (avulsas e contas que terminaram antes do mês). */
  removed: number;
  /** Fixas que passam a começar no mês escolhido. */
  fixas: number;
  /** Parceladas em andamento: recomeçam no mês escolhido com as parcelas que faltam. */
  parceladas: number;
  /** Meses fechados apagados. */
  closed: number;
}

/**
 * REGRAS.md #5 — apaga tudo o que é anterior a `ym`, para começar o controle nele. Avulsas e contas
 * encerradas antes somem; fixas passam a começar em `ym`; parceladas em andamento recomeçam em `ym`
 * só com as parcelas restantes. Status/valores por mês, meses fechados e o "Saldo do mês anterior"
 * vindo deles também saem. Nada de `ym` em diante muda.
 */
export function clearBeforeData(data: Data, ym: string): { data: Data; report: ClearReport } {
  const report: ClearReport = { removed: 0, fixas: 0, parceladas: 0, closed: 0 };
  const closed: Record<string, ClosedMonth> = {};
  const carryIds = new Set<string>();
  for (const [m, c] of Object.entries(data.closed ?? {})) {
    if (m >= ym) closed[m] = c;
    else {
      report.closed++;
      if (c.carryEntryId) carryIds.add(c.carryEntryId);
    }
  }
  const entries: Entry[] = [];
  for (const e of data.entries) {
    if (carryIds.has(e.id)) { report.removed++; continue; }
    if (e.freq === "variavel") {
      if ((e.date ?? e.startMonth).slice(0, 7) < ym) report.removed++;
      else entries.push(e);
      continue;
    }
    if (e.startMonth >= ym) { entries.push(e); continue; }
    if (e.freq === "fixa") {
      if (e.endMonth && e.endMonth < ym) { report.removed++; continue; }
      entries.push({ ...e, startMonth: ym });
      report.fixas++;
      continue;
    }
    const skip = monthDiff(e.startMonth, ym);
    const left = (e.installments ?? 1) - skip;
    if (left <= 0) { report.removed++; continue; }
    const next: Entry = { ...e, startMonth: ym, installments: left };
    const paidBefore = (e.paidBefore ?? 0) - skip;
    if (paidBefore > 0) next.paidBefore = paidBefore; else delete next.paidBefore;
    entries.push(next);
    report.parceladas++;
  }
  const ids = new Set(entries.map((e) => e.id));
  const keep = <T,>(o: Record<string, T>) =>
    Object.fromEntries(Object.entries(o).filter(([k]) => keyMonth(k) >= ym && ids.has(k.split("|")[0] ?? "")));
  return { data: { entries, paid: keep(data.paid), overrides: keep(data.overrides), closed }, report };
}

/** Mês (YYYY-MM) da chave `${id}|YYYY-MM`. */
const keyMonth = (key: string) => key.split("|")[1] ?? "";

// ---- validação (backup JSON) ----
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
const YMD = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown, min: number, max = Infinity) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
/** Tamanho máximo da observação (igual ao limite da coluna note no banco). */
export const NOTE_MAX = 500;
const optional = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || ok(v);

export function validEntry(raw: unknown): raw is Entry {
  if (!isObj(raw)) return false;
  const e = raw as Partial<Record<keyof Entry, unknown>>;
  return typeof e.id === "string" && UUID.test(e.id) &&
    (e.type === "receita" || e.type === "despesa") &&
    typeof e.description === "string" && e.description.length >= 1 && e.description.length <= 200 &&
    typeof e.category === "string" && e.category.length >= 1 && e.category.length <= 50 &&
    typeof e.amount === "number" && Number.isFinite(e.amount) && e.amount >= 0 &&
    (e.freq === "fixa" || e.freq === "variavel" || e.freq === "parcelada") &&
    typeof e.startMonth === "string" && YM.test(e.startMonth) &&
    (e.freq !== "variavel" || (typeof e.date === "string" && YMD.test(e.date))) &&
    optional(e.dueDay, (v) => isInt(v, 1, 31)) &&
    optional(e.installments, (v) => isInt(v, 1)) &&
    optional(e.paidBefore, (v) => isInt(v, 0)) &&
    optional(e.endMonth, (v) => typeof v === "string" && YM.test(v)) &&
    optional(e.sortOrder, (v) => isInt(v, 0)) &&
    optional(e.note, (v) => typeof v === "string" && v.length <= NOTE_MAX);
}

export function normalize(raw: unknown): Data {
  const fail = () => { throw new Error("Arquivo inválido"); };
  if (!isObj(raw)) return fail();
  const r = raw as { entries?: unknown; paid?: unknown; overrides?: unknown; closed?: unknown };
  if (!Array.isArray(r.entries) || !r.entries.every(validEntry)) return fail();
  const entries = r.entries as Entry[];
  if (new Set(entries.map((e) => e.id)).size !== entries.length) return fail();
  const paid = r.paid ?? {};
  const overrides = r.overrides ?? {};
  if (!isObj(paid) || !Object.values(paid).every((v) => typeof v === "boolean")) return fail();
  if (!isObj(overrides) || !Object.values(overrides).every((v) => typeof v === "number" && Number.isFinite(v) && v > 0)) return fail();
  const closed = r.closed ?? {};
  if (!isObj(closed) || !Object.entries(closed).every(([ym, c]) => YM.test(ym) && validClosed(c))) return fail();
  return { entries, paid: paid as Data["paid"], overrides: overrides as Data["overrides"], closed: closed as Data["closed"] & object };
}

function validClosed(raw: unknown): raw is ClosedMonth {
  if (!isObj(raw)) return false;
  const c = raw as Partial<Record<keyof ClosedMonth, unknown>>;
  if (typeof c.closedAt !== "string" || !Array.isArray(c.items)) return false;
  if (!optional(c.carryEntryId, (v) => typeof v === "string" && UUID.test(v))) return false;
  return c.items.every((x: unknown) => {
    if (!isObj(x)) return false;
    const it = x as Partial<Record<keyof ClosedItem, unknown>>;
    return typeof it.id === "string" && (it.type === "receita" || it.type === "despesa") &&
      typeof it.description === "string" && typeof it.category === "string" &&
      (it.freq === "fixa" || it.freq === "variavel" || it.freq === "parcelada") &&
      typeof it.amount === "number" && Number.isFinite(it.amount) && it.amount >= 0 &&
      typeof it.due === "string" && YMD.test(it.due) && typeof it.paid === "boolean" &&
      optional(it.label, (v) => typeof v === "string") && optional(it.sortOrder, (v) => isInt(v, 0)) &&
      optional(it.note, (v) => typeof v === "string" && v.length <= NOTE_MAX);
  });
}

// ---- store (Supabase) ----
export type AuthStatus = "loading" | "signedOut" | "ready" | "unconfigured";
const LEGACY_KEY = "financas-v1"; // dados da versão antiga, só no navegador
const PAGE = 1000; // limite padrão de linhas por consulta do Supabase

const empty: Data = { entries: [], paid: {}, overrides: {}, closed: {} };
let data: Data = empty;
let month = "";
let status: AuthStatus = "loading";
let userId: string | null = null;
let userEmail = "";
let error = "";
let legacy: Data | null = null;
let pending = 0;
let queue: Promise<void> = Promise.resolve();
let started = false;
const listeners = new Set<() => void>();

const makeSnap = () => ({ data, month, status, userEmail, error, legacy, syncing: pending > 0 });
let snap = makeSnap();
function emit() { snap = makeSnap(); listeners.forEach((l) => l()); }

function db() {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase não configurado");
  return sb;
}

async function fetchAll<T>(table: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const order = { mf_entries: "id", mf_entry_months: "entry_id", mf_closed_months: "ym" }[table] ?? "id";
    const { data: page, error: err } = await db().from(table).select("*").order(order).range(from, from + PAGE - 1);
    if (err) throw err;
    rows.push(...(page as T[]));
    if (page.length < PAGE) return rows;
  }
}

async function refresh() {
  try {
    const [entryRows, monthRows, closedRows] = await Promise.all([
      fetchAll<EntryRow>("mf_entries"),
      fetchAll<MonthRow>("mf_entry_months"),
      fetchAll<ClosedRow>("mf_closed_months"),
    ]);
    if (pending > 0) return; // uma gravação começou no meio: o próximo refresh acerta
    data = fromRows(entryRows, monthRows, closedRows);
  } catch (err) {
    console.error(err);
    error = "Não foi possível carregar seus dados. Verifique a conexão e tente novamente.";
  }
  emit();
}

function readLegacy(): Data | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    const d = raw ? normalize(JSON.parse(raw)) : null;
    return d && d.entries.length ? d : null;
  } catch { return null; }
}
/** Guarda os dados antigos com outro nome para não oferecer o envio de novo. */
function archiveLegacy() {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (raw) { localStorage.setItem(`${LEGACY_KEY}-migrado`, raw); localStorage.removeItem(LEGACY_KEY); }
  } catch { /* ignore */ }
  legacy = null;
}

async function onSession(session: Session | null) {
  if (!session) {
    userId = null; userEmail = ""; data = empty; status = "signedOut"; emit();
    return;
  }
  userEmail = session.user.email ?? "";
  if (session.user.id === userId) { emit(); return; } // só renovou o token
  userId = session.user.id;
  status = "loading"; emit();
  await refresh();
  legacy = readLegacy();
  status = "ready"; emit();
}

function init() {
  if (started || typeof window === "undefined") return false;
  started = true;
  month = ymOf(new Date());
  const sb = getSupabase();
  if (!sb) { status = "unconfigured"; return true; }
  // não chamar o Supabase dentro do callback (pode travar): adia com setTimeout
  sb.auth.onAuthStateChange((_event, session) => { setTimeout(() => void onSession(session), 0); });
  // ao voltar para a aba, busca o que outras abas/aparelhos gravaram
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && status === "ready" && pending === 0) void refresh();
  });
  return true;
}

/** Enfileira uma gravação; se falhar, avisa e recarrega do servidor. */
function enqueue(job: () => Promise<void>) {
  pending++; emit();
  let failed = false;
  const run = queue.then(job).catch((err: unknown) => {
    console.error(err);
    failed = true;
    error = "Não foi possível salvar a última alteração. Os dados foram recarregados do servidor.";
    throw err;
  }).finally(() => {
    pending--;
    if (failed && pending === 0) void refresh(); else emit();
  });
  queue = run.catch(() => {});
  return run;
}

async function applyPlan(p: SyncPlan) {
  const sb = db();
  const check = (r: { error: unknown }) => { if (r.error) throw r.error; };
  if (p.deleteEntries.length) check(await sb.from("mf_entries").delete().in("id", p.deleteEntries));
  if (p.upsertEntries.length) check(await sb.from("mf_entries").upsert(p.upsertEntries.map(toEntryRow)));
  if (p.upsertMonths.length) check(await sb.from("mf_entry_months").upsert(p.upsertMonths));
  for (const m of p.deleteMonths) check(await sb.from("mf_entry_months").delete().eq("entry_id", m.entry_id).eq("ym", m.ym));
  if (p.upsertClosed.length) check(await sb.from("mf_closed_months").upsert(p.upsertClosed.map(([ym, c]) => toClosedRow(ym, c))));
  if (p.deleteClosed.length) check(await sb.from("mf_closed_months").delete().in("ym", p.deleteClosed));
}

/** Atualiza a tela na hora e grava a diferença no Supabase em segundo plano. */
function commit(next: Data) {
  const plan = planSync(data, next);
  data = next;
  if (isEmptyPlan(plan)) { emit(); return; }
  void enqueue(() => applyPlan(plan)).catch(() => {});
}

async function replaceAll(next: Data) {
  await enqueue(async () => {
    const { error: err } = await db().rpc("mf_import_backup", { payload: next });
    if (err) throw err;
  });
  await refresh();
}

const serverSnap = makeSnap();
export function useFinance() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); if (init()) emit(); return () => listeners.delete(l); },
    () => snap,
    () => serverSnap,
  );
}

export const actions = {
  setMonth(m: string) { month = m; emit(); },
  upsert(e: Entry, fromMonth?: string) {
    const base = fromMonth ? keepPastAmounts(data, e, fromMonth) : data;
    const exists = base.entries.some((x) => x.id === e.id);
    commit({ ...base, entries: exists ? base.entries.map((x) => (x.id === e.id ? e : x)) : [...base.entries, e] });
  },
  remove(id: string) {
    const strip = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith(id + "|")));
    commit({ ...data, entries: data.entries.filter((x) => x.id !== id), paid: strip(data.paid), overrides: strip(data.overrides) });
  },
  togglePaid(o: Occurrence) {
    if (isClosed(data, o.ym)) return; // REGRAS.md #3
    commit({ ...data, paid: { ...data.paid, [o.key]: !o.paid } });
  },
  setOverride(key: string, value: number | null) {
    if (isClosed(data, keyMonth(key))) return; // REGRAS.md #3
    const overrides = { ...data.overrides };
    if (value === null) delete overrides[key]; else overrides[key] = value;
    commit({ ...data, overrides });
  },
  exportJson() { return JSON.stringify(data, null, 2); },
  /** Substitui todos os dados da conta pelo backup. */
  async importJson(text: string) {
    await replaceAll(normalize(JSON.parse(text)));
  },
  /** Envia os dados salvos no navegador pela versão antiga para a conta. */
  async uploadLegacy() {
    if (!legacy) return;
    await replaceAll(legacy);
    archiveLegacy(); emit();
  },
  dismissLegacy() { archiveLegacy(); emit(); },
  /** Grava a ordem escolhida no ranking: cada id recebe a posição em que aparece na lista. */
  reorder(ids: string[]) {
    const pos = new Map(ids.map((id, i) => [id, i]));
    commit({
      ...data,
      entries: data.entries.map((e) => {
        const p = pos.get(e.id);
        return p === undefined || e.sortOrder === p ? e : { ...e, sortOrder: p };
      }),
    });
  },
  /** Volta as contas informadas para a ordem automática (por valor). */
  clearOrder(ids: string[]) {
    const set = new Set(ids);
    commit({
      ...data,
      entries: data.entries.map((e) => {
        if (!set.has(e.id) || e.sortOrder === undefined) return e;
        const { sortOrder: _, ...rest } = e;
        return rest;
      }),
    });
  },
  /** Adiciona lançamentos importados de planilha (não apaga nada). */
  addEntries(entries: Entry[], paid: Record<string, boolean>) {
    if (!entries.length) return;
    commit({ ...data, entries: [...data.entries, ...entries], paid: { ...data.paid, ...paid } });
  },
  closeMonth(ym: string, carry: boolean) { commit(closeMonthData(data, ym, carry)); },
  reopenMonth(ym: string) { commit(reopenMonthData(data, ym)); },
  /** REGRAS.md #5 — apaga tudo antes de `ym`. */
  clearBefore(ym: string) { commit(clearBeforeData(data, ym).data); },
  dismissError() { error = ""; emit(); },
  async signIn(email: string, password: string) {
    const { error: err } = await db().auth.signInWithPassword({ email: email.trim(), password });
    if (!err) return null;
    if (err.message.toLowerCase().includes("invalid login")) return "E-mail ou senha incorretos.";
    if (err.message.toLowerCase().includes("email not confirmed")) return "Confirme seu e-mail antes de entrar.";
    return "Não foi possível entrar. Verifique a conexão e tente novamente.";
  },
  async signOut() { await queue; await db().auth.signOut(); },
};
