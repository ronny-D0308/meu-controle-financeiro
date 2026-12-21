import { Eraser } from "lucide-react";
import { useState } from "react";
import { actions, clearBeforeData, monthLabel, todayStr, useFinance } from "@/lib/finance";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const YM = /^\d{4}-(0[1-9]|1[0-2])$/;

/** REGRAS.md #5 — apaga tudo antes do mês escolhido, para começar o controle nele. */
export function ClearBefore() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="justify-start text-muted-foreground hover:text-destructive"
        onClick={() => setOpen(true)}
      >
        <Eraser className="size-4" />
        Limpar meses anteriores
      </Button>
      {open && <ClearDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function ClearDialog({ onClose }: { onClose: () => void }) {
  const { data } = useFinance();
  const [ym, setYm] = useState(() => todayStr().slice(0, 7));
  const [sure, setSure] = useState(false);
  const valid = YM.test(ym);
  const r = valid ? clearBeforeData(data, ym).report : null;
  const nothing = !r || r.removed + r.fixas + r.parceladas + r.closed === 0;
  const label = valid ? monthLabel(ym) : "";

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Limpar meses anteriores</DialogTitle>
          <DialogDescription>
            Apaga tudo o que é anterior ao mês escolhido, para começar o controle nele. Os meses a
            partir dele não mudam.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1">
          <Label htmlFor="clear-from">Começar o controle em</Label>
          <Input
            id="clear-from"
            type="month"
            value={ym}
            onChange={(e) => {
              setYm(e.target.value);
              setSure(false);
            }}
          />
        </div>
        {r &&
          (nothing ? (
            <p className="text-sm text-muted-foreground">Não há nada antes de {label}.</p>
          ) : (
            <div className="grid gap-2 text-sm">
              <ul className="list-disc space-y-1 pl-5">
                {r.removed > 0 && (
                  <li>
                    <strong>{r.removed}</strong> lançamento{r.removed > 1 ? "s" : ""} apagado
                    {r.removed > 1 ? "s" : ""} (avulsas e contas que terminaram antes de {label}).
                  </li>
                )}
                {r.fixas > 0 && (
                  <li>
                    <strong>{r.fixas}</strong> fixa{r.fixas > 1 ? "s" : ""} passa
                    {r.fixas > 1 ? "m" : ""} a começar em {label}.
                  </li>
                )}
                {r.parceladas > 0 && (
                  <li>
                    <strong>{r.parceladas}</strong> parcelada{r.parceladas > 1 ? "s" : ""} em
                    andamento recomeça{r.parceladas > 1 ? "m" : ""} em {label} só com as parcelas
                    que faltam (ex.: a 4/8 vira 1/5).
                  </li>
                )}
                {r.closed > 0 && (
                  <li>
                    <strong>{r.closed}</strong> mês{r.closed > 1 ? "es" : ""} fechado
                    {r.closed > 1 ? "s" : ""} apagado{r.closed > 1 ? "s" : ""}.
                  </li>
                )}
                <li>Status de pago e valores ajustados dos meses anteriores também saem.</li>
              </ul>
              <p className="rounded-md bg-destructive/10 p-2 text-destructive">
                Não dá para desfazer. Se quiser guardar uma cópia, use antes{" "}
                <strong>Exportar › Backup completo (.json)</strong>.
              </p>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-destructive"
                  checked={sure}
                  onChange={(e) => setSure(e.target.checked)}
                />
                Entendi, apagar tudo antes de {label}
              </label>
            </div>
          ))}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={nothing || !sure}
            onClick={() => {
              actions.clearBefore(ym);
              onClose();
            }}
          >
            Apagar definitivamente
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
