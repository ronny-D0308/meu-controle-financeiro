import { describe, expect, it } from "vitest";
import type { Data, Entry } from "@/lib/finance";
import { decodeText, exportRows, parseCsv, parseDate, planImport, toCsv } from "@/lib/spreadsheet";

const ID = "11111111-1111-4111-8111-111111111111";
const fixa: Entry = {
  id: ID,
  type: "despesa",
  description: "Aluguel",
  amount: 1500,
  category: "Moradia",
  freq: "fixa",
  startMonth: "2026-01",
  dueDay: 5,
};
const salario: Entry = {
  id: "22222222-2222-4222-8222-222222222222",
  type: "receita",
  description: "Salário",
  amount: 5000,
  category: "Salário",
  freq: "fixa",
  startMonth: "2026-01",
  dueDay: 1,
};
const data: Data = { entries: [fixa, salario], paid: { [`${ID}|2026-02`]: true }, overrides: {} };

describe("exportação", () => {
  it("desdobra mês a mês no período e filtra por tipo", () => {
    const rows = exportRows(data, "2026-01", "2026-03", "despesa");
    expect(rows.map((r) => [r.date, r.amount, r.paid])).toEqual([
      ["2026-01-05", 1500, false],
      ["2026-02-05", 1500, true],
      ["2026-03-05", 1500, false],
    ]);
    expect(exportRows(data, "2026-02", "2026-02", "ambos")).toHaveLength(2);
  });
  it("gera CSV que volta igual pela leitura", () => {
    const csv = toCsv(exportRows(data, "2026-02", "2026-02", "despesa"));
    expect(csv.startsWith("\uFEFFData;Tipo;Descrição")).toBe(true);
    expect(parseCsv(csv)[1]).toEqual([
      "05/02/2026",
      "Despesa",
      "Aluguel",
      "Moradia",
      "Fixa",
      "",
      "1500,00",
      "Paga",
      "",
    ]);
  });
  it("regra #4: leva a observação da avulsa para a planilha e de volta", () => {
    const pao: Entry = {
      id: "33333333-3333-4333-8333-333333333333",
      type: "despesa",
      description: "Pão",
      amount: 12.5,
      category: "Alimentação",
      freq: "variavel",
      date: "2026-03-04",
      startMonth: "2026-03",
      note: "padaria; pão francês",
    };
    const csv = toCsv(
      exportRows({ entries: [pao], paid: {}, overrides: {} }, "2026-03", "2026-03", "ambos"),
    );
    expect(parseCsv(csv)[1]?.at(-1)).toBe("padaria; pão francês");
    const plan = planImport({ entries: [], paid: {}, overrides: {} }, parseCsv(csv), {
      type: "ambos",
    });
    expect(plan.entries[0]?.note).toBe("padaria; pão francês");
  });
  it("lê CSV com aspas, vírgula como separador e acentos em Windows-1252", () => {
    expect(parseCsv('Data,Descrição\n01/02/2026,"Feira, frutas"\n')).toEqual([
      ["Data", "Descrição"],
      ["01/02/2026", "Feira, frutas"],
    ]);
    const latin1 = new Uint8Array([0x44, 0x65, 0x73, 0x63, 0x72, 0x69, 0xe7, 0xe3, 0x6f]); // "Descrição"
    expect(decodeText(latin1.buffer)).toBe("Descrição");
  });
});

describe("importação", () => {
  const header = ["Data", "Tipo", "Descrição", "Categoria", "Valor", "Status"];
  it("adiciona linhas novas como variáveis e pula as que já existem", () => {
    const plan = planImport(
      data,
      [
        header,
        ["05/02/2026", "Despesa", "Aluguel", "Moradia", "1.500,00", "Paga"], // já existe (fixa)
        ["10/02/2026", "Despesa", "Farmácia", "Saúde", "89,90", "Paga"],
        [new Date(Date.UTC(2026, 1, 15)), "receita", "Freela", "Extra", 700, ""],
        ["", "", "", "", "", ""],
        ["31/02/2026", "Despesa", "X", "", "10", ""],
        ["01/03/2026", "Outro", "Y", "", "10", ""],
      ],
      { type: "ambos" },
    );
    expect(plan.duplicates).toBe(1);
    expect(
      plan.entries.map((e) => [e.date, e.type, e.description, e.category, e.amount, e.freq]),
    ).toEqual([
      ["2026-02-10", "despesa", "Farmácia", "Outros", 89.9, "variavel"],
      ["2026-02-15", "receita", "Freela", "Extra", 700, "variavel"],
    ]);
    expect(plan.recategorized).toBe(1);
    expect(Object.values(plan.paid)).toEqual([true]);
    expect(plan.errors).toEqual([
      "Linha 6: data inválida (use dd/mm/aaaa).",
      'Linha 7: tipo deve ser "Receita" ou "Despesa".',
    ]);
  });
  it("respeita período e tipo escolhidos", () => {
    const plan = planImport(
      data,
      [
        header,
        ["10/01/2026", "Despesa", "A", "", "10", ""],
        ["10/02/2026", "Despesa", "B", "", "10", ""],
        ["10/02/2026", "Receita", "C", "", "10", ""],
      ],
      { from: "2026-02", to: "2026-02", type: "despesa" },
    );
    expect(plan.entries.map((e) => e.description)).toEqual(["B"]);
    expect(plan.filtered).toBe(2);
  });
  it("exige as colunas obrigatórias", () => {
    expect(() => planImport(data, [["Data", "Valor"]], { type: "ambos" })).toThrow(
      "Tipo, Descrição",
    );
  });
  it("aceita data em número de série do Excel e aaaa-mm-dd", () => {
    expect(parseDate(46067)).toBe("2026-02-14");
    expect(parseDate("2026-02-14")).toBe("2026-02-14");
  });
});
