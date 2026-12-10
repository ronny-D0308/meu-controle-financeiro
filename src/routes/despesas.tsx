import { createFileRoute } from "@tanstack/react-router";
import { EntryList } from "@/components/finance/EntryList";

export const Route = createFileRoute("/despesas")({
  head: () => ({ meta: [{ title: "Despesas · Minhas Finanças" }, { name: "description", content: "Gerencie suas despesas do mês." }, { property: "og:title", content: "Despesas · Minhas Finanças" }, { property: "og:description", content: "Gerencie suas despesas do mês." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <EntryList type="despesa" />,
});
