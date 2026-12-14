import type { Session } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { getSupabase } from "./supabase";
import { fromRows, isEmptyPlan, planSync, toEntryRow, type EntryRow, type MonthRow, type SyncPlan } from "./sync";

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
  sortOrder?: number; // posição escolhida no ranking de contas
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
    // REGRAS.md #1: fixas e parceladas guardam o valor antigo dos meses anteriores à edição
    const amount = e.freq === "variavel" ? e.amount : (data.overrides[key] ?? e.amount);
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

export interface RankRow {
  occurrence: Occurrence;
  /** Saldo depois de deduzir esta conta e as anteriores do ranking. */
  balance: number;
  /** Fração da receita do mês consumida pela conta (null sem receita). */
  share: number | null;
}

/**
 * Ranking das despesas do mês, conta a conta, com saldo acumulado. Ordem: pendentes antes das
 * pagas; dentro de cada grupo, posição escolhida pelo usuário (sortOrder) e, sem ela, maior → menor valor.
 * começa na receita do mês e deduz cada conta em sequência.
 */
export function expenseRanking(occ: Occurrence[], receitas: number): RankRow[] {
  const cents = (v: number) => Math.round(v * 100) / 100;
  let balance = receitas;
  return occ
    .filter((o) => o.entry.type === "despesa")
    .sort((a, b) =>
      Number(a.paid) - Number(b.paid) ||
      (a.entry.sortOrder ?? Infinity) - (b.entry.sortOrder ?? Infinity) ||
      b.amount - a.amount ||
      a.entry.description.localeCompare(b.entry.description, "pt-BR"))
    .map((occurrence) => {
      balance = cents(balance - occurrence.amount);
      return { occurrence, balance, share: receitas > 0 ? occurrence.amount / receitas : null };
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
  const first = data.entries.map((e) => e.startMonth).sort()[0];
  const out: Occurrence[] = [];
  for (let m = first; m && m < ym; m = addMonths(m, 1))
    out.push(...occurrencesFor(data, m).filter((o) => o.entry.type === "despesa" && isOverdue(o, today)));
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

// ---- validação (backup JSON) ----
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
const YMD = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown, min: number, max = Infinity) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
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
    optional(e.sortOrder, (v) => isInt(v, 0));
}

export function normalize(raw: unknown): Data {
  const fail = () => { throw new Error("Arquivo inválido"); };
  if (!isObj(raw)) return fail();
  const r = raw as { entries?: unknown; paid?: unknown; overrides?: unknown };
  if (!Array.isArray(r.entries) || !r.entries.every(validEntry)) return fail();
  const entries = r.entries as Entry[];
  if (new Set(entries.map((e) => e.id)).size !== entries.length) return fail();
  const paid = r.paid ?? {};
  const overrides = r.overrides ?? {};
  if (!isObj(paid) || !Object.values(paid).every((v) => typeof v === "boolean")) return fail();
  if (!isObj(overrides) || !Object.values(overrides).every((v) => typeof v === "number" && Number.isFinite(v) && v > 0)) return fail();
  return { entries, paid: paid as Data["paid"], overrides: overrides as Data["overrides"] };
}

// ---- store (Supabase) ----
export type AuthStatus = "loading" | "signedOut" | "ready" | "unconfigured";
const LEGACY_KEY = "financas-v1"; // dados da versão antiga, só no navegador
const PAGE = 1000; // limite padrão de linhas por consulta do Supabase

const empty: Data = { entries: [], paid: {}, overrides: {} };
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
    const { data: page, error: err } = await db().from(table).select("*").order(table === "mf_entries" ? "id" : "entry_id").range(from, from + PAGE - 1);
    if (err) throw err;
    rows.push(...(page as T[]));
    if (page.length < PAGE) return rows;
  }
}

async function refresh() {
  try {
    const [entryRows, monthRows] = await Promise.all([fetchAll<EntryRow>("mf_entries"), fetchAll<MonthRow>("mf_entry_months")]);
    if (pending > 0) return; // uma gravação começou no meio: o próximo refresh acerta
    data = fromRows(entryRows, monthRows);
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
    commit({ entries: data.entries.filter((x) => x.id !== id), paid: strip(data.paid), overrides: strip(data.overrides) });
  },
  togglePaid(o: Occurrence) { commit({ ...data, paid: { ...data.paid, [o.key]: !o.paid } }); },
  setOverride(key: string, value: number | null) {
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
