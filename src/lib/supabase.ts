import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const SUPABASE_URL = "https://uondwgvwqoyyanqxfmlw.supabase.co";
/**
 * Chave pública do projeto (Project Settings > API: "anon public" ou "publishable").
 * Ela pode ficar no código: a proteção dos dados vem do login + RLS.
 * NUNCA coloque aqui a chave "service_role" / "secret".
 */
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_uK57IPqI58DgMuoNfS_HiA_tOsS1tGi";

let client: SupabaseClient | null = null;

/** Cliente do navegador; null enquanto a chave não foi configurada. */
export function getSupabase(): SupabaseClient | null {
  if (!SUPABASE_PUBLISHABLE_KEY || typeof window === "undefined") return null;
  return (client ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY));
}
