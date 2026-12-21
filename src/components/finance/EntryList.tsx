import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { actions, brl, fmtDate, isCarry, isClosed, isOverdue, occurrencesFor, useFinance, type EntryType, type Freq, type Occurrence } from "@/lib/finance";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { EntryForm } from "./EntryForm";
import { cn } from "@/lib/utils";

const FREQ_LABEL: Record<Freq, string> = { fixa: "Fixa", variavel: "Avulsa", parcelada: "Parcelada" };

export function EntryList({ type }: { type: EntryType }) {
  const { data, month } = useFinance();
  const isExp = type === "despesa";
  const filters: ["todas" | Freq, string][] = isExp
    ? [["todas", "Todas"], ["fixa", "Fixas"], ["variavel", "Avulsas"], ["parcelada", "Parceladas"]]
    : [["todas", "Todas"], ["fixa", "Fixas"], ["variavel", "Avulsas"]];
  const [filter, setFilter] = useState<"todas" | Freq>("todas");
  const [editing, setEditing] = useState<Occurrence | "new" | null>(null);
  const [deleting, setDeleting] = useState<Occurrence | null>(null);

  const occ = occurrencesFor(data, month).filter((o) => o.entry.type === type && (filter === "todas" || o.entry.freq === filter));
  const total = occ.reduce((s, o) => s + o.amount, 0);
  const color = isExp ? "text-destructive" : "text-income";
  const locked = isClosed(data, month); // REGRAS.md #3

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{isExp ? "Despesas" : "Receitas"}</h1>
          <p className="text-sm text-muted-foreground">Total: <span className={color}>{brl(total)}</span></p>
        </div>
        {!locked && <Button onClick={() => setEditing("new")}><Plus className="size-4" />Nova</Button>}
      </div>
      <div className="flex gap-2 overflow-x-auto">
        {filters.map(([v, l]) => (
          <button key={v} onClick={() => setFilter(v)}
            className={cn("shrink-0 rounded-full px-4 py-1.5 text-sm", filter === v ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground")}>{l}</button>
        ))}
      </div>
      {occ.length === 0 ? (
        <div className="rounded-2xl bg-card p-10 text-center text-muted-foreground">
          Nenhuma {isExp ? "despesa" : "receita"} neste mês.{!locked && <> Toque em <span className="text-primary">Nova</span> para adicionar.</>}
        </div>
      ) : (
        <ul className="space-y-2">
          {occ.map((o) => {
            const late = isExp && isOverdue(o);
            return (
              <li key={o.key} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl bg-card p-4", late && "ring-1 ring-destructive")}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{o.entry.description}</span>
                    {o.label && <span className="shrink-0 rounded bg-accent px-1.5 text-xs">{o.label}</span>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {o.entry.category} · {FREQ_LABEL[o.entry.freq]} · {fmtDate(o.due)}
                    {late && <span className="ml-1 text-destructive">· Atrasada</span>}
                  </div>
                  {o.entry.note && <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs italic text-muted-foreground">{o.entry.note}</p>}
                  <div className={cn("mt-1 font-semibold", color)}>{brl(o.amount)}</div>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant={o.paid ? "default" : "secondary"} disabled={locked} onClick={() => actions.togglePaid(o)}>
                    <Check className="size-4" />{o.paid ? (isExp ? "Paga" : "Recebida") : "Pendente"}
                  </Button>
                  {!locked && !isCarry(o) && <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEditing(o)}><Pencil className="size-4" /></Button>}
                  {!locked && <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => setDeleting(o)}><Trash2 className="size-4" /></Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <EntryForm key={editing === "new" ? "new" : editing.key} type={type} month={month} open onOpenChange={(v) => !v && setEditing(null)}
          {...(editing !== "new" ? { entry: editing.entry, occurrence: editing } : {})} />
      )}
      <AlertDialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir "{deleting?.entry.description}"?</AlertDialogTitle>
            <AlertDialogDescription>O lançamento será removido de todos os meses abertos (meses fechados guardam a cópia deles). Esta ação não pode ser desfeita.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={() => { if (deleting) actions.remove(deleting.entry.id); setDeleting(null); }}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
