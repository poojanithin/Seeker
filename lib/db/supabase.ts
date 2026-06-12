import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv, requireEnv } from "@/lib/env";

let adminClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (adminClient) {
    return adminClient;
  }

  const env = getServerEnv();
  const url = requireEnv(env, "SUPABASE_URL", "server-side database access requires Supabase");
  const key = requireEnv(env, "SUPABASE_SERVICE_ROLE_KEY", "server-side database access requires Supabase");

  adminClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });

  return adminClient;
}
