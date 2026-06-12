import { getServerEnv } from "@/lib/env";
import { unauthorized } from "@/lib/api/errors";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import { sha256Hex, timingSafeEqualHex } from "@/lib/security/hash";
import type { UserContext } from "@/lib/types";

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }

  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) {
    return null;
  }

  return token;
}

async function userFromOwnerToken(token: string): Promise<UserContext | null> {
  const env = getServerEnv();
  if (!env.SEEKER_OWNER_TOKEN_SHA256 || !env.SEEKER_OWNER_USER_ID) {
    return null;
  }

  const actualHash = sha256Hex(token);
  if (!timingSafeEqualHex(actualHash, env.SEEKER_OWNER_TOKEN_SHA256)) {
    return null;
  }

  return {
    id: env.SEEKER_OWNER_USER_ID,
    mode: "owner-token"
  };
}

async function userFromSupabaseJwt(token: string): Promise<UserContext | null> {
  const env = getServerEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return null;
  }

  return {
    id: data.user.id,
    mode: "supabase"
  };
}

export async function requireUser(request: Request): Promise<UserContext> {
  const token = bearerToken(request);
  if (!token) {
    throw unauthorized();
  }

  const ownerUser = await userFromOwnerToken(token);
  if (ownerUser) {
    return ownerUser;
  }

  const supabaseUser = await userFromSupabaseJwt(token);
  if (supabaseUser) {
    return supabaseUser;
  }

  throw unauthorized();
}
