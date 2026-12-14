import { describe, expect, it } from "vitest";
import { expenseRanking, occurrencesFor, type Data, type Entry } from "@/lib/finance";

let n = 0;
const e = (
  type: Entry["type"],
  description: string,
  amount: number,
  category = "Outros",
): Entry => ({
  id: String(++n),
  type,
  description,
  amount,
  category,
  freq: "variavel",
  date: "2026-12-05",
  startMonth: "2026-12",
});
const occ = (entries: Entry[]) =>
  occurrencesFor({ entries, paid: {}, overrides: {} } as Data, "2026-12");

describe("ranking de contas", () => {
  it("desconta conta a conta, da maior para a menor, a partir da receita", () => {
    const rows = expenseRanking(
      occ([
        e("receita", "Salário", 3000),
        e("despesa", "Internet", 100, "Contas"),
        e("despesa", "Aluguel", 500, "Moradia"),
        e("despesa", "Feira", 300, "Mercado"),
        e("despesa", "Luz", 300, "Contas"),
      ]),
      3000,
    );
    expect(
      rows.map((r) => [r.occurrence.entry.description, r.occurrence.amount, r.balance]),
    ).toEqual([
      ["Aluguel", 500, 2500],
      ["Feira", 300, 2200],
      ["Luz", 300, 1900],
      ["Internet", 100, 1800],
    ]);
    expect(rows[0]?.share).toBeCloseTo(500 / 3000);
  });
  it("saldo pode ficar negativo e não há percentual sem receita", () => {
    const rows = expenseRanking(occ([e("despesa", "A", 100.1), e("despesa", "B", 0.2)]), 0);
    expect(rows.map((r) => r.balance)).toEqual([-100.1, -100.3]);
    expect(rows[0]?.share).toBeNull();
  });
  it("ignora receitas e devolve vazio sem despesas", () => {
    expect(expenseRanking(occ([e("receita", "Salário", 5000)]), 5000)).toEqual([]);
  });
  it("usa a ordem escolhida e deixa as contas sem posição no fim, por valor", () => {
    const rows = expenseRanking(
      occ([
        { ...e("despesa", "Aluguel", 500), sortOrder: 1 },
        { ...e("despesa", "Internet", 100), sortOrder: 0 },
        e("despesa", "Feira", 300),
        e("despesa", "Luz", 400),
      ]),
      3000,
    );
    expect(rows.map((r) => [r.occurrence.entry.description, r.balance])).toEqual([
      ["Internet", 2900],
      ["Aluguel", 2400],
      ["Luz", 2000],
      ["Feira", 1700],
    ]);
  });
  it("contas pagas vão para o fim e continuam no saldo", () => {
    const aluguel = e("despesa", "Aluguel", 500);
    const rows = expenseRanking(
      occurrencesFor(
        {
          entries: [aluguel, e("despesa", "Feira", 300)],
          paid: { [`${aluguel.id}|2026-12`]: true },
          overrides: {},
        },
        "2026-12",
      ),
      1000,
    );
    expect(rows.map((r) => [r.occurrence.entry.description, r.occurrence.paid, r.balance])).toEqual(
      [
        ["Feira", false, 700],
        ["Aluguel", true, 200],
      ],
    );
  });
});
