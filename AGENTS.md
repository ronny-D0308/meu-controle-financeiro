<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Finance app
- Business rules live in REGRAS.md (numbered, in Portuguese). Every change must keep them; add new rules there with the next number.
- Data lives in the user's own Supabase project (not Lovable Cloud), schema in database/schema.sql (run by hand in the SQL Editor). Every database object uses the `mf_` prefix (mf_entries, mf_entry_months, mf_import_backup). Email/password login via Supabase Auth; RLS on every table (user_id = auth.uid()). Client in src/lib/supabase.ts, store in src/lib/finance.ts (useSyncExternalStore, optimistic updates, diff synced by src/lib/sync.ts).
- localStorage key `financas-v1` is only read once to offer migrating old data to the account.
- Month occurrences are derived (occurrencesFor), never stored; per-month paid status and fixed-amount overrides are keyed `${id}|YYYY-MM`.
