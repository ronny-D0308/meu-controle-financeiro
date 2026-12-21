import { Download, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { actions, monthLabel, todayStr, useFinance } from "@/lib/finance";
import {
  HEADERS,
  decodeText,
  exportRows,
  parseCsv,
  planImport,
  rowCells,
  statusLabel,
  toCsv,
  type Cell,
  type TypeFilter,
} from "@/lib/spreadsheet";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const sel = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";
const TYPES: [TypeFilter, string][] = [
  ["ambos", "Receitas e despesas"],
  ["receita", "Só receitas"],
  ["despesa", "Só despesas"],
];

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  // liberar só depois: alguns navegadores cancelam o download se for imediato
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Filters({
  from,
  to,
  type,
  onChange,
  optionalPeriod,
}: {
  from: string;
  to: string;
  type: TypeFilter;
  onChange: (v: { from?: string; to?: string; type?: TypeFilter }) => void;
  optionalPeriod?: boolean;
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1">
          <Label htmlFor="bk-from">De{optionalPeriod && " (opcional)"}</Label>
          <Input
            id="bk-from"
            type="month"
            value={from}
            onChange={(e) => onChange({ from: e.target.value })}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="bk-to">Até{optionalPeriod && " (opcional)"}</Label>
          <Input
            id="bk-to"
            type="month"
            value={to}
            onChange={(e) => onChange({ to: e.target.value })}
          />
        </div>
      </div>
      <div className="grid gap-1">
        <Label htmlFor="bk-type">Lançamentos</Label>
        <select
          id="bk-type"
          className={sel}
          value={type}
          onChange={(e) => onChange({ type: e.target.value as TypeFilter })}
        >
          {TYPES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

type ExportFormat = "xlsx" | "csv" | "json";

function ExportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { data, month } = useFinance();
  const [format, setFormat] = useState<ExportFormat>("xlsx");
  const [f, setF] = useState({ from: month, to: month, type: "ambos" as TypeFilter });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const exportar = async () => {
    setMsg("");
    if (format === "json") {
      download(
        new Blob([actions.exportJson()], { type: "application/json" }),
        `backup-financas-${todayStr()}.json`,
      );
      onOpenChange(false);
      return;
    }
    if (!f.from || !f.to) return setMsg("Informe o período.");
    const rows = exportRows(data, f.from, f.to, f.type);
    if (!rows.length) return setMsg("Nenhum lançamento nesse período.");
    const [a, b] = f.from <= f.to ? [f.from, f.to] : [f.to, f.from];
    const name = `financas_${a}${a === b ? "" : `_a_${b}`}`;
    if (format === "csv") {
      download(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }), `${name}.csv`);
      onOpenChange(false);
      return;
    }
    setBusy(true);
    try {
      const { default: writeXlsxFile } = await import("write-excel-file/browser");
      const header = HEADERS.map((h) => ({ value: h, fontWeight: "bold" as const }));
      const body = rows.map((r) => {
        const cells = rowCells(r);
        const [y, m, d] = r.date.split("-").map(Number);
        return [
          {
            value: new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1)),
            type: Date,
            format: "dd/mm/yyyy",
          },
          cells[1],
          cells[2],
          cells[3],
          cells[4],
          cells[5],
          { value: r.amount, type: Number, format: "#,##0.00" },
          statusLabel(r),
          r.note,
        ];
      });
      const blob = await writeXlsxFile([header, ...body], {
        sheet: "Lançamentos",
        columns: [
          { width: 12 },
          { width: 10 },
          { width: 36 },
          { width: 14 },
          { width: 11 },
          { width: 8 },
          { width: 13 },
          { width: 11 },
          { width: 40 },
        ],
      }).toBlob();
      download(blob, `${name}.xlsx`);
      onOpenChange(false);
    } catch (err) {
      console.error(err);
      setMsg("Não foi possível gerar o arquivo Excel.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Exportar</DialogTitle>
          <DialogDescription>
            Baixe os lançamentos do período em planilha, ou um backup completo.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1">
            <Label htmlFor="ex-format">Formato</Label>
            <select
              id="ex-format"
              className={sel}
              value={format}
              onChange={(e) => setFormat(e.target.value as ExportFormat)}
            >
              <option value="xlsx">Excel (.xlsx)</option>
              <option value="csv">CSV (.csv)</option>
              <option value="json">Backup completo (.json)</option>
            </select>
          </div>
          {format === "json" ? (
            <p className="text-xs text-muted-foreground">
              Guarda tudo — inclusive fixas, parcelas e ajustes — para restaurar depois pelo
              Importar.
            </p>
          ) : (
            <Filters {...f} onChange={(v) => setF({ ...f, ...v })} />
          )}
          {msg && <p className="text-sm text-destructive">{msg}</p>}
          <Button onClick={() => void exportar()} disabled={busy}>
            <Download className="size-4" />
            {busy ? "Gerando…" : "Exportar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

type Loaded =
  { kind: "sheet"; name: string; table: Cell[][] } | { kind: "json"; name: string; text: string };

function ImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { data } = useFinance();
  const [f, setF] = useState({ from: "", to: "", type: "ambos" as TypeFilter });
  const [file, setFile] = useState<Loaded | null>(null);
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  const plan = useMemo(() => {
    if (file?.kind !== "sheet") return null;
    try {
      return planImport(data, file.table, {
        type: f.type,
        ...(f.from && { from: f.from }),
        ...(f.to && { to: f.to }),
      });
    } catch (err) {
      return err instanceof Error ? err.message : "Planilha inválida.";
    }
  }, [data, file, f]);

  const choose = async (picked: File) => {
    setMsg("");
    setDone("");
    setFile(null);
    const ext = picked.name.toLowerCase().split(".").pop();
    try {
      if (ext === "json") setFile({ kind: "json", name: picked.name, text: await picked.text() });
      else if (ext === "csv" || ext === "txt") {
        setFile({
          kind: "sheet",
          name: picked.name,
          table: parseCsv(decodeText(await picked.arrayBuffer())),
        });
      } else if (ext === "xlsx") {
        const { readSheet } = await import("read-excel-file/browser");
        setFile({ kind: "sheet", name: picked.name, table: (await readSheet(picked)) as Cell[][] });
      } else setMsg("Use um arquivo .xlsx, .csv ou .json.");
    } catch (err) {
      console.error(err);
      setMsg("Não foi possível ler o arquivo.");
    }
  };

  const confirmar = async () => {
    setBusy(true);
    setMsg("");
    try {
      if (file?.kind === "json") {
        await actions.importJson(file.text);
        setDone("Backup restaurado com sucesso.");
      } else if (plan && typeof plan !== "string") {
        actions.addEntries(plan.entries, plan.paid);
        setDone(
          `${plan.entries.length} lançamento${plan.entries.length === 1 ? "" : "s"} adicionado${plan.entries.length === 1 ? "" : "s"}.`,
        );
      }
      setFile(null);
    } catch (err) {
      const invalid =
        err instanceof SyntaxError || (err instanceof Error && err.message === "Arquivo inválido");
      setMsg(invalid ? "Arquivo de backup inválido." : "Erro ao gravar no servidor.");
    } finally {
      setBusy(false);
    }
  };

  const close = (v: boolean) => {
    if (!v) {
      setFile(null);
      setMsg("");
      setDone("");
    }
    onOpenChange(v);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar</DialogTitle>
          <DialogDescription>
            Planilha Excel ou CSV: cada linha vira um lançamento novo; nada é apagado. Backup .json:
            substitui todos os dados.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1">
            <Label htmlFor="im-file">Arquivo (.xlsx, .csv ou .json)</Label>
            <Input
              id="im-file"
              type="file"
              accept=".xlsx,.csv,.txt,.json,application/json,text/csv"
              onChange={(e) => {
                const p = e.target.files?.[0];
                if (p) void choose(p);
                e.target.value = "";
              }}
            />
            <p className="text-xs text-muted-foreground">
              Colunas: {HEADERS.join(", ")}. Obrigatórias: Data, Tipo, Descrição e Valor. Dica:
              exporte uma planilha para usar como modelo.
            </p>
          </div>
          {file?.kind === "sheet" && (
            <Filters {...f} optionalPeriod onChange={(v) => setF({ ...f, ...v })} />
          )}
          {file?.kind === "json" && (
            <p className="rounded-lg border border-destructive p-3 text-sm">
              <b>{file.name}</b> é um backup completo: importar vai <b>substituir todos os dados</b>{" "}
              da sua conta.
            </p>
          )}
          {typeof plan === "string" && <p className="text-sm text-destructive">{plan}</p>}
          {plan && typeof plan !== "string" && (
            <div className="grid gap-1 rounded-lg bg-secondary p-3 text-sm">
              <b>{file?.name}</b>
              <span>{plan.entries.length} lançamento(s) para adicionar</span>
              {plan.duplicates > 0 && (
                <span className="text-muted-foreground">
                  {plan.duplicates} já existiam (serão pulados)
                </span>
              )}
              {plan.closedMonth > 0 && (
                <span className="text-muted-foreground">
                  {plan.closedMonth} em meses fechados (serão pulados)
                </span>
              )}
              {plan.filtered > 0 && (
                <span className="text-muted-foreground">
                  {plan.filtered} fora do período/tipo escolhidos
                </span>
              )}
              {plan.recategorized > 0 && (
                <span className="text-muted-foreground">
                  {plan.recategorized} com categoria desconhecida (irão como "Outros")
                </span>
              )}
              {plan.errors.length > 0 && (
                <div className="mt-1 text-destructive">
                  {plan.errors.length} linha(s) com erro, não serão importadas:
                  <ul className="ml-4 list-disc text-xs">
                    {plan.errors.slice(0, 8).map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                    {plan.errors.length > 8 && <li>… e mais {plan.errors.length - 8}</li>}
                  </ul>
                </div>
              )}
              {(f.from || f.to) && (
                <span className="text-xs text-muted-foreground">
                  Período: {f.from ? monthLabel(f.from) : "início"} até{" "}
                  {f.to ? monthLabel(f.to) : "fim"}
                </span>
              )}
            </div>
          )}
          {msg && <p className="text-sm text-destructive">{msg}</p>}
          {done && <p className="text-sm text-income">{done}</p>}
          {file && (
            <Button
              variant={file.kind === "json" ? "destructive" : "default"}
              disabled={
                busy ||
                (file.kind === "sheet" && (typeof plan === "string" || !plan?.entries.length))
              }
              onClick={() => void confirmar()}
            >
              <Upload className="size-4" />
              {busy
                ? "Importando…"
                : file.kind === "json"
                  ? "Substituir todos os dados"
                  : `Adicionar ${plan && typeof plan !== "string" ? plan.entries.length : 0} lançamento(s)`}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Botões Exportar/Importar do menu lateral. */
export function Backup() {
  const [open, setOpen] = useState<"export" | "import" | null>(null);
  return (
    <div className="flex gap-2">
      <Button variant="secondary" size="sm" onClick={() => setOpen("export")}>
        <Download className="size-4" />
        Exportar
      </Button>
      <Button variant="secondary" size="sm" onClick={() => setOpen("import")}>
        <Upload className="size-4" />
        Importar
      </Button>
      {open === "export" && <ExportDialog open onOpenChange={(v) => !v && setOpen(null)} />}
      {open === "import" && <ImportDialog open onOpenChange={(v) => !v && setOpen(null)} />}
    </div>
  );
}
