import { describe, expect, it } from "vitest";
import { expenseRanking, occurrencesFor, type Data, type Entry, type RankRow } from "@/lib/finance";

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
  freq: "fixa",
  dueDay: 5,
  startMonth: "2026-12",
});
const avulsa = (description: string, amount: number, day = 5): Entry => ({
  ...e("despesa", description, amount),
  freq: "variavel",
  date: `2026-12-${String(day).padStart(2, "0")}`,
});
const name = (r: RankRow) => (r.kind === "conta" ? r.occurrence.entry.description : "avulsas");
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
    expect(rows.map((r) => [name(r), r.amount, r.balance])).toEqual([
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
    expect(rows.map((r) => [name(r), r.balance])).toEqual([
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
    expect(rows.map((r) => [name(r), r.paid, r.balance])).toEqual([
      ["Feira", false, 700],
      ["Aluguel", true, 200],
    ]);
  });
  it("regra #4: despesas avulsas viram uma linha só, descontada de uma vez", () => {
    const rows = expenseRanking(
      occ([
        e("despesa", "Aluguel", 500),
        avulsa("Gasolina", 150, 20),
        avulsa("Pão", 12.5, 3),
        e("despesa", "Internet", 100),
      ]),
      1000,
    );
    expect(rows.map((r) => [name(r), r.amount, r.balance])).toEqual([
      ["Aluguel", 500, 500],
      ["avulsas", 162.5, 337.5],
      ["Internet", 100, 237.5],
    ]);
    const grupo = rows[1];
    expect(grupo?.kind === "avulsas" && grupo.items.map((o) => o.entry.description)).toEqual([
      "Pão",
      "Gasolina",
    ]);
  });
  it("regra #4: avulsas ficam depois das contas ordenadas e só vão ao fim quando todas pagas", () => {
    const pao = avulsa("Pão", 10);
    const agua = avulsa("Água", 15);
    const data = (paid: Record<string, boolean>): Data => ({
      entries: [{ ...e("despesa", "Luz", 5), sortOrder: 0 }, pao, agua, e("despesa", "Feira", 300)],
      paid,
      overrides: {},
    });
    const pend = expenseRanking(
      occurrencesFor(data({ [`${pao.id}|2026-12`]: true }), "2026-12"),
      1000,
    );
    expect(pend.map((r) => [name(r), r.paid])).toEqual([
      ["Luz", false],
      ["Feira", false],
      ["avulsas", false],
    ]);
    const pagas = expenseRanking(
      occurrencesFor(
        data({ [`${pao.id}|2026-12`]: true, [`${agua.id}|2026-12`]: true }),
        "2026-12",
      ),
      1000,
    );
    expect(pagas.map((r) => [name(r), r.paid])).toEqual([
      ["Luz", false],
      ["Feira", false],
      ["avulsas", true],
    ]);
  });
});
