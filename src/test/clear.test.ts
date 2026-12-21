import { describe, expect, it } from "vitest";
import {
  clearBeforeData,
  closeMonthData,
  monthBalance,
  type Data,
  type Entry,
} from "@/lib/finance";

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const entry = (over: Partial<Entry>): Entry => ({
  id: id(),
  type: "despesa",
  description: "Conta",
  amount: 100,
  category: "Outros",
  freq: "fixa",
  dueDay: 10,
  startMonth: "2026-08",
  ...over,
});

describe("regra #5: limpar meses anteriores", () => {
  const pao = entry({ freq: "variavel", date: "2026-11-03", startMonth: "2026-11" });
  const gasolina = entry({ freq: "variavel", date: "2027-01-05", startMonth: "2027-01" });
  const aluguel = entry({ description: "Aluguel" });
  const antiga = entry({ endMonth: "2026-10" });
  const tv = entry({ freq: "parcelada", installments: 8, paidBefore: 4, startMonth: "2026-10" });
  const fim = entry({ freq: "parcelada", installments: 2, startMonth: "2026-10" });
  const nova = entry({ startMonth: "2027-02" });
  const data: Data = {
    entries: [pao, gasolina, aluguel, antiga, tv, fim, nova],
    paid: { [`${aluguel.id}|2026-12`]: true, [`${aluguel.id}|2027-01`]: true },
    overrides: { [`${aluguel.id}|2026-09`]: 80, [`${aluguel.id}|2027-03`]: 120 },
  };

  it("apaga o que é anterior e ajusta fixas e parceladas em andamento", () => {
    const { data: out, report } = clearBeforeData(data, "2027-01");
    expect(report).toEqual({ removed: 3, fixas: 1, parceladas: 1, closed: 0 });
    expect(out.entries.map((e) => e.id)).toEqual([gasolina.id, aluguel.id, tv.id, nova.id]);
    expect(out.entries.find((e) => e.id === aluguel.id)?.startMonth).toBe("2027-01");
    // TV: 8 parcelas desde out/26, 3 já passaram (out, nov, dez) → 5 restantes; 4 pagas antes → 1
    expect(out.entries.find((e) => e.id === tv.id)).toMatchObject({
      startMonth: "2027-01",
      installments: 5,
      paidBefore: 1,
    });
    expect(out.paid).toEqual({ [`${aluguel.id}|2027-01`]: true });
    expect(out.overrides).toEqual({ [`${aluguel.id}|2027-03`]: 120 });
    expect(out.entries.find((e) => e.id === nova.id)).toBe(nova);
  });

  it("remove meses fechados anteriores e o saldo levado por eles", () => {
    const fechado = closeMonthData(
      {
        entries: [entry({ type: "receita", amount: 500, startMonth: "2026-12" })],
        paid: {},
        overrides: {},
      },
      "2026-12",
      true,
      new Date("2026-12-31T12:00:00Z"),
      () => "99999999-9999-4999-8999-999999999999",
    );
    expect(fechado.entries).toHaveLength(2);
    const { data: out, report } = clearBeforeData(fechado, "2027-01");
    expect(report.closed).toBe(1);
    expect(out.closed).toEqual({});
    expect(out.entries).toHaveLength(1);
    expect(monthBalance(out, "2027-01").carry).toBe(0);
  });

  it("não muda nada quando não há meses anteriores", () => {
    const { report } = clearBeforeData({ entries: [nova], paid: {}, overrides: {} }, "2027-01");
    expect(report).toEqual({ removed: 0, fixas: 0, parceladas: 0, closed: 0 });
  });
});
