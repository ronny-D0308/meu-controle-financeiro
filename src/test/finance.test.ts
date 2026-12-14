import { describe, expect, it } from "vitest";
import { keepPastAmounts, overdueBefore, parseMoney, occurrencesFor, type Data, type Entry } from "@/lib/finance";

const base = (e: Partial<Entry>): Entry => ({ id: "a", type: "despesa", description: "x", amount: 100, category: "Outros", freq: "fixa", startMonth: "2026-01", dueDay: 10, ...e });
const d = (entries: Entry[], extra: Partial<Data> = {}): Data => ({ entries, paid: {}, overrides: {}, ...extra });

describe("finance rules", () => {
  it("fixa repete a partir do mês inicial", () => {
    const data = d([base({})]);
    expect(occurrencesFor(data, "2025-12")).toHaveLength(0);
    expect(occurrencesFor(data, "2026-05")).toHaveLength(1);
  });
  it("variável só no mês da data", () => {
    const data = d([base({ freq: "variavel", date: "2026-03-15" })]);
    expect(occurrencesFor(data, "2026-03")).toHaveLength(1);
    expect(occurrencesFor(data, "2026-04")).toHaveLength(0);
  });
  it("parcelada vai até a última parcela com rótulo", () => {
    const data = d([base({ freq: "parcelada", installments: 7, paidBefore: 2 })]);
    expect(occurrencesFor(data, "2026-03")[0]?.label).toBe("3/7");
    expect(occurrencesFor(data, "2026-02")[0]?.paid).toBe(true);
    expect(occurrencesFor(data, "2026-08")).toHaveLength(0);
  });
  it("ajuste de valor da fixa afeta só um mês", () => {
    const data = d([base({})], { overrides: { "a|2026-02": 150 } });
    expect(occurrencesFor(data, "2026-02")[0]?.amount).toBe(150);
    expect(occurrencesFor(data, "2026-03")[0]?.amount).toBe(100);
  });
});

describe("correções", () => {
  it("lê valores com ponto ou vírgula", () => {
    expect(["106.43", "106,43", "1.500", "1.500,50", "R$ 90"].map(parseMoney)).toEqual([106.43, 106.43, 1500, 1500.5, 90]);
  });
  it("fixa encerrada para no último mês", () => {
    const data = d([base({ endMonth: "2026-03" })]);
    expect(occurrencesFor(data, "2026-03")).toHaveLength(1);
    expect(occurrencesFor(data, "2026-04")).toHaveLength(0);
  });
  it("acumula atrasadas de meses anteriores", () => {
    const data = d([base({})], { paid: { "a|2026-01": true } });
    expect(overdueBefore(data, "2026-04", "2026-04-05").map((o) => o.ym)).toEqual(["2026-02", "2026-03"]);
  });
  it("novo valor não altera meses passados", () => {
    const data = keepPastAmounts(d([base({})]), base({ amount: 200 }), "2026-03");
    const next = { ...data, entries: [base({ amount: 200 })] };
    expect(occurrencesFor(next, "2026-02")[0]?.amount).toBe(100);
    expect(occurrencesFor(next, "2026-03")[0]?.amount).toBe(200);
  });
  it("regra #1: novo valor de parcelada não altera parcelas passadas", () => {
    const old = base({ freq: "parcelada", installments: 6 });
    const data = keepPastAmounts(d([old]), { ...old, amount: 80 }, "2026-04");
    const next = { ...data, entries: [{ ...old, amount: 80 }] };
    expect(["2026-01", "2026-03", "2026-04", "2026-06"].map((m) => occurrencesFor(next, m)[0]?.amount)).toEqual([100, 100, 80, 80]);
  });
  it("regra #1: variável não gera histórico", () => {
    const old = base({ freq: "variavel", date: "2026-02-10" });
    const data = d([old]);
    expect(keepPastAmounts(data, { ...old, amount: 50 }, "2026-02")).toBe(data);
  });
});
