import { notFound } from "@/lib/api/errors";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import { getOwnedProduct, getOwnedProductIds, throwDbError } from "@/lib/db/owned";
import type { ConversationRecord, UserContext } from "@/lib/types";

export async function listConversations(input: {
  user: UserContext;
  productId?: string | null;
}): Promise<ConversationRecord[]> {
  const productIds = input.productId
    ? [(await getOwnedProduct(input.user, input.productId)).id]
    : await getOwnedProductIds(input.user);

  if (productIds.length === 0) {
    return [];
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("conversations")
    .select("*")
    .in("product_id", productIds)
    .order("updated_at", { ascending: false })
    .limit(50);

  throwDbError(error, "Failed to list conversations");
  return (data ?? []) as ConversationRecord[];
}

export async function getConversation(
  user: UserContext,
  conversationId: string
): Promise<ConversationRecord> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();

  throwDbError(error, "Failed to load conversation");
  if (!data) {
    throw notFound("Conversation not found");
  }

  const conversation = data as ConversationRecord;
  await getOwnedProduct(user, conversation.product_id);
  return conversation;
}
