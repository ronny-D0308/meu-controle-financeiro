import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  MoreVertical,
  Pencil,
  Undo2,
} from "lucide-react";
import { useState } from "react";
import { actions, brl, expenseRanking, fmtDate, type Occurrence } from "@/lib/finance";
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

const PaidBadge = () => (
  <span className="inline-flex items-center gap-1 rounded-md bg-income/15 px-2 py-0.5 text-xs font-medium text-income">
    <Check className="size-3.5" />
    Paga
  </span>
);

function ShareBar({ share, paid }: { share: number | null; paid: boolean }) {
  if (share === null) return null;
  return (
    <div className="mt-1 flex items-center gap-2">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-accent">
        <div
          className={cn("h-full rounded-full", paid ? "bg-income" : "bg-destructive")}
          style={{ width: `${Math.min(share, 1) * 100}%` }}
        />
      </div>
      <span className="text-xs text-muted-foreground">{pct(share)} da receita</span>
    </div>
  );
}

/** Menu ⋮ de uma conta: pagar/desfazer e editar. */
function RowMenu({ o, onEdit }: { o: Occurrence; onEdit: (o: Occurrence) => void }) {
  return (
    // modal={false}: abrir a janela de edição pelo menu não trava a página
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
        <DropdownMenuItem onSelect={() => onEdit(o)}>
          <Pencil />
          Editar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Mapeamento e Ranking de Contas: contas pendentes na ordem escolhida (ou por valor), as
 * despesas avulsas numa linha só e as pagas no fim, com o saldo acumulado descontando cada linha.
 */
export function ExpenseRanking({
  occ,
  receitas,
  carryDebt = 0,
  prevLabel = "",
  month,
  locked = false,
}: {
  occ: Occurrence[];
  /** Receitas do mês + saldo positivo do mês anterior. */
  receitas: number;
  /** Saldo negativo do mês anterior (valor positivo), descontado antes das contas. */
  carryDebt?: number;
  prevLabel?: string;
  month: string;
  /** Mês fechado (REGRAS.md #3): sem setas e sem opções. */
  locked?: boolean;
}) {
  const [editing, setEditing] = useState<Occurrence | null>(null);
  const [showAvulsas, setShowAvulsas] = useState(false);
  const start = receitas - carryDebt;
  const rows = expenseRanking(occ, receitas, start);
  const totalDespesas = rows.reduce((s, r) => s + r.amount, carryDebt);
  const final = rows.at(-1)?.balance ?? start;
  // só as contas pendentes mudam de ordem (a linha de avulsas não)
  const pendingIds = rows.flatMap((r) =>
    r.kind === "conta" && !r.paid ? [r.occurrence.entry.id] : [],
  );
  const custom =
    !locked &&
    rows.some((r) => r.kind === "conta" && !r.paid && r.occurrence.entry.sortOrder !== undefined);
  const move = (id: string, dir: -1 | 1) => {
    const i = pendingIds.indexOf(id);
    const next = pendingIds.filter((x) => x !== id);
    next.splice(i + dir, 0, id);
    actions.reorder(next);
  };
  const cell = "py-2.5 pr-3";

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
        {locked
          ? "Mês fechado: a lista não pode mais ser alterada."
          : custom
            ? "Ordem escolhida por você (use as setas para mudar)."
            : "Contas da maior para a menor despesa (use as setas para mudar a ordem)."}{" "}
        As despesas avulsas ficam numa linha só e as pagas vão para o fim. O saldo começa nas
        receitas do mês mais o saldo positivo do mês anterior e vai descontando cada linha.
      </p>
      {rows.length === 0 && carryDebt === 0 ? (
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
              {carryDebt > 0 && (
                <tr className="bg-destructive/10">
                  <td className={cn(cell, "text-xs text-muted-foreground")}>Fixo</td>
                  <td className={cell}>
                    Saldo negativo {prevLabel && `de ${prevLabel}`}
                    <div className="text-xs text-muted-foreground">vem do mês anterior</div>
                  </td>
                  <td
                    className={cn(cell, "text-right font-semibold tabular-nums text-destructive")}
                  >
                    {brl(carryDebt)}
                  </td>
                  <td className={cn(cell, "text-right tabular-nums text-income")}>
                    {brl(receitas)}
                  </td>
                  <td className={cn(cell, "text-right")}>
                    <Balance value={start} />
                  </td>
                  <td />
                </tr>
              )}
              {rows.map((r) => {
                const amountCell = (
                  <td
                    className={cn(
                      cell,
                      "text-right font-semibold tabular-nums",
                      r.paid ? "text-muted-foreground" : "text-destructive",
                    )}
                  >
                    {brl(r.amount)}
                  </td>
                );
                const tail = (
                  <>
                    <td className={cn(cell, "text-right tabular-nums text-income")}>
                      {brl(receitas)}
                    </td>
                    <td className={cn(cell, "text-right")}>
                      <Balance value={r.balance} />
                    </td>
                  </>
                );

                if (r.kind === "avulsas") {
                  const pend = r.items.filter((o) => !o.paid).length;
                  return [
                    <tr key="avulsas" className={cn(r.paid && "bg-income/10")}>
                      <td className={cell}>
                        {r.paid ? (
                          <PaidBadge />
                        ) : (
                          <span className="text-xs text-muted-foreground">Avulsas</span>
                        )}
                      </td>
                      <td className={cn(cell, r.paid && "text-muted-foreground")}>
                        <button
                          type="button"
                          className="flex items-center gap-1 text-left hover:text-foreground"
                          aria-expanded={showAvulsas}
                          onClick={() => setShowAvulsas((v) => !v)}
                        >
                          {showAvulsas ? (
                            <ChevronDown className="size-4 shrink-0" />
                          ) : (
                            <ChevronRight className="size-4 shrink-0" />
                          )}
                          Despesas avulsas ({r.items.length})
                        </button>
                        <div className="text-xs text-muted-foreground">
                          gastos do dia a dia
                          {pend > 0 && ` · ${pend} pendente${pend > 1 ? "s" : ""}`}
                        </div>
                        <ShareBar share={r.share} paid={r.paid} />
                      </td>
                      {amountCell}
                      {tail}
                      <td />
                    </tr>,
                    ...(showAvulsas
                      ? r.items.map((o) => (
                          <tr key={o.key} className="bg-accent/30 text-xs">
                            <td className="py-1.5 pr-3 pl-2">
                              {o.paid ? <PaidBadge /> : "Pendente"}
                            </td>
                            <td className="py-1.5 pr-3 pl-6">
                              {o.entry.description}
                              <span className="ml-2 text-muted-foreground">
                                {fmtDate(o.due)} · {o.entry.category}
                              </span>
                              {o.entry.note && (
                                <div className="whitespace-pre-line italic text-muted-foreground">
                                  {o.entry.note}
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 pr-3 text-right tabular-nums text-muted-foreground">
                              {brl(o.amount)}
                            </td>
                            <td colSpan={2} />
                            <td className="py-1 text-right">
                              {!locked && <RowMenu o={o} onEdit={setEditing} />}
                            </td>
                          </tr>
                        ))
                      : []),
                  ];
                }

                const o = r.occurrence;
                const idx = pendingIds.indexOf(o.entry.id);
                return (
                  <tr key={o.key} className={cn(o.paid && "bg-income/10")}>
                    <td className={cell}>
                      {o.paid ? (
                        <PaidBadge />
                      ) : locked ? (
                        <span className="text-xs text-muted-foreground">Pendente</span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            aria-label={`Subir ${o.entry.description}`}
                            disabled={idx === 0}
                            onClick={() => move(o.entry.id, -1)}
                          >
                            <ChevronUp className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            aria-label={`Descer ${o.entry.description}`}
                            disabled={idx === pendingIds.length - 1}
                            onClick={() => move(o.entry.id, 1)}
                          >
                            <ChevronDown className="size-4" />
                          </Button>
                        </div>
                      )}
                    </td>
                    <td className={cn(cell, o.paid && "text-muted-foreground")}>
                      <div>
                        {o.entry.description}
                        {o.label && (
                          <span className="ml-1 text-xs text-muted-foreground">({o.label})</span>
                        )}
                      </div>
                      <ShareBar share={r.share} paid={o.paid} />
                    </td>
                    {amountCell}
                    {tail}
                    <td className="py-2.5 text-right">
                      {!locked && <RowMenu o={o} onEdit={setEditing} />}
                    </td>
                  </tr>
                );
              })}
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
