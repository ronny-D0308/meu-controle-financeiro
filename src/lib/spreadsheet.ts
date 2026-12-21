import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  NOTE_MAX,
  addMonths,
  occurrencesFor,
  parseMoney,
  type Data,
  type Entry,
  type EntryType,
  type Freq,
  type Occurrence,
} from "./finance";

/** Filtro de tipo usado na exportação e na importação. */
export type TypeFilter = "ambos" | EntryType;

export const HEADERS = [
  "Data",
  "Tipo",
  "Descrição",
  "Categoria",
  "Frequência",
  "Parcela",
  "Valor",
  "Status",
  "Observação",
] as const;

export interface SheetRow {
  date: string; // YYYY-MM-DD
  type: EntryType;
  description: string;
  category: string;
  freq: Freq;
  label: string;
  amount: number;
  paid: boolean;
  note: string;
}

const TYPE_LABEL: Record<EntryType, string> = { receita: "Receita", despesa: "Despesa" };
const FREQ_LABEL: Record<Freq, string> = {
  fixa: "Fixa",
  variavel: "Avulsa",
  parcelada: "Parcelada",
};
export const statusLabel = (r: Pick<SheetRow, "type" | "paid">) =>
  r.paid ? (r.type === "receita" ? "Recebida" : "Paga") : "Pendente";

const inPeriod = (ym: string, from?: string, to?: string) =>
  (!from || ym >= from) && (!to || ym <= to);

// ---------------------------------------------------------------------------
// Exportação
// ---------------------------------------------------------------------------

/** Lançamentos (já desdobrados mês a mês) do período `from`..`to`, em ordem de data. */
export function exportRows(data: Data, from: string, to: string, type: TypeFilter): SheetRow[] {
  const [start, end] = from <= to ? [from, to] : [to, from];
  const out: SheetRow[] = [];
  for (let ym = start; ym <= end; ym = addMonths(ym, 1)) {
    for (const o of occurrencesFor(data, ym)) {
      if (type !== "ambos" && o.entry.type !== type) continue;
      out.push({
        date: o.due,
        type: o.entry.type,
        description: o.entry.description,
        category: o.entry.category,
        freq: o.entry.freq,
        label: o.label ?? "",
        amount: o.amount,
        paid: o.paid,
        note: o.entry.note ?? "",
      });
    }
  }
  return out;
}

export const brDate = (iso: string) => iso.split("-").reverse().join("/");
const brNumber = (v: number) => v.toFixed(2).replace(".", ",");

/** Valores em texto na ordem de HEADERS (CSV). */
export const rowCells = (r: SheetRow) => [
  brDate(r.date),
  TYPE_LABEL[r.type],
  r.description,
  r.category,
  FREQ_LABEL[r.freq],
  r.label,
  brNumber(r.amount),
  statusLabel(r),
  r.note,
];

/** CSV no padrão do Excel em português: separador `;`, vírgula decimal e BOM UTF-8. */
export function toCsv(rows: SheetRow[]): string {
  const esc = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [HEADERS.join(";"), ...rows.map((r) => rowCells(r).map(esc).join(";"))];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------
// Leitura de CSV
// ---------------------------------------------------------------------------

/** Decodifica o arquivo como UTF-8 ou, se não for, como Windows-1252 (CSV salvo pelo Excel). */
export function decodeText(buf: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const count = (c: string) => firstLine.split(c).length - 1;
  const sep = [";", "\t", ","].reduce((best, c) => (count(c) > count(best) ? c : best), ";");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Importação
// ---------------------------------------------------------------------------

export type Cell = string | number | boolean | Date | null | undefined;

export interface ImportPlan {
  entries: Entry[];
  paid: Record<string, boolean>;
  /** Linhas iguais a um lançamento que já existe (puladas). */
  duplicates: number;
  /** Linhas fora do período ou do tipo escolhidos (puladas). */
  filtered: number;
  /** Linhas de meses fechados (puladas, REGRAS.md #3). */
  closedMonth: number;
  /** Linhas com categoria desconhecida, gravadas como "Outros". */
  recategorized: number;
  errors: string[];
}

const norm = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const text = (c: Cell) =>
  c === null || c === undefined ? "" : c instanceof Date ? "" : String(c).trim();
const pad = (n: number) => String(n).padStart(2, "0");

function validYmd(y: number, m: number, d: number) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && y <= 2200 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
    ? `${y}-${pad(m)}-${pad(d)}`
    : null;
}

/** Aceita data do Excel (Date ou número de série), dd/mm/aaaa ou aaaa-mm-dd. */
export function parseDate(c: Cell): string | null {
  if (c instanceof Date)
    return Number.isNaN(c.getTime())
      ? null
      : validYmd(c.getUTCFullYear(), c.getUTCMonth() + 1, c.getUTCDate());
  if (typeof c === "number" && c > 0 && c < 100000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(c) * 86400000);
    return validYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  const s = text(c);
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return validYmd(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  return m ? validYmd(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

const parseAmount = (c: Cell) => (typeof c === "number" ? c : parseMoney(text(c)));
const parseType = (c: Cell): EntryType | null => {
  const s = norm(text(c));
  return s.startsWith("receita") ? "receita" : s.startsWith("despesa") ? "despesa" : null;
};
const PAID = new Set(["pago", "paga", "recebido", "recebida", "sim", "quitado", "quitada", "ok"]);
const cents = (v: number) => Math.round(v * 100);

/**
 * Transforma as linhas de uma planilha em lançamentos avulsos novos (REGRAS: nada é apagado).
 * Pula linhas iguais (tipo, data, descrição e valor) a um lançamento que já existe no mês.
 */
export function planImport(
  data: Data,
  table: Cell[][],
  opts: { from?: string; to?: string; type: TypeFilter },
): ImportPlan {
  const plan: ImportPlan = {
    entries: [],
    paid: {},
    duplicates: 0,
    filtered: 0,
    closedMonth: 0,
    recategorized: 0,
    errors: [],
  };
  const header = (table[0] ?? []).map((c) => norm(text(c)));
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const idx = {
    date: col("data", "vencimento"),
    type: col("tipo"),
    description: col("descricao"),
    category: col("categoria"),
    amount: col("valor"),
    status: col("status", "situacao"),
    note: col("observacao", "observacoes", "obs"),
  };
  const missing = (["date", "type", "description", "amount"] as const).filter((k) => idx[k] < 0);
  if (missing.length) {
    const names = { date: "Data", type: "Tipo", description: "Descrição", amount: "Valor" };
    throw new Error(
      `A primeira linha precisa ter as colunas: ${missing.map((k) => names[k]).join(", ")}.`,
    );
  }

  const existing = new Map<string, Set<string>>(); // ym -> assinaturas dos lançamentos do mês
  const sig = (type: EntryType, date: string, description: string, amount: number) =>
    `${type}|${date}|${norm(description)}|${cents(amount)}`;
  const monthSigs = (ym: string) => {
    let set = existing.get(ym);
    if (!set) {
      set = new Set(
        occurrencesFor(data, ym).map((o: Occurrence) =>
          sig(o.entry.type, o.due, o.entry.description, o.amount),
        ),
      );
      existing.set(ym, set);
    }
    return set;
  };

  table.slice(1).forEach((row, i) => {
    const line = i + 2;
    const at = (k: number) => (k >= 0 ? row[k] : undefined);
    if (row.every((c) => text(c) === "" && !(c instanceof Date) && typeof c !== "number")) return;
    const fail = (msg: string) => {
      plan.errors.push(`Linha ${line}: ${msg}`);
    };

    const date = parseDate(at(idx.date));
    if (!date) return fail("data inválida (use dd/mm/aaaa).");
    const type = parseType(at(idx.type));
    if (!type) return fail('tipo deve ser "Receita" ou "Despesa".');
    const description = text(at(idx.description));
    if (!description) return fail("descrição vazia.");
    if (description.length > 200) return fail("descrição com mais de 200 caracteres.");
    const amount = parseAmount(at(idx.amount));
    if (!(Number.isFinite(amount) && amount > 0)) return fail("valor inválido.");

    const ym = date.slice(0, 7);
    if (!inPeriod(ym, opts.from, opts.to) || (opts.type !== "ambos" && opts.type !== type)) {
      plan.filtered++;
      return;
    }
    if (data.closed?.[ym]) {
      plan.closedMonth++;
      return;
    }
    if (monthSigs(ym).has(sig(type, date, description, amount))) {
      plan.duplicates++;
      return;
    }

    const known = type === "despesa" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    const raw = text(at(idx.category));
    let category = known.find((k) => norm(k) === norm(raw));
    if (!category) {
      category = "Outros";
      if (raw) plan.recategorized++;
    }
    const entry: Entry = {
      id: crypto.randomUUID(),
      type,
      description,
      amount: cents(amount) / 100,
      category,
      freq: "variavel",
      date,
      startMonth: ym,
    };
    const note = text(at(idx.note)).slice(0, NOTE_MAX);
    if (note) entry.note = note;
    plan.entries.push(entry);
    if (PAID.has(norm(text(at(idx.status))))) plan.paid[`${entry.id}|${ym}`] = true;
  });
  return plan;
}
