import { Check, ChevronDown, ChevronUp, MoreVertical, Pencil, Undo2 } from "lucide-react";
import { useState } from "react";
import { actions, brl, expenseRanking, type Occurrence } from "@/lib/finance";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { EntryForm } from "./EntryForm";

const pct = (v: number) =>
  v.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 });

function Balance({ value, strong }: { value: number; strong?: boolean }) {
  return (
    <span
      className={cn(
        "inline-block rounded-md px-2 py-0.5 font-semibold tabular-nums",
        value < 0 ? "bg-destructive/15 text-destructive" : "bg-primary/15 text-primary",
        strong && "text-base",
      )}
    >
      {brl(value)}
    </span>
  );
}

/**
 * Mapeamento e Ranking de Contas: contas pendentes na ordem escolhida (ou por valor) e as pagas
 * no fim, com o saldo acumulado descontando cada conta da receita do mês.
 */
export function ExpenseRanking({
  occ,
  receitas,
  month,
}: {
  occ: Occurrence[];
  receitas: number;
  month: string;
}) {
  const [editing, setEditing] = useState<Occurrence | null>(null);
  const rows = expenseRanking(occ, receitas);
  const totalDespesas = rows.reduce((s, r) => s + r.occurrence.amount, 0);
  const final = rows.at(-1)?.balance ?? receitas;
  // só as pendentes mudam de ordem; elas vêm antes das pagas na lista
  const pendingIds = rows.filter((r) => !r.occurrence.paid).map((r) => r.occurrence.entry.id);
  const custom = rows.some((r) => !r.occurrence.paid && r.occurrence.entry.sortOrder !== undefined);
  const move = (i: number, dir: -1 | 1) => {
    const next = [...pendingIds];
    const [id] = next.splice(i, 1);
    if (id === undefined) return;
    next.splice(i + dir, 0, id);
    actions.reorder(next);
  };

  return (
    <section className="rounded-2xl bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="font-semibold">Mapeamento e Ranking de Contas</h2>
        {custom && (
          <Button variant="ghost" size="sm" onClick={() => actions.clearOrder(pendingIds)}>
            Ordenar por valor
          </Button>
        )}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        {custom
          ? "Ordem escolhida por você (use as setas para mudar)."
          : "Contas da maior para a menor despesa (use as setas para mudar a ordem)."}{" "}
        As pagas vão para o fim. O saldo começa na receita do mês e vai descontando cada conta.
      </p>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Sem despesas neste mês.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Ordem</th>
                <th className="py-2 pr-3 font-medium">Conta</th>
                <th className="py-2 pr-3 text-right font-medium">Despesa</th>
                <th className="py-2 pr-3 text-right font-medium">Total de Receitas</th>
                <th className="py-2 pr-3 text-right font-medium">Saldo Acumulado</th>
                <th className="w-10 py-2">
                  <span className="sr-only">Opções</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(({ occurrence: o, balance, share }, i) => (
                <tr key={o.key} className={cn(o.paid && "bg-income/10")}>
                  <td className="py-2.5 pr-3">
                    {o.paid ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-income/15 px-2 py-0.5 text-xs font-medium text-income">
                        <Check className="size-3.5" />
                        Paga
                      </span>
                    ) : (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label={`Subir ${o.entry.description}`}
                          disabled={i === 0}
                          onClick={() => move(i, -1)}
                        >
                          <ChevronUp className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label={`Descer ${o.entry.description}`}
                          disabled={i === pendingIds.length - 1}
                          onClick={() => move(i, 1)}
                        >
                          <ChevronDown className="size-4" />
                        </Button>
                      </div>
                    )}
                  </td>
                  <td className={cn("py-2.5 pr-3", o.paid && "text-muted-foreground")}>
                    <div>
                      {o.entry.description}
                      {o.label && (
                        <span className="ml-1 text-xs text-muted-foreground">({o.label})</span>
                      )}
                    </div>
                    {share !== null && (
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-accent">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              o.paid ? "bg-income" : "bg-destructive",
                            )}
                            style={{ width: `${Math.min(share, 1) * 100}%` }}
                          />
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {pct(share)} da receita
                        </span>
                      </div>
                    )}
                  </td>
                  <td
                    className={cn(
                      "py-2.5 pr-3 text-right font-semibold tabular-nums",
                      o.paid ? "text-muted-foreground" : "text-destructive",
                    )}
                  >
                    {brl(o.amount)}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums text-income">
                    {brl(receitas)}
                  </td>
                  <td className="py-2.5 pr-3 text-right">
                    <Balance value={balance} />
                  </td>
                  <td className="py-2.5 text-right">
                    {/* modal={false}: abrir a janela de edição pelo menu não trava a página */}
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          aria-label={`Opções de ${o.entry.description}`}
                        >
                          <MoreVertical className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => actions.togglePaid(o)}>
                          {o.paid ? <Undo2 /> : <Check />}
                          {o.paid ? "Marcar como pendente" : "Pagar"}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setEditing(o)}>
                          <Pencil />
                          Editar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border">
                <td className="py-3 pr-3 font-semibold" colSpan={2}>
                  Total do mês
                </td>
                <td className="py-3 pr-3 text-right font-bold tabular-nums text-destructive">
                  {brl(totalDespesas)}
                </td>
                <td className="py-3 pr-3 text-right font-bold tabular-nums text-income">
                  {brl(receitas)}
                </td>
                <td className="py-3 pr-3 text-right">
                  <Balance value={final} strong />
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {editing && (
        <EntryForm
          key={editing.key}
          type="despesa"
          month={month}
          entry={editing.entry}
          occurrence={editing}
          open
          onOpenChange={(v) => !v && setEditing(null)}
        />
      )}
    </section>
  );
}
