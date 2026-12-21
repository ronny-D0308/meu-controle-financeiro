import { Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import {
  actions,
  addMonths,
  brl,
  isClosed,
  monthBalance,
  monthLabel,
  useFinance,
} from "@/lib/finance";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Botão "Fechar mês" / "Reabrir" ao lado do seletor de mês (REGRAS.md #3). */
export function CloseMonth() {
  const { data, month } = useFinance();
  const [open, setOpen] = useState(false);
  const closed = isClosed(data, month);
  const next = addMonths(month, 1);

  if (closed) {
    return (
      <>
        <span className="inline-flex items-center gap-1 rounded-md bg-primary/15 px-2 py-1 text-xs font-medium text-primary">
          <Lock className="size-3.5" />
          <span className="hidden sm:inline">Fechado</span>
        </span>
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label="Reabrir mês">
          <LockOpen className="size-4" />
          <span className="hidden sm:inline">Reabrir</span>
        </Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reabrir {monthLabel(month)}?</DialogTitle>
              <DialogDescription>
                Os lançamentos voltam a poder ser alterados e passam a ser calculados pelas contas
                como estão hoje (a cópia guardada no fechamento é descartada).
                {data.closed?.[month]?.carryEntryId &&
                  ` O lançamento "Saldo do mês anterior" criado em ${monthLabel(next)} será removido.`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={() => {
                  actions.reopenMonth(month);
                  setOpen(false);
                }}
              >
                Reabrir mês
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  const b = open ? monthBalance(data, month) : null;
  const saldo = b?.saldoFinal ?? 0;
  const pendentes = b ? b.occ.filter((o) => o.entry.type === "despesa" && !o.paid).length : 0;
  const nextClosed = isClosed(data, next);
  const close = (carry: boolean) => {
    actions.closeMonth(month, carry);
    setOpen(false);
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} aria-label="Fechar mês">
        <Lock className="size-4" />
        <span className="hidden sm:inline">Fechar mês</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Fechar {monthLabel(month)}?</DialogTitle>
            <DialogDescription>
              Depois de fechado, os lançamentos do mês ficam bloqueados: nada pode ser incluído,
              alterado, excluído ou marcado como pago. Dá para reabrir depois, se precisar.
            </DialogDescription>
          </DialogHeader>
          {pendentes > 0 && (
            <p className="text-sm text-muted-foreground">
              Há {pendentes} despesa{pendentes > 1 ? "s" : ""} pendente{pendentes > 1 ? "s" : ""}{" "}
              neste mês; ela{pendentes > 1 ? "s" : ""} ficará{pendentes > 1 ? "ão" : ""} registrada
              {pendentes > 1 ? "s" : ""} como pendente{pendentes > 1 ? "s" : ""}.
            </p>
          )}
          {saldo !== 0 && (
            <div className="rounded-lg bg-secondary p-3 text-sm">
              O mês fecha com saldo {saldo > 0 ? "positivo" : "negativo"} de{" "}
              <b className={saldo > 0 ? "text-income" : "text-destructive"}>
                {brl(Math.abs(saldo))}
              </b>
              .
              {nextClosed ? (
                <span className="block text-muted-foreground">
                  {monthLabel(next)} já está fechado, então o saldo não pode ser levado.
                </span>
              ) : (
                <span className="block">
                  Deseja levar para {monthLabel(next)}? Será criada uma{" "}
                  {saldo > 0 ? "receita" : "despesa"} "Saldo do mês anterior". Se não, o saldo fica
                  neste mês e não passa adiante.
                </span>
              )}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            {saldo !== 0 && !nextClosed ? (
              <>
                <Button variant="secondary" onClick={() => close(false)}>
                  Fechar sem levar
                </Button>
                <Button onClick={() => close(true)}>Fechar e levar saldo</Button>
              </>
            ) : (
              <Button onClick={() => close(false)}>Fechar mês</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
