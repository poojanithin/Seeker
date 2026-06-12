import { conflict, policyBlocked, rateLimited } from "@/lib/api/errors";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import { throwDbError } from "@/lib/db/owned";
import type { DraftRecord, SignalRecord, UserContext } from "@/lib/types";

const TEN_MINUTES_MS = 10 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export type PostingSafetyInput = {
  user: UserContext;
  productId: string;
  draft: DraftRecord;
  signal: SignalRecord;
  explicitFounderAction: boolean;
};

function since(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

export async function validatePostingSafety(input: PostingSafetyInput): Promise<void> {
  if (!input.explicitFounderAction) {
    throw conflict("Posting requires an explicit founder action");
  }

  if (input.draft.auto_posted) {
    throw policyBlocked("Auto-posted drafts cannot be posted again");
  }

  if (input.draft.policy_violations.length > 0) {
    throw policyBlocked("Draft has unresolved policy violations", input.draft.policy_violations);
  }

  if (input.draft.includes_product_mention && !input.draft.is_warm_moment) {
    throw policyBlocked("Product mentions require a warm moment and manual approval");
  }

  if (input.signal.platform !== "reddit") {
    throw conflict("Only Reddit supports direct posting in V0. Copy and mark posted for HN.");
  }

  const supabase = getSupabaseAdmin();
  const threadKey = `${input.signal.platform}:${input.signal.post_id}`;
  const recentThreadPost = await supabase
    .from("post_attempts")
    .select("id")
    .eq("user_id", input.user.id)
    .eq("platform", input.signal.platform)
    .eq("thread_key", threadKey)
    .in("status", ["attempted", "succeeded"])
    .gte("created_at", since(ONE_DAY_MS))
    .limit(1);

  throwDbError(recentThreadPost.error, "Failed to validate thread posting limits");
  if ((recentThreadPost.data ?? []).length > 0) {
    throw rateLimited("Only one Reddit reply per thread is allowed per day");
  }

  const recentAccountPost = await supabase
    .from("post_attempts")
    .select("id")
    .eq("user_id", input.user.id)
    .eq("platform", input.signal.platform)
    .in("status", ["attempted", "succeeded"])
    .gte("created_at", since(TEN_MINUTES_MS))
    .limit(1);

  throwDbError(recentAccountPost.error, "Failed to validate account posting cooldown");
  if ((recentAccountPost.data ?? []).length > 0) {
    throw rateLimited("Wait at least 10 minutes between Reddit replies from this account");
  }
}

export async function recordPostAttempt(input: {
  user: UserContext;
  productId: string;
  draftId: string;
  signal: SignalRecord;
  status: "attempted" | "succeeded" | "blocked" | "failed";
  reason?: string;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("post_attempts").insert({
    user_id: input.user.id,
    product_id: input.productId,
    platform: input.signal.platform,
    thread_key: `${input.signal.platform}:${input.signal.post_id}`,
    draft_id: input.draftId,
    status: input.status,
    reason: input.reason ?? null
  });

  throwDbError(error, "Failed to record post attempt");
}
