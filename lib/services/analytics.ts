import { getSupabaseAdmin } from "@/lib/db/supabase";
import { getOwnedProduct, throwDbError } from "@/lib/db/owned";
import type { DraftRecord, SignalRecord, UserContext } from "@/lib/types";

export type ProductAnalytics = {
  product_id: string;
  signals_found: number;
  founder_distribution_signals: number;
  user_solution_signals: number;
  drafts_created: number;
  rejection_rate: number;
  edit_rate: number;
  replies_posted: number;
  warm_moments_reached: number;
  manual_conversions: number;
  top_communities: Array<{ community: string; count: number }>;
  top_pain_signals: Array<{ pain_tag: string; count: number }>;
};

function countBy<T extends string>(values: Array<T | null | undefined>): Map<T, number> {
  const counts = new Map<T, number>();
  for (const value of values) {
    if (!value) {
      continue;
    }

    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return counts;
}

function ranked(counts: Map<string, number>, key: "community" | "pain_tag") {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([value, count]) => ({ [key]: value, count }));
}

export async function getProductAnalytics(
  user: UserContext,
  productId: string
): Promise<ProductAnalytics> {
  await getOwnedProduct(user, productId);
  const supabase = getSupabaseAdmin();
  const signalsResponse = await supabase.from("signals").select("*").eq("product_id", productId);
  throwDbError(signalsResponse.error, "Failed to load signals for analytics");
  const signals = (signalsResponse.data ?? []) as SignalRecord[];

  const signalIds = signals.map((signal) => signal.id);
  const drafts =
    signalIds.length > 0
      ? await supabase.from("drafts").select("*").in("signal_id", signalIds)
      : { data: [], error: null };
  throwDbError(drafts.error, "Failed to load drafts for analytics");
  const draftRows = (drafts.data ?? []) as DraftRecord[];

  const rejected = draftRows.filter((draft) => draft.reviewed && draft.approved === false).length;
  const edited = draftRows.filter((draft) => draft.edited_before_post).length;
  const posted = draftRows.filter((draft) => draft.posted_at).length;
  const warm = draftRows.filter((draft) => draft.is_warm_moment).length;
  const communities = countBy(signals.map((signal) => signal.community));
  const painTags = countBy(signals.flatMap((signal) => signal.pain_tags));

  const conversations = await supabase
    .from("conversations")
    .select("converted")
    .eq("product_id", productId);
  throwDbError(conversations.error, "Failed to load conversations for analytics");

  return {
    product_id: productId,
    signals_found: signals.length,
    founder_distribution_signals: signals.filter(
      (signal) => signal.signal_type === "founder_distribution_pain"
    ).length,
    user_solution_signals: signals.filter((signal) => signal.signal_type === "user_solution_pain").length,
    drafts_created: draftRows.length,
    rejection_rate: draftRows.length === 0 ? 0 : rejected / draftRows.length,
    edit_rate: draftRows.length === 0 ? 0 : edited / draftRows.length,
    replies_posted: posted,
    warm_moments_reached: warm,
    manual_conversions: (conversations.data ?? []).filter((row) => row.converted).length,
    top_communities: ranked(communities, "community") as ProductAnalytics["top_communities"],
    top_pain_signals: ranked(painTags, "pain_tag") as ProductAnalytics["top_pain_signals"]
  };
}
