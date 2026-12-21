import { describe, expect, it } from "vitest";
import { normalize, type Data, type Entry } from "@/lib/finance";
import { fromRows, planSync, toEntryRow } from "@/lib/sync";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const entry = (e: Partial<Entry> = {}): Entry => ({
  id: A,
  type: "despesa",
  description: "x",
  amount: 100,
  category: "Outros",
  freq: "fixa",
  startMonth: "2026-01",
  dueDay: 10,
  ...e,
});
const d = (entries: Entry[], extra: Partial<Data> = {}): Data => ({
  entries,
  paid: {},
  overrides: {},
  ...extra,
});

describe("validação de backup", () => {
  it("aceita dados válidos", () => {
    expect(
      normalize({
        entries: [entry()],
        paid: { [`${A}|2026-01`]: true },
        overrides: { [`${A}|2026-02`]: 150 },
      }).entries,
    ).toHaveLength(1);
    expect(
      normalize({
        entries: [{ ...entry({ freq: "variavel", date: "2026-03-15" }), dueDay: undefined }],
      }).paid,
    ).toEqual({});
  });
  it.each([
    ["id que não é UUID", { entries: [entry({ id: "a" })] }],
    [
      "parcelas inválidas",
      { entries: [entry({ freq: "parcelada", installments: "abc" as never })] },
    ],
    ["dia inválido", { entries: [entry({ dueDay: 40 })] }],
    ["avulsa sem data", { entries: [entry({ freq: "variavel" })] }],
    ["observação longa demais", { entries: [entry({ note: "x".repeat(501) })] }],
    ["mês malformado", { entries: [entry({ startMonth: "2026-13" })] }],
    ["valor negativo", { entries: [entry({ amount: -5 })] }],
    ["descrição vazia", { entries: [entry({ description: "" })] }],
    ["ids duplicados", { entries: [entry(), entry()] }],
    ["paid não booleano", { entries: [entry()], paid: { [`${A}|2026-01`]: "sim" } }],
    ["override inválido", { entries: [entry()], overrides: { [`${A}|2026-01`]: "x" } }],
    ["ordem negativa", { entries: [entry({ sortOrder: -1 })] }],
    ["sem entries", {}],
  ])("rejeita %s", (_, raw) => {
    expect(() => normalize(raw)).toThrow("Arquivo inválido");
  });
});

describe("conversão para o banco", () => {
  it("ida e volta preserva o lançamento e os dados por mês", () => {
    const e = entry({ endMonth: "2026-06", sortOrder: 2, note: "obs" });
    const row = toEntryRow(e);
    expect(row).toMatchObject({
      due_day: 10,
      start_month: "2026-01",
      end_month: "2026-06",
      date: null,
      installments: null,
      note: "obs",
    });
    const back = fromRows(
      [{ ...row, amount: "100.00" }],
      [
        { entry_id: A, ym: "2026-02", paid: true, amount: null },
        { entry_id: A, ym: "2026-03", paid: null, amount: "150.50" },
      ],
    );
    expect(back).toEqual({
      entries: [e],
      paid: { [`${A}|2026-02`]: true },
      overrides: { [`${A}|2026-03`]: 150.5 },
      closed: {},
    });
  });
});

describe("plano de sincronização", () => {
  const a = entry();
  const b = entry({ id: B });
  it("grava só o lançamento alterado", () => {
    const prev = d([a, b]);
    const changed = { ...b, amount: 200 };
    const plan = planSync(prev, { ...prev, entries: [a, changed] });
    expect(plan.upsertEntries).toEqual([changed]);
    expect(plan.deleteEntries).toEqual([]);
  });
  it("remove o lançamento sem apagar os meses um a um (cascata)", () => {
    const prev = d([a, b], { paid: { [`${B}|2026-01`]: true } });
    const plan = planSync(prev, d([a]));
    expect(plan.deleteEntries).toEqual([B]);
    expect(plan.deleteMonths).toEqual([]);
  });
  it("junta status e valor do mês na mesma linha e apaga quando os dois somem", () => {
    const k = `${A}|2026-02`;
    const prev = d([a], { overrides: { [k]: 150 } });
    expect(planSync(prev, { ...prev, paid: { [k]: true } }).upsertMonths).toEqual([
      { entry_id: A, ym: "2026-02", paid: true, amount: 150 },
    ]);
    expect(planSync(prev, { ...prev, overrides: {} }).deleteMonths).toEqual([
      { entry_id: A, ym: "2026-02" },
    ]);
  });
});
