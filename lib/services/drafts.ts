import { conflict, notFound, policyBlocked } from "@/lib/api/errors";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import { getOwnedProduct, getOwnedProductIds, throwDbError, writeAnalyticsEvent, writeAuditLog } from "@/lib/db/owned";
import { createLlmProvider } from "@/lib/llm/provider";
import { validateOpeningReply } from "@/lib/policy/reply-policy";
import { postRedditReply } from "@/lib/platforms/reddit";
import { getKnownProduct } from "@/lib/services/known-products";
import { recordPostAttempt, validatePostingSafety } from "@/lib/services/posting-safety";
import { getSignal } from "@/lib/services/signals";
import type {
  ConversationRecord,
  DraftMode,
  DraftRecord,
  KnownProductRecord,
  ProductRecord,
  SignalRecord,
  UserContext
} from "@/lib/types";

type DraftBundle = {
  draft: DraftRecord;
  signal: SignalRecord;
  conversation: ConversationRecord;
  product: ProductRecord;
  knownProduct: KnownProductRecord | null;
};

function defaultDraftMode(signal: SignalRecord): DraftMode {
  if (signal.signal_type === "founder_distribution_pain") {
    return "founder_distribution_help";
  }

  return signal.matched_known_product_id ? "user_direct_recommendation" : "user_connector_question";
}

async function getOrCreateConversation(signal: SignalRecord): Promise<ConversationRecord> {
  const supabase = getSupabaseAdmin();
  const existing = await supabase.from("conversations").select("*").eq("signal_id", signal.id).maybeSingle();
  throwDbError(existing.error, "Failed to load conversation");

  if (existing.data) {
    return existing.data as ConversationRecord;
  }

  const created = await supabase
    .from("conversations")
    .insert({
      signal_id: signal.id,
      product_id: signal.product_id,
      thread: [
        {
          role: "original_post",
          text: signal.post_content,
          author: signal.author_handle,
          url: signal.post_url
        }
      ],
      status: "open"
    })
    .select("*")
    .single();

  throwDbError(created.error, "Failed to create conversation");
  return created.data as ConversationRecord;
}

async function loadDraftBundle(user: UserContext, draftId: string): Promise<DraftBundle> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("drafts").select("*").eq("id", draftId).maybeSingle();
  throwDbError(error, "Failed to load draft");

  if (!data) {
    throw notFound("Draft not found");
  }

  const draft = data as DraftRecord;
  const signal = await getSignal(user, draft.signal_id);
  const product = await getOwnedProduct(user, signal.product_id);
  const conversation = await getOrCreateConversation(signal);
  const knownProduct = signal.matched_known_product_id
    ? await getKnownProduct(user, signal.matched_known_product_id)
    : null;

  return { draft, signal, conversation, product, knownProduct };
}

async function draftText(input: {
  signal: SignalRecord;
  product: ProductRecord;
  knownProduct: KnownProductRecord | null;
  draftMode: DraftMode;
}): Promise<string> {
  const provider = createLlmProvider();
  const knownProductContext = input.knownProduct
    ? `${input.knownProduct.name} solves ${input.knownProduct.what_it_solves}. Required disclosure: ${input.knownProduct.relationship_disclosure}.`
    : "No known product is matched.";

  return provider.completeText({
    task: "reply_draft",
    temperature: 0.35,
    system: [
      "You are Drafter for Seeker. Write as Pooja, a transparent connector in founder and user communities.",
      "The reply must deserve to exist in the thread.",
      "Do not invent personal experience. Do not use em dashes. Do not use chatbot phrases.",
      "Opening replies are at most 3 sentences. No links."
    ].join(" "),
    prompt: [
      `Mode: ${input.draftMode}`,
      `Queue: ${input.signal.signal_type}`,
      `Original post: ${input.signal.post_content}`,
      `Pain tags: ${input.signal.pain_tags.join(", ")}`,
      `Why it matters: ${input.signal.why}`,
      `Founder product context: ${input.product.name}. Never sound like: ${input.product.never_sound_like ?? "not provided"}.`,
      `Known product context: ${knownProductContext}`,
      "Mode guidance:",
      "- founder_distribution_help: help the founder think through distribution or intros without pitching Seeker.",
      "- user_connector_question: ask the right question to surface fit before recommending anything.",
      "- user_direct_recommendation: name the matched known product only if genuinely useful and include the required disclosure or lack of affiliation.",
      "Return only the reply text."
    ].join("\n")
  });
}

export async function createDraftForSignal(input: {
  user: UserContext;
  signalId: string;
  draftMode?: DraftMode;
}): Promise<DraftRecord> {
  const signal = await getSignal(input.user, input.signalId);
  const product = await getOwnedProduct(input.user, signal.product_id);
  const knownProduct = signal.matched_known_product_id
    ? await getKnownProduct(input.user, signal.matched_known_product_id)
    : null;
  const draftMode = input.draftMode ?? defaultDraftMode(signal);

  if (draftMode === "user_direct_recommendation" && !knownProduct) {
    throw conflict("Direct recommendation mode requires a matched known product");
  }

  const conversation = await getOrCreateConversation(signal);
  const text = await draftText({ signal, product, knownProduct, draftMode });
  const policy = validateOpeningReply({
    draftText: text,
    product,
    signalType: signal.signal_type,
    draftMode,
    recommendedProduct: knownProduct,
    originalPost: signal.post_content,
    painTags: signal.pain_tags,
    founderExperienceAllowed: false,
    casualContext: true
  });

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("drafts")
    .insert({
      conversation_id: conversation.id,
      signal_id: signal.id,
      draft_mode: draftMode,
      draft_text: text,
      platform_tone: signal.community ?? signal.platform,
      is_warm_moment: false,
      includes_product_mention: policy.includesProductMention || policy.includesRecommendationMention,
      requires_manual_product_approval: policy.requiresManualProductApproval,
      policy_violations: policy.violations,
      reviewed: false,
      approved: null,
      auto_posted: false
    })
    .select("*")
    .single();

  throwDbError(error, "Failed to create draft");
  const draft = data as DraftRecord;

  await supabase.from("signals").update({ status: "drafted" }).eq("id", signal.id);
  await writeAnalyticsEvent(product.id, "draft_created", {
    draft_id: draft.id,
    signal_id: signal.id,
    draft_mode: draft.draft_mode,
    policy_violation_count: draft.policy_violations.length
  });

  return draft;
}

export async function listDrafts(input: {
  user: UserContext;
  productId?: string | null;
}): Promise<DraftRecord[]> {
  const productIds = input.productId
    ? [(await getOwnedProduct(input.user, input.productId)).id]
    : await getOwnedProductIds(input.user);

  if (productIds.length === 0) {
    return [];
  }

  const supabase = getSupabaseAdmin();
  const signals = await supabase.from("signals").select("id").in("product_id", productIds);
  throwDbError(signals.error, "Failed to load draft signals");

  const signalIds = (signals.data ?? []).map((row) => String(row.id));
  if (signalIds.length === 0) {
    return [];
  }

  const { data, error } = await supabase
    .from("drafts")
    .select("*")
    .in("signal_id", signalIds)
    .order("created_at", { ascending: false })
    .limit(50);

  throwDbError(error, "Failed to list drafts");
  return (data ?? []) as DraftRecord[];
}

export async function editDraft(input: {
  user: UserContext;
  draftId: string;
  draftText: string;
}): Promise<DraftRecord> {
  const bundle = await loadDraftBundle(input.user, input.draftId);
  const policy = validateOpeningReply({
    draftText: input.draftText,
    product: bundle.product,
    signalType: bundle.signal.signal_type,
    draftMode: bundle.draft.draft_mode,
    recommendedProduct: bundle.knownProduct,
    originalPost: bundle.signal.post_content,
    painTags: bundle.signal.pain_tags,
    founderExperienceAllowed: false,
    casualContext: true
  });

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("drafts")
    .update({
      draft_text: input.draftText,
      edited_before_post: true,
      reviewed: false,
      approved: null,
      includes_product_mention: policy.includesProductMention || policy.includesRecommendationMention,
      requires_manual_product_approval: policy.requiresManualProductApproval,
      policy_violations: policy.violations
    })
    .eq("id", input.draftId)
    .select("*")
    .single();

  throwDbError(error, "Failed to edit draft");
  await writeAnalyticsEvent(bundle.product.id, "draft_edited", {
    draft_id: input.draftId,
    policy_violation_count: policy.violations.length
  });

  return data as DraftRecord;
}

export async function rejectDraft(input: {
  user: UserContext;
  draftId: string;
  reason: string;
}): Promise<DraftRecord> {
  const bundle = await loadDraftBundle(input.user, input.draftId);
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("drafts")
    .update({
      reviewed: true,
      approved: false,
      rejection_reason: input.reason
    })
    .eq("id", input.draftId)
    .select("*")
    .single();

  throwDbError(error, "Failed to reject draft");
  await writeAnalyticsEvent(bundle.product.id, "draft_rejected", {
    draft_id: input.draftId,
    reason: input.reason
  });

  return data as DraftRecord;
}

export async function approveDraftForPosting(user: UserContext, draftId: string): Promise<DraftRecord> {
  const bundle = await loadDraftBundle(user, draftId);
  if (bundle.draft.policy_violations.length > 0) {
    throw policyBlocked("Draft has unresolved policy violations", bundle.draft.policy_violations);
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("drafts")
    .update({
      reviewed: true,
      approved: true
    })
    .eq("id", draftId)
    .select("*")
    .single();

  throwDbError(error, "Failed to approve draft");
  await writeAuditLog({
    user,
    productId: bundle.product.id,
    action: "draft.approved",
    metadata: {
      draft_id: draftId,
      draft_mode: bundle.draft.draft_mode
    }
  });

  return data as DraftRecord;
}

export async function markDraftPosted(input: {
  user: UserContext;
  draftId: string;
  postedUrl?: string | null;
  converted?: boolean;
}): Promise<DraftRecord> {
  const bundle = await loadDraftBundle(input.user, input.draftId);
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("drafts")
    .update({
      reviewed: true,
      approved: true,
      posted_at: new Date().toISOString()
    })
    .eq("id", input.draftId)
    .select("*")
    .single();

  throwDbError(error, "Failed to mark draft posted");

  await supabase.from("signals").update({ status: "posted" }).eq("id", bundle.signal.id);
  await supabase
    .from("conversations")
    .update({ status: "posted", converted: input.converted ?? false })
    .eq("id", bundle.conversation.id);
  await writeAnalyticsEvent(bundle.product.id, "reply_marked_posted", {
    draft_id: input.draftId,
    platform: bundle.signal.platform,
    posted_url: input.postedUrl ?? null
  });

  return data as DraftRecord;
}

export async function postDraftNow(input: {
  user: UserContext;
  draftId: string;
  confirm: boolean;
}): Promise<{ draft: DraftRecord; platformPostId: string | null }> {
  const bundle = await loadDraftBundle(input.user, input.draftId);

  await validatePostingSafety({
    user: input.user,
    productId: bundle.product.id,
    draft: bundle.draft,
    signal: bundle.signal,
    explicitFounderAction: input.confirm
  });

  await recordPostAttempt({
    user: input.user,
    productId: bundle.product.id,
    draftId: input.draftId,
    signal: bundle.signal,
    status: "attempted"
  });

  try {
    const posted = await postRedditReply({
      user: input.user,
      parentPostId: bundle.signal.post_id,
      text: bundle.draft.draft_text
    });

    await recordPostAttempt({
      user: input.user,
      productId: bundle.product.id,
      draftId: input.draftId,
      signal: bundle.signal,
      status: "succeeded",
      reason: posted.redditThingId ?? "posted"
    });

    const draft = await markDraftPosted({
      user: input.user,
      draftId: input.draftId,
      postedUrl: posted.redditThingId ? `reddit:${posted.redditThingId}` : null
    });

    return {
      draft,
      platformPostId: posted.redditThingId
    };
  } catch (error) {
    await recordPostAttempt({
      user: input.user,
      productId: bundle.product.id,
      draftId: input.draftId,
      signal: bundle.signal,
      status: "failed",
      reason: error instanceof Error ? error.message.slice(0, 500) : "Unknown failure"
    });

    throw error;
  }
}

export { loadDraftBundle };
