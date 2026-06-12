export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type AuthMode = "supabase" | "owner-token";

export type SignalType = "founder_distribution_pain" | "user_solution_pain";

export type DraftMode =
  | "founder_distribution_help"
  | "user_connector_question"
  | "user_direct_recommendation";

export type UserContext = {
  id: string;
  mode: AuthMode;
};

export type ApiErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "policy_blocked"
  | "upstream_error"
  | "configuration_error"
  | "internal_error";

export type ApiFailure = {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: JsonValue;
  };
};

export type ApiSuccess<T> = {
  data: T;
};

export type ProductRecord = {
  id: string;
  user_id: string;
  name: string;
  url: string | null;
  what_it_does: string | null;
  pain_it_solves: string | null;
  who_has_pain: string | null;
  never_sound_like: string | null;
  product_brain: JsonValue;
  enabled_autonomy_phase: number;
  eligible_autonomy_phase: number;
  autonomy_stats: JsonValue;
  created_at: string;
  updated_at: string;
};

export type SignalRecord = {
  id: string;
  product_id: string;
  signal_type: SignalType;
  matched_known_product_id: string | null;
  connector_reason: string | null;
  platform: "reddit" | "hacker_news";
  post_url: string;
  post_id: string;
  post_content: string;
  author_handle: string | null;
  community: string | null;
  intent_score: number;
  pain_tags: string[];
  urgency: "low" | "medium" | "high";
  why: string;
  status: "new" | "reviewing" | "drafted" | "posted" | "rejected" | "ignored";
  created_at: string;
};

export type ConversationRecord = {
  id: string;
  signal_id: string;
  product_id: string;
  thread: JsonValue;
  status: "open" | "warm" | "posted" | "closed" | "rejected";
  converted: boolean;
  created_at: string;
  updated_at: string;
};

export type DraftRecord = {
  id: string;
  conversation_id: string;
  signal_id: string;
  draft_mode: DraftMode;
  draft_text: string;
  platform_tone: string | null;
  is_warm_moment: boolean;
  includes_product_mention: boolean;
  requires_manual_product_approval: boolean;
  policy_violations: string[];
  reviewed: boolean;
  approved: boolean | null;
  edited_before_post: boolean | null;
  auto_posted: boolean;
  rejection_reason: string | null;
  posted_at: string | null;
  created_at: string;
};

export type VoiceExampleRecord = {
  id: string;
  user_id: string;
  product_id: string;
  source_label: string | null;
  example_text: string;
  created_at: string;
};

export type PlatformConnectionRecord = {
  id: string;
  user_id: string;
  platform: "reddit";
  access_token_ciphertext: string | null;
  refresh_token_ciphertext: string | null;
  token_fingerprint: string | null;
  username: string | null;
  connected_at: string;
  last_used: string | null;
  revoked_at: string | null;
};

export type KnownProductRecord = {
  id: string;
  user_id: string;
  name: string;
  url: string | null;
  what_it_solves: string;
  audience: string | null;
  relationship_disclosure: string;
  created_at: string;
  updated_at: string;
};
