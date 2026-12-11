import { Link } from "@tanstack/react-router";
import { ArrowDownCircle, ArrowUpCircle, ChevronLeft, ChevronRight, Download, Home, LogOut, Upload } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { actions, addMonths, monthLabel, todayStr, useFinance } from "@/lib/finance";
import { Button } from "@/components/ui/button";
import { Login } from "./Login";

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
    a.download = `backup-financas-${todayStr()}.json`;
    a.click();
    // liberar só depois: alguns navegadores cancelam o download se for imediato
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importar = async (f: File) => {
    if (!confirm("Importar vai substituir todos os dados da sua conta. Continuar?")) return;
    try {
      await actions.importJson(await f.text());
      alert("Backup importado com sucesso.");
    } catch (err) {
      const invalid = err instanceof SyntaxError || (err instanceof Error && err.message === "Arquivo inválido");
      alert(invalid ? "Não foi possível importar: arquivo inválido." : "Não foi possível importar: erro ao gravar no servidor.");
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

function Notice({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div role="alert" className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-destructive bg-card p-4 text-sm">
      <span>{children}</span>
      <Button variant="ghost" size="sm" onClick={onClose}>Fechar</Button>
    </div>
  );
}

function LegacyNotice({ count, replaces }: { count: number; replaces: boolean }) {
  const [busy, setBusy] = useState(false);
  const enviar = async () => {
    setBusy(true);
    try { await actions.uploadLegacy(); } catch { /* o aviso de erro aparece no topo */ }
    setBusy(false);
  };
  return (
    <div className="mb-4 grid gap-3 rounded-2xl border border-primary/40 bg-card p-4 text-sm">
      <span>
        Encontramos {count} lançamento{count > 1 ? "s" : ""} salvo{count > 1 ? "s" : ""} neste navegador pela versão anterior do app.
        Deseja enviá-los para a sua conta?{replaces && <b> Isso substitui os dados que já estão na conta.</b>}
      </span>
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => void enviar()}>{busy ? "Enviando…" : "Enviar para a conta"}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={actions.dismissLegacy}>Descartar</Button>
      </div>
    </div>
  );
}

const SignOut = ({ className }: { className?: string }) => (
  <Button variant="ghost" size="sm" className={className} aria-label="Sair" onClick={() => void actions.signOut()}>
    <LogOut className="size-4" /><span className="hidden sm:inline">Sair</span>
  </Button>
);

export function AppShell({ children }: { children: ReactNode }) {
  const { month, status, userEmail, error, legacy, data } = useFinance();
  if (status === "unconfigured") return <Centered>Configure a chave pública do Supabase em <code>src/lib/supabase.ts</code>.</Centered>;
  if (status === "loading") return <Centered>Carregando…</Centered>;
  if (status === "signedOut") return <Login />;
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
        <div className="mt-auto grid gap-2">
          <Backup />
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="truncate text-xs text-muted-foreground" title={userEmail}>{userEmail}</span>
            <SignOut />
          </div>
        </div>
      </aside>
      <div className="flex-1 pb-24 md:pb-8">
        <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" aria-label="Mês anterior" onClick={() => actions.setMonth(addMonths(month, -1))}><ChevronLeft /></Button>
              <span className="min-w-32 text-center font-semibold">{monthLabel(month)}</span>
              <Button variant="ghost" size="icon" aria-label="Próximo mês" onClick={() => actions.setMonth(addMonths(month, 1))}><ChevronRight /></Button>
            </div>
            <div className="flex gap-1 md:hidden"><Backup /><SignOut /></div>
          </div>
        </header>
        <main className="mx-auto max-w-4xl p-4">
          {error && <Notice onClose={actions.dismissError}>{error}</Notice>}
          {legacy && <LegacyNotice count={legacy.entries.length} replaces={data.entries.length > 0} />}
          {children}
        </main>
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

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center p-4 text-center text-muted-foreground">{children}</div>;
}
