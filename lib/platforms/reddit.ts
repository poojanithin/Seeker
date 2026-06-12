import { createHash, randomBytes } from "node:crypto";
import { configurationError, conflict, notFound, rateLimited, upstreamError } from "@/lib/api/errors";
import { getServerEnv, requireEnv } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import { throwDbError, writeAuditLog } from "@/lib/db/owned";
import { decryptSecret, encryptSecret, secretFingerprint } from "@/lib/security/crypto";
import { sha256Hex } from "@/lib/security/hash";
import type { PlatformConnectionRecord, UserContext } from "@/lib/types";

type RedditTokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type: string;
};

function base64Url(buffer: Buffer): string {
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function requireRedditEnv() {
  const env = getServerEnv();
  return {
    clientId: requireEnv(env, "REDDIT_CLIENT_ID", "Reddit OAuth is not configured"),
    clientSecret: requireEnv(env, "REDDIT_CLIENT_SECRET", "Reddit OAuth is not configured"),
    redirectUri: requireEnv(env, "REDDIT_REDIRECT_URI", "Reddit OAuth is not configured"),
    userAgent: env.REDDIT_USER_AGENT,
    appUrl: env.SEEKER_APP_URL || "http://localhost:3000"
  };
}

function authHeader(clientId: string, clientSecret: string): string {
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
}

async function exchangeToken(body: URLSearchParams): Promise<RedditTokenResponse> {
  const env = requireRedditEnv();
  const response = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: {
      authorization: authHeader(env.clientId, env.clientSecret),
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": env.userAgent
    },
    body
  });

  if (!response.ok) {
    throw upstreamError("Reddit token exchange failed", {
      status: response.status
    });
  }

  const json = (await response.json()) as Partial<RedditTokenResponse>;
  if (!json.access_token || !json.token_type) {
    throw upstreamError("Reddit token exchange returned an invalid response");
  }

  return json as RedditTokenResponse;
}

async function fetchRedditMe(accessToken: string): Promise<string> {
  const env = requireRedditEnv();
  const response = await fetch("https://oauth.reddit.com/api/v1/me", {
    headers: {
      authorization: `Bearer ${accessToken}`,
      "user-agent": env.userAgent
    }
  });

  if (!response.ok) {
    throw upstreamError("Failed to read Reddit identity", {
      status: response.status
    });
  }

  const json = (await response.json()) as { name?: string };
  if (!json.name) {
    throw upstreamError("Reddit identity response did not include a username");
  }

  return json.name;
}

export async function startRedditConnection(user: UserContext): Promise<{ authorizationUrl: string }> {
  const env = requireRedditEnv();
  const state = base64Url(randomBytes(32));
  const codeVerifier = base64Url(randomBytes(48));
  const codeChallenge = base64Url(createHash("sha256").update(codeVerifier).digest());
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("oauth_states").insert({
    user_id: user.id,
    platform: "reddit",
    state_hash: sha256Hex(state),
    code_verifier_ciphertext: encryptSecret(codeVerifier),
    redirect_uri: env.redirectUri,
    expires_at: expiresAt
  });

  throwDbError(error, "Failed to create Reddit OAuth state");

  const url = new URL("https://www.reddit.com/api/v1/authorize");
  url.searchParams.set("client_id", env.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  url.searchParams.set("redirect_uri", env.redirectUri);
  url.searchParams.set("duration", "permanent");
  url.searchParams.set("scope", "identity submit read");
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");

  await writeAuditLog({
    user,
    action: "reddit.oauth_started",
    metadata: { expires_at: expiresAt }
  });

  return { authorizationUrl: url.toString() };
}

export async function finishRedditConnection(input: {
  code: string;
  state: string;
}): Promise<{ username: string; redirectUrl: string }> {
  const env = requireRedditEnv();
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("oauth_states")
    .select("*")
    .eq("platform", "reddit")
    .eq("state_hash", sha256Hex(input.state))
    .is("consumed_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  throwDbError(error, "Failed to load Reddit OAuth state");
  if (!data) {
    throw notFound("Reddit OAuth state is invalid or expired");
  }

  const codeVerifierCiphertext = String(data.code_verifier_ciphertext ?? "");
  if (!codeVerifierCiphertext) {
    throw configurationError("Reddit OAuth verifier is missing");
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: env.redirectUri,
    code_verifier: decryptSecret(codeVerifierCiphertext)
  });
  const token = await exchangeToken(body);
  const username = await fetchRedditMe(token.access_token);

  const { error: upsertError } = await supabase.from("platform_connections").upsert(
    {
      user_id: String(data.user_id),
      platform: "reddit",
      access_token_ciphertext: encryptSecret(token.access_token),
      refresh_token_ciphertext: token.refresh_token ? encryptSecret(token.refresh_token) : null,
      token_fingerprint: secretFingerprint(token.access_token),
      username,
      connected_at: new Date().toISOString(),
      last_used: null,
      revoked_at: null
    },
    {
      onConflict: "user_id,platform"
    }
  );

  throwDbError(upsertError, "Failed to save Reddit connection");

  const { error: consumeError } = await supabase
    .from("oauth_states")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", String(data.id));

  throwDbError(consumeError, "Failed to consume Reddit OAuth state");

  await writeAuditLog({
    user: { id: String(data.user_id), mode: "owner-token" },
    action: "reddit.connected",
    metadata: { username }
  });

  return {
    username,
    redirectUrl: `${env.appUrl.replace(/\/$/, "")}/?reddit=connected`
  };
}

async function getActiveConnection(user: UserContext): Promise<PlatformConnectionRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("platform_connections")
    .select("*")
    .eq("user_id", user.id)
    .eq("platform", "reddit")
    .is("revoked_at", null)
    .maybeSingle();

  throwDbError(error, "Failed to load Reddit connection");
  if (!data) {
    throw conflict("Reddit is not connected");
  }

  return data as PlatformConnectionRecord;
}

async function refreshAccessToken(
  user: UserContext,
  connection: PlatformConnectionRecord
): Promise<string> {
  if (!connection.refresh_token_ciphertext) {
    throw conflict("Reddit connection cannot be refreshed; reconnect Reddit");
  }

  const token = await exchangeToken(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: decryptSecret(connection.refresh_token_ciphertext)
    })
  );

  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("platform_connections")
    .update({
      access_token_ciphertext: encryptSecret(token.access_token),
      token_fingerprint: secretFingerprint(token.access_token),
      last_used: new Date().toISOString()
    })
    .eq("id", connection.id)
    .eq("user_id", user.id);

  throwDbError(error, "Failed to refresh Reddit connection");
  return token.access_token;
}

function redditThingId(postId: string): string {
  return postId.startsWith("t3_") || postId.startsWith("t1_") ? postId : `t3_${postId}`;
}

async function submitComment(accessToken: string, parentId: string, text: string): Promise<string | null> {
  const env = requireRedditEnv();
  const response = await fetch("https://oauth.reddit.com/api/comment", {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": env.userAgent
    },
    body: new URLSearchParams({
      api_type: "json",
      thing_id: redditThingId(parentId),
      text
    })
  });

  if (response.status === 429) {
    throw rateLimited("Reddit rate limited this request");
  }

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw upstreamError("Reddit comment submission failed", {
      status: response.status
    });
  }

  const json = (await response.json()) as {
    json?: {
      errors?: unknown[];
      data?: {
        things?: Array<{ data?: { id?: string; name?: string } }>;
      };
    };
  };

  if (json.json?.errors && json.json.errors.length > 0) {
    throw upstreamError("Reddit rejected the comment", {
      errors: JSON.stringify(json.json.errors).slice(0, 1000)
    });
  }

  return json.json?.data?.things?.[0]?.data?.name ?? null;
}

export async function postRedditReply(input: {
  user: UserContext;
  parentPostId: string;
  text: string;
}): Promise<{ redditThingId: string | null }> {
  const connection = await getActiveConnection(input.user);
  if (!connection.access_token_ciphertext) {
    throw conflict("Reddit connection has no usable access token");
  }

  let accessToken = decryptSecret(connection.access_token_ciphertext);
  let thingId = await submitComment(accessToken, input.parentPostId, input.text);

  if (!thingId) {
    accessToken = await refreshAccessToken(input.user, connection);
    thingId = await submitComment(accessToken, input.parentPostId, input.text);
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("platform_connections")
    .update({ last_used: new Date().toISOString() })
    .eq("id", connection.id)
    .eq("user_id", input.user.id);

  throwDbError(error, "Failed to update Reddit connection usage");

  return { redditThingId: thingId };
}

export async function disconnectReddit(user: UserContext): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("platform_connections")
    .update({
      access_token_ciphertext: null,
      refresh_token_ciphertext: null,
      token_fingerprint: null,
      revoked_at: new Date().toISOString()
    })
    .eq("user_id", user.id)
    .eq("platform", "reddit");

  throwDbError(error, "Failed to disconnect Reddit");
  await writeAuditLog({
    user,
    action: "reddit.disconnected"
  });
}
