import { Link } from "@tanstack/react-router";
import { ArrowDownCircle, ArrowUpCircle, ChevronLeft, ChevronRight, Download, Home, Upload } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { actions, addMonths, monthLabel, useFinance } from "@/lib/finance";
import { Button } from "@/components/ui/button";

const NAV = [
  { to: "/", label: "Início", icon: Home },
  { to: "/despesas", label: "Despesas", icon: ArrowDownCircle },
  { to: "/receitas", label: "Receitas", icon: ArrowUpCircle },
] as const;

function Backup() {
  const ref = useRef<HTMLInputElement>(null);
  const exportar = () => {
    const blob = new Blob([actions.exportJson()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `backup-financas-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importar = async (f: File) => {
    try {
      if (!confirm("Importar vai substituir todos os dados atuais. Continuar?")) return;
      actions.importJson(await f.text());
      alert("Backup importado com sucesso.");
    } catch {
      alert("Não foi possível importar: arquivo inválido.");
    }
  };
  return (
    <div className="flex gap-2">
      <Button variant="secondary" size="sm" onClick={exportar} aria-label="Exportar backup"><Download className="size-4" /><span className="hidden sm:inline md:inline">Exportar</span></Button>
      <Button variant="secondary" size="sm" onClick={() => ref.current?.click()} aria-label="Importar backup"><Upload className="size-4" /><span className="hidden sm:inline md:inline">Importar</span></Button>
      <input ref={ref} type="file" accept="application/json,.json" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void importar(f); e.target.value = ""; }} />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { month } = useFinance();
  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-60 shrink-0 flex-col gap-1 border-r border-border bg-card p-4 md:flex">
        <div className="mb-6 px-2 text-lg font-bold">Minhas <span className="text-primary">Finanças</span></div>
        {NAV.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} activeOptions={{ exact: true }}
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground hover:bg-accent [&.active]:bg-primary [&.active]:text-primary-foreground">
            <Icon className="size-5" />{label}
          </Link>
        ))}
        <div className="mt-auto"><Backup /></div>
      </aside>
      <div className="flex-1 pb-24 md:pb-8">
        <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" aria-label="Mês anterior" onClick={() => actions.setMonth(addMonths(month, -1))}><ChevronLeft /></Button>
              <span className="min-w-32 text-center font-semibold">{month ? monthLabel(month) : ""}</span>
              <Button variant="ghost" size="icon" aria-label="Próximo mês" onClick={() => actions.setMonth(addMonths(month, 1))}><ChevronRight /></Button>
            </div>
            <div className="md:hidden"><Backup /></div>
          </div>
        </header>
        <main className="mx-auto max-w-4xl p-4">{month ? children : null}</main>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-border bg-card md:hidden">
        {NAV.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} activeOptions={{ exact: true }}
            className="flex flex-col items-center gap-1 py-3 text-xs text-muted-foreground [&.active]:text-primary">
            <Icon className="size-5" />{label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
