import { describe, expect, it } from "vitest";
import { carryInto, monthBalance, type Data, type Entry } from "@/lib/finance";

let n = 0;
const e = (type: Entry["type"], amount: number, ym: string): Entry => ({
  id: String(++n),
  type,
  description: `${type} ${ym}`,
  amount,
  category: "Outros",
  freq: "variavel",
  date: `${ym}-10`,
  startMonth: ym,
});
const d = (entries: Entry[]): Data => ({ entries, paid: {}, overrides: {} });

describe("regra #2: saldo passa para o próximo mês", () => {
  const data = d([
    e("receita", 3000, "2026-01"),
    e("despesa", 2000, "2026-01"), // jan: +1000
    e("receita", 1000, "2026-02"),
    e("despesa", 2500, "2026-02"), // fev: -1500 → acumulado -500
    e("receita", 4000, "2026-03"),
    e("despesa", 1000, "2026-03"),
  ]);
  it("acumula desde o primeiro mês com lançamentos", () => {
    expect(carryInto(data, "2026-01")).toBe(0);
    expect(carryInto(data, "2026-02")).toBe(1000);
    expect(carryInto(data, "2026-03")).toBe(-500);
  });
  it("saldo positivo anterior soma nas receitas, separado", () => {
    expect(monthBalance(data, "2026-02")).toMatchObject({
      receitas: 1000,
      receitasComSaldo: 2000,
      despesas: 2500,
      despesasComSaldo: 2500,
      saldoMes: -1500,
      saldoFinal: -500,
    });
  });
  it("saldo negativo anterior soma nas despesas, separado", () => {
    expect(monthBalance(data, "2026-03")).toMatchObject({
      carry: -500,
      receitas: 4000,
      receitasComSaldo: 4000,
      despesas: 1000,
      despesasComSaldo: 1500,
      saldoMes: 3000,
      saldoFinal: 2500,
    });
  });
  it("sem lançamentos não há saldo anterior", () => {
    expect(carryInto(d([]), "2026-05")).toBe(0);
  });
});
