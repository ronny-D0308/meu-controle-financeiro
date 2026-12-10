import { createFileRoute } from "@tanstack/react-router";
import { EntryList } from "@/components/finance/EntryList";

export const Route = createFileRoute("/receitas")({
  head: () => ({ meta: [{ title: "Receitas · Minhas Finanças" }, { name: "description", content: "Gerencie suas receitas do mês." }, { property: "og:title", content: "Receitas · Minhas Finanças" }, { property: "og:description", content: "Gerencie suas receitas do mês." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <EntryList type="receita" />,
});
