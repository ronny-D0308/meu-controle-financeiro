import { describe, expect, it } from "vitest";
import { occurrencesFor, type Data, type Entry } from "@/lib/finance";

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
