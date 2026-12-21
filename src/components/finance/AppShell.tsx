import { Link } from "@tanstack/react-router";
import { ArrowDownCircle, ArrowUpCircle, ChevronLeft, ChevronRight, Home, Lock, LogOut, Menu } from "lucide-react";
import { useState, type ReactNode } from "react";
import { actions, addMonths, monthLabel, useFinance } from "@/lib/finance";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Backup } from "./Backup";
import { ClearBefore } from "./ClearBefore";
import { CloseMonth } from "./CloseMonth";
import { Login } from "./Login";

const NAV = [
  { to: "/", label: "Início", icon: Home },
  { to: "/despesas", label: "Despesas", icon: ArrowDownCircle },
  { to: "/receitas", label: "Receitas", icon: ArrowUpCircle },
] as const;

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
    <LogOut className="size-4" />Sair
  </Button>
);

export function AppShell({ children }: { children: ReactNode }) {
  const { month, status, userEmail, error, legacy, data } = useFinance();
  const [menuOpen, setMenuOpen] = useState(false);
  const closedIso = data.closed?.[month]?.closedAt;
  const closedAt = closedIso ? new Date(closedIso).toLocaleDateString("pt-BR") : "";
  if (status === "unconfigured") return <Centered>Configure a chave pública do Supabase em <code>src/lib/supabase.ts</code>.</Centered>;
  if (status === "loading") return <Centered>Carregando…</Centered>;
  if (status === "signedOut") return <Login />;
  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-border bg-card p-4 md:flex">
        <SideMenu email={userEmail} />
      </aside>
      <div className="min-w-0 flex-1 pb-8">
        <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-4xl items-center gap-2">
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="md:hidden" aria-label="Abrir menu"><Menu /></Button>
              </SheetTrigger>
              <SheetContent side="left" className="flex w-64 bg-card p-4" aria-describedby={undefined}>
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <SideMenu email={userEmail} onNavigate={() => setMenuOpen(false)} />
              </SheetContent>
            </Sheet>
            <div className="flex flex-1 items-center justify-center gap-1 md:justify-start">
              <Button variant="ghost" size="icon" aria-label="Mês anterior" onClick={() => actions.setMonth(addMonths(month, -1))}><ChevronLeft /></Button>
              <span className="min-w-32 text-center font-semibold">{monthLabel(month)}</span>
              <Button variant="ghost" size="icon" aria-label="Próximo mês" onClick={() => actions.setMonth(addMonths(month, 1))}><ChevronRight /></Button>
              <div className="ml-1 flex items-center gap-1"><CloseMonth /></div>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-4xl p-4">
          {error && <Notice onClose={actions.dismissError}>{error}</Notice>}
          {closedAt && (
            <div className="mb-4 flex items-center gap-2 rounded-2xl border border-primary/40 bg-card p-3 text-sm">
              <Lock className="size-4 shrink-0 text-primary" />
              <span>{monthLabel(month)} foi fechado em {closedAt}. Os lançamentos deste mês estão bloqueados.</span>
            </div>
          )}
          {legacy && <LegacyNotice count={legacy.entries.length} replaces={data.entries.length > 0} />}
          {children}
        </main>
      </div>
    </div>
  );
}

/** Conteúdo do menu lateral: fixo no desktop, gaveta no celular. */
function SideMenu({ email, onNavigate }: { email: string; onNavigate?: () => void }) {
  return (
    <nav className="flex w-full flex-col gap-1">
      <div className="mb-6 px-2 text-lg font-bold">Minhas <span className="text-primary">Finanças</span></div>
      {NAV.map(({ to, label, icon: Icon }) => (
        <Link key={to} to={to} activeOptions={{ exact: true }} onClick={onNavigate}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground hover:bg-accent [&.active]:bg-primary [&.active]:text-primary-foreground">
          <Icon className="size-5" />{label}
        </Link>
      ))}
      <div className="mt-auto grid gap-2">
        <Backup />
        <ClearBefore />
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="truncate text-xs text-muted-foreground" title={email}>{email}</span>
          <SignOut />
        </div>
      </div>
    </nav>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center p-4 text-center text-muted-foreground">{children}</div>;
}
