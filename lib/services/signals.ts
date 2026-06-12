import { z } from "zod";
import { conflict, notFound } from "@/lib/api/errors";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import { getOwnedProduct, getOwnedProductIds, throwDbError, writeAnalyticsEvent } from "@/lib/db/owned";
import { getKnownProduct } from "@/lib/services/known-products";
import { createLlmProvider } from "@/lib/llm/provider";
import type { JsonValue, SignalRecord, SignalType, UserContext } from "@/lib/types";

const MAX_DAILY_SIGNALS = 5;

export const signalCandidateSchema = z.object({
  product_id: z.string().uuid(),
  signal_type: z.enum(["founder_distribution_pain", "user_solution_pain"]),
  matched_known_product_id: z.string().uuid().optional(),
  connector_reason: z.string().trim().max(2000).optional(),
  platform: z.enum(["reddit", "hacker_news"]),
  post_url: z.string().url(),
  post_id: z.string().trim().min(1).max(240),
  post_content: z.string().trim().min(20).max(20000),
  author_handle: z.string().trim().max(240).optional(),
  community: z.string().trim().max(240).optional()
});

type SignalCandidate = z.infer<typeof signalCandidateSchema>;

type SignalScore = {
  score: number;
  pain_tags: string[];
  urgency: "low" | "medium" | "high";
  why: string;
};

function todayIsoStart(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

function asSignalScore(value: JsonValue): SignalScore {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Signal scoring did not return an object");
  }

  const record = value as Record<string, JsonValue>;
  const urgency = record.urgency === "low" || record.urgency === "high" ? record.urgency : "medium";

  return {
    score: typeof record.score === "number" ? Math.max(0, Math.min(1, record.score)) : 0,
    pain_tags: Array.isArray(record.pain_tags)
      ? record.pain_tags.filter((tag): tag is string => typeof tag === "string").slice(0, 8)
      : [],
    urgency,
    why: typeof record.why === "string" ? record.why.slice(0, 1000) : "No explanation returned."
  };
}

async function countSignalsToday(productId: string): Promise<number> {
  const supabase = getSupabaseAdmin();
  const { count, error } = await supabase
    .from("signals")
    .select("id", { count: "exact", head: true })
    .eq("product_id", productId)
    .gte("created_at", todayIsoStart());

  throwDbError(error, "Failed to count today's signals");
  return count ?? 0;
}

async function scoreSignal(user: UserContext, candidate: SignalCandidate): Promise<SignalScore> {
  const product = await getOwnedProduct(user, candidate.product_id);
  const matchedProduct = candidate.matched_known_product_id
    ? await getKnownProduct(user, candidate.matched_known_product_id)
    : null;
  const provider = createLlmProvider();
  const score = await provider.completeJson({
    task: "signal_score",
    schemaName: "SignalScore",
    temperature: 0.1,
    system:
      "Score public conversation signals for Seeker. Be conservative. Return JSON with score, pain_tags, urgency, and why.",
    prompt: [
      `Queue: ${candidate.signal_type}`,
      `Product context: ${product.name} solves ${product.pain_it_solves ?? "not provided"}`,
      matchedProduct
        ? `Known product match: ${matchedProduct.name} solves ${matchedProduct.what_it_solves}. Disclosure: ${matchedProduct.relationship_disclosure}`
        : "Known product match: none",
      `Community: ${candidate.community ?? "unknown"}`,
      `Post: ${candidate.post_content}`,
      "For founder_distribution_pain, look for founders asking about finding users, distribution, launches, or introductions.",
      "For user_solution_pain, look for users describing a concrete problem a known product can genuinely solve.",
      "Reject vague posts, low-intent browsing, and anything that would not deserve a reply."
    ].join("\n")
  });

  return asSignalScore(score);
}

export async function createSignalFromScout(
  user: UserContext,
  rawCandidate: SignalCandidate
): Promise<SignalRecord> {
  const candidate = signalCandidateSchema.parse(rawCandidate);
  await getOwnedProduct(user, candidate.product_id);

  if (candidate.matched_known_product_id) {
    await getKnownProduct(user, candidate.matched_known_product_id);
  }

  const signalsToday = await countSignalsToday(candidate.product_id);
  if (signalsToday >= MAX_DAILY_SIGNALS) {
    throw conflict("Daily signal limit reached for this product", {
      limit: MAX_DAILY_SIGNALS
    });
  }

  const scored = await scoreSignal(user, candidate);
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("signals")
    .insert({
      product_id: candidate.product_id,
      signal_type: candidate.signal_type,
      matched_known_product_id: candidate.matched_known_product_id ?? null,
      connector_reason: candidate.connector_reason ?? null,
      platform: candidate.platform,
      post_url: candidate.post_url,
      post_id: candidate.post_id,
      post_content: candidate.post_content,
      author_handle: candidate.author_handle ?? null,
      community: candidate.community ?? null,
      intent_score: scored.score,
      pain_tags: scored.pain_tags,
      urgency: scored.urgency,
      why: scored.why,
      status: "new"
    })
    .select("*")
    .single();

  throwDbError(error, "Failed to create signal");
  const signal = data as SignalRecord;

  await writeAnalyticsEvent(candidate.product_id, "signal_created", {
    signal_id: signal.id,
    signal_type: signal.signal_type,
    platform: signal.platform,
    intent_score: signal.intent_score
  });

  return signal;
}

export async function listSignals(input: {
  user: UserContext;
  productId?: string | null;
  signalType?: SignalType | null;
}): Promise<SignalRecord[]> {
  const supabase = getSupabaseAdmin();
  let productIds: string[];

  if (input.productId) {
    await getOwnedProduct(input.user, input.productId);
    productIds = [input.productId];
  } else {
    productIds = await getOwnedProductIds(input.user);
  }

  if (productIds.length === 0) {
    return [];
  }

  let query = supabase
    .from("signals")
    .select("*")
    .in("product_id", productIds)
    .order("created_at", { ascending: false })
    .limit(50);

  if (input.signalType) {
    query = query.eq("signal_type", input.signalType);
  }

  const { data, error } = await query;
  throwDbError(error, "Failed to list signals");

  return (data ?? []) as SignalRecord[];
}

export async function getSignal(user: UserContext, signalId: string): Promise<SignalRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("signals").select("*").eq("id", signalId).maybeSingle();
  throwDbError(error, "Failed to load signal");

  if (!data) {
    throw notFound("Signal not found");
  }

  const signal = data as SignalRecord;
  await getOwnedProduct(user, signal.product_id);
  return signal;
}
