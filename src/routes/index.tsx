import { createFileRoute } from "@tanstack/react-router";
import { Bar, BarChart, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { actions, addMonths, brl, fmtDate, isOverdue, monthLabel, overdueBefore, todayStr, summary, useFinance } from "@/lib/finance";
import { cn } from "@/lib/utils";
import { ExpenseRanking } from "@/components/finance/ExpenseRanking";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Início · Minhas Finanças" }, { name: "description", content: "Resumo do mês: receitas, despesas, saldo e próximos vencimentos." }, { property: "og:title", content: "Início · Minhas Finanças" }, { property: "og:description", content: "Resumo do mês: receitas, despesas, saldo e próximos vencimentos." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Index,
});

const COLORS = Array.from({ length: 8 }, (_, i) => `var(--chart-${i + 1})`);
const tip = { contentStyle: { background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)" }, itemStyle: { color: "var(--foreground)" }, formatter: (v: number) => brl(v) };

function Index() {
  const { data, month } = useFinance();
  const s = summary(data, month);
  // pendências antigas só entram na visão do mês atual
  const old = month === todayStr().slice(0, 7) ? overdueBefore(data, month) : [];
  const cards = [
    { label: "Receitas", value: s.receitas, cls: "text-income" },
    { label: "Despesas", value: s.despesas, cls: "text-destructive" },
    { label: "Saldo previsto", value: s.saldo, cls: s.saldo < 0 ? "text-destructive" : "text-foreground" },
    { label: "Falta pagar", value: s.faltaPagar + old.reduce((t, o) => t + o.amount, 0), cls: "text-primary" },
  ];
  const byCat = new Map<string, number>();
  for (const o of s.occ) if (o.entry.type === "despesa") byCat.set(o.entry.category, (byCat.get(o.entry.category) ?? 0) + o.amount);
  const pie = [...byCat].map(([name, value]) => ({ name, value }));
  const bars = Array.from({ length: 6 }, (_, i) => {
    const m = addMonths(month, i - 5);
    const x = summary(data, m);
    return { name: monthLabel(m, true), Receitas: x.receitas, Despesas: x.despesas };
  });
  const upcoming = [...old, ...s.occ.filter((o) => o.entry.type === "despesa" && !o.paid)].sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || a.due.localeCompare(b.due));
  const empty = data.entries.length === 0;

  return (
    <div className="space-y-4">
      {empty && <div className="rounded-2xl border border-primary/40 bg-card p-5 text-sm text-muted-foreground">Você ainda não tem lançamentos. Adicione receitas e despesas nas abas <span className="text-primary">Receitas</span> e <span className="text-primary">Despesas</span>.</div>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl bg-card p-4">
            <div className="text-xs text-muted-foreground">{c.label}</div>
            <div className={cn("mt-1 text-lg font-bold sm:text-xl", c.cls)}>{brl(c.value)}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-2xl bg-card p-4">
          <h2 className="mb-2 font-semibold">Despesas por categoria</h2>
          {pie.length === 0 ? <p className="py-16 text-center text-sm text-muted-foreground">Sem despesas neste mês.</p> : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={pie} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} stroke="none">
                  {pie.map((_, i) => <Cell key={i} fill={COLORS[i % 8]} />)}
                </Pie>
                <Tooltip {...tip} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </section>
        <section className="rounded-2xl bg-card p-4">
          <h2 className="mb-2 font-semibold">Receita x despesa (6 meses)</h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={bars}>
              <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} />
              <YAxis stroke="var(--muted-foreground)" fontSize={11} width={50} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
              <Tooltip {...tip} cursor={{ fill: "var(--accent)" }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Receitas" fill="var(--income)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Despesas" fill="var(--destructive)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </section>
      </div>
      <ExpenseRanking occ={s.occ} receitas={s.receitas} month={month} />
      <section className="rounded-2xl bg-card p-4">
        <h2 className="mb-3 font-semibold">Próximos vencimentos</h2>
        {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma despesa pendente.</p> : (
          <ul className="divide-y divide-border">
            {upcoming.map((o) => {
              const late = isOverdue(o);
              return (
                <li key={o.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate">{o.entry.description}{o.label && <span className="ml-2 text-xs text-muted-foreground">{o.label}</span>}</div>
                    <div className={cn("text-xs", late ? "font-semibold text-destructive" : "text-muted-foreground")}>{late ? "Atrasada · " : "Vence "}{fmtDate(o.due)}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-destructive">{brl(o.amount)}</div>
                    {o.ym < month && <button className="cursor-pointer text-xs text-primary underline" onClick={() => actions.togglePaid(o)}>Marcar como paga</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
