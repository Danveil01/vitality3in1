import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serviceRoleKey, supabaseEnv } from "@/lib/env";

let client: SupabaseClient | null = null;

/**
 * Server-only database client using the secret service-role key.
 * All reads and writes of business data go through this, never the browser.
 */
export function db(): SupabaseClient {
  if (!client) {
    client = createClient(supabaseEnv().url, serviceRoleKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}
