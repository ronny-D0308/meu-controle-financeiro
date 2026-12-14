import { useState } from "react";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, actions, addMonths, dueFor, monthLabel, parseMoney, type Entry, type EntryType, type Freq, type Occurrence } from "@/lib/finance";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const sel = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";
const toInput = (n: number) => n.toFixed(2).replace(".", ",");

export function EntryForm({ type, month, entry, occurrence, open, onOpenChange }: {
  type: EntryType; month: string; entry?: Entry; occurrence?: Occurrence; open: boolean; onOpenChange: (o: boolean) => void;
}) {
  const cats = type === "despesa" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const [f, setF] = useState(() => ({
    description: entry?.description ?? "",
    amount: entry ? toInput(entry.amount) : "",
    category: entry?.category ?? cats[0] ?? "Outros",
    freq: (entry?.freq ?? "variavel") as Freq,
    date: entry?.date ?? dueFor(month, new Date().getDate()),
    dueDay: String(entry?.dueDay ?? 10),
    startMonth: entry?.freq === "parcelada" ? addMonths(entry.startMonth, entry.paidBefore ?? 0) : (entry?.startMonth ?? month),
    endMonth: entry?.endMonth ?? "",
    installments: String(entry?.installments ?? 2),
    paidBefore: String(entry?.paidBefore ?? 0),
    monthAmount: occurrence && entry?.freq === "fixa" && occurrence.amount !== entry.amount ? toInput(occurrence.amount) : "",
  }));
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseMoney(f.amount);
    if (!f.description.trim()) return setError("Informe a descrição.");
    if (!(amount > 0)) return setError("Informe um valor válido.");
    const base: Entry = { id: entry?.id ?? crypto.randomUUID(), type, description: f.description.trim(), amount, category: f.category, freq: f.freq, startMonth: f.startMonth };
    if (f.freq === "variavel") {
      if (!f.date) return setError("Informe a data.");
      base.date = f.date; base.startMonth = f.date.slice(0, 7);
    } else {
      const day = Number(f.dueDay);
      if (!(day >= 1 && day <= 31)) return setError("Dia do vencimento entre 1 e 31.");
      if (!f.startMonth) return setError("Informe o mês inicial.");
      base.dueDay = day;
      if (f.freq === "parcelada") {
        const n = Number(f.installments), p = Number(f.paidBefore);
        if (!(Number.isInteger(n) && n >= 1)) return setError("Nº de parcelas inválido.");
        if (!(Number.isInteger(p) && p >= 0 && p <= n)) return setError("Parcelas pagas inválidas.");
        base.installments = n; base.paidBefore = p;
        base.startMonth = addMonths(f.startMonth, -p);
      }
    }
    if (entry?.sortOrder !== undefined) base.sortOrder = entry.sortOrder;
    if (f.freq === "fixa" && f.endMonth) {
      if (f.endMonth < f.startMonth) return setError("O último mês não pode ser antes do inicial.");
      base.endMonth = f.endMonth;
    }
    actions.upsert(base, occurrence?.ym);
    if (occurrence && entry?.freq === "fixa" && f.freq === "fixa") {
      const m = f.monthAmount.trim() ? parseMoney(f.monthAmount) : NaN;
      actions.setOverride(occurrence.key, m > 0 && m !== amount ? m : null);
    }
    onOpenChange(false);
  };

  const freqs: [Freq, string][] = type === "despesa"
    ? [["fixa", "Fixa"], ["variavel", "Variável"], ["parcelada", "Parcelada"]]
    : [["fixa", "Fixa"], ["variavel", "Variável"]];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{entry ? "Editar" : "Nova"} {type === "despesa" ? "despesa" : "receita"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid gap-3">
          <div className="grid gap-1"><Label htmlFor="desc">Descrição</Label><Input id="desc" maxLength={200} value={f.description} onChange={set("description")} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1"><Label htmlFor="val">Valor (R$)</Label><Input id="val" inputMode="decimal" placeholder="0,00" value={f.amount} onChange={set("amount")} /></div>
            <div className="grid gap-1"><Label htmlFor="cat">Categoria</Label>
              <select id="cat" className={sel} value={f.category} onChange={set("category")}>{cats.map((c) => <option key={c}>{c}</option>)}</select></div>
          </div>
          <div className="grid gap-1"><Label htmlFor="freq">Frequência</Label>
            <select id="freq" className={sel} value={f.freq} onChange={set("freq")}>{freqs.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          {f.freq === "variavel" ? (
            <div className="grid gap-1"><Label htmlFor="date">Data</Label><Input id="date" type="date" lang="pt-BR" value={f.date} onChange={set("date")} /></div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1"><Label htmlFor="day">Dia do vencimento</Label><Input id="day" type="number" min={1} max={31} value={f.dueDay} onChange={set("dueDay")} /></div>
              <div className="grid gap-1"><Label htmlFor="start">{f.freq === "parcelada" ? "Mês da próxima parcela" : "Mês inicial"}</Label><Input id="start" type="month" value={f.startMonth} onChange={set("startMonth")} /></div>
            </div>
          )}
          {f.freq === "fixa" && (
            <div className="grid gap-1"><Label htmlFor="end">Último mês (opcional)</Label><Input id="end" type="month" value={f.endMonth} onChange={set("endMonth")} />
              </div>
          )}
          {f.freq === "parcelada" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1"><Label htmlFor="inst">Nº de parcelas</Label><Input id="inst" type="number" min={1} value={f.installments} onChange={set("installments")} /></div>
              <div className="grid gap-1"><Label htmlFor="pb">Parcelas já pagas</Label><Input id="pb" type="number" min={0} value={f.paidBefore} onChange={set("paidBefore")} /></div>
            </div>
          )}
          {occurrence && entry?.freq === "fixa" && f.freq === "fixa" && (
            <div className="grid gap-1 rounded-lg bg-secondary p-3"><Label htmlFor="ma">Valor só neste mês (opcional)</Label>
              <Input id="ma" inputMode="decimal" placeholder="Igual ao valor padrão" value={f.monthAmount} onChange={set("monthAmount")} />
              <p className="text-xs text-muted-foreground">Altera apenas este mês; os outros meses continuam com o valor padrão.</p></div>
          )}
          {entry && occurrence && f.freq !== "variavel" && f.freq === entry.freq && (
            <p className="text-xs text-muted-foreground">Um novo valor vale a partir de {monthLabel(occurrence.ym)}; os meses anteriores mantêm o valor antigo.</p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit">Salvar</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
