import { describe, expect, it } from "vitest";
import {
  CARRY_DESCRIPTION,
  carryInto,
  closeMonthData,
  monthBalance,
  normalize,
  occurrencesFor,
  overdueBefore,
  reopenMonthData,
  type Data,
  type Entry,
} from "@/lib/finance";
import { planImport } from "@/lib/spreadsheet";
import { planSync } from "@/lib/sync";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const aluguel: Entry = {
  id: A,
  type: "despesa",
  description: "Aluguel",
  amount: 1000,
  category: "Moradia",
  freq: "fixa",
  startMonth: "2026-01",
  dueDay: 5,
};
const salario: Entry = {
  id: B,
  type: "receita",
  description: "Salário",
  amount: 3000,
  category: "Salário",
  freq: "fixa",
  startMonth: "2026-01",
  dueDay: 1,
};
const base: Data = { entries: [aluguel, salario], paid: {}, overrides: {}, closed: {} };
const fixedNow = new Date("2026-02-01T12:00:00Z");

describe("regra #3: fechar mês", () => {
  it("congela os lançamentos: editar ou excluir a fixa depois não muda o mês fechado", () => {
    const closed = closeMonthData(base, "2026-01", false, fixedNow);
    const edited: Data = {
      ...closed,
      entries: [{ ...aluguel, amount: 1500, description: "Aluguel novo" }],
    };
    expect(occurrencesFor(edited, "2026-01").map((o) => [o.entry.description, o.amount])).toEqual([
      ["Salário", 3000],
      ["Aluguel", 1000],
    ]);
    expect(occurrencesFor(edited, "2026-02").map((o) => o.amount)).toEqual([1500]);
  });

  it("aceitar levar o saldo cria 'Saldo do mês anterior' no mês seguinte, sem contar duas vezes", () => {
    const closed = closeMonthData(base, "2026-01", true, fixedNow, () => C);
    const carry = closed.entries.find((e) => e.id === C);
    expect(carry).toMatchObject({
      type: "receita",
      description: CARRY_DESCRIPTION,
      amount: 2000,
      date: "2026-02-01",
    });
    expect(closed.closed?.["2026-01"]?.carryEntryId).toBe(C);
    expect(closed.paid[`${C}|2026-02`]).toBe(true);
    // fevereiro: saldo anterior = 2000 (o lançamento), receitas do mês continuam 3000
    expect(monthBalance(closed, "2026-02")).toMatchObject({
      carry: 2000,
      receitas: 3000,
      despesas: 1000,
      saldoFinal: 4000,
    });
    expect(monthBalance(closed, "2026-03").carry).toBe(4000);
  });

  it("saldo negativo vira despesa", () => {
    const neg: Data = { ...base, entries: [aluguel] };
    const closed = closeMonthData(neg, "2026-01", true, fixedNow, () => C);
    expect(closed.entries.find((e) => e.id === C)).toMatchObject({ type: "despesa", amount: 1000 });
    expect(monthBalance(closed, "2026-02")).toMatchObject({
      carry: -1000,
      despesas: 1000,
      despesasComSaldo: 2000,
    });
  });

  it("não aceitar mantém o saldo no mês fechado e não passa adiante", () => {
    const closed = closeMonthData(base, "2026-01", false, fixedNow);
    expect(closed.entries).toHaveLength(2);
    expect(monthBalance(closed, "2026-01").saldoFinal).toBe(2000);
    expect(carryInto(closed, "2026-02")).toBe(0);
  });

  it("reabrir remove o saldo levado e volta ao cálculo automático", () => {
    const closed = closeMonthData(base, "2026-01", true, fixedNow, () => C);
    const reopened = reopenMonthData(closed, "2026-01");
    expect(reopened.closed).toEqual({});
    expect(reopened.entries.map((e) => e.id)).toEqual([A, B]);
    expect(reopened.paid).toEqual({});
    expect(carryInto(reopened, "2026-02")).toBe(2000);
  });

  it("contas pendentes de mês fechado não aparecem como atrasadas", () => {
    const closed = closeMonthData(base, "2026-01", false, fixedNow);
    expect(overdueBefore(base, "2026-02", "2026-02-10")).toHaveLength(1);
    expect(overdueBefore(closed, "2026-02", "2026-02-10")).toHaveLength(0);
  });

  it("sincroniza o mês fechado e o backup aceita meses fechados", () => {
    const closed = closeMonthData(base, "2026-01", true, fixedNow, () => C);
    const plan = planSync(base, closed);
    expect(plan.upsertClosed.map(([ym]) => ym)).toEqual(["2026-01"]);
    expect(plan.upsertEntries.map((e) => e.id)).toEqual([C]);
    expect(planSync(closed, reopenMonthData(closed, "2026-01")).deleteClosed).toEqual(["2026-01"]);
    expect(normalize(JSON.parse(JSON.stringify(closed))).closed?.["2026-01"]?.items).toHaveLength(
      2,
    );
  });

  it("importação de planilha pula linhas de mês fechado", () => {
    const closed = closeMonthData(base, "2026-01", false, fixedNow);
    const plan = planImport(
      closed,
      [
        ["Data", "Tipo", "Descrição", "Valor"],
        ["10/01/2026", "Despesa", "Feira", "50"],
      ],
      { type: "ambos" },
    );
    expect(plan.entries).toHaveLength(0);
    expect(plan.closedMonth).toBe(1);
  });
});
