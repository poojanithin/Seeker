import type { DraftMode, KnownProductRecord, ProductRecord, SignalType } from "@/lib/types";

export const REJECTION_REPLY_DOES_NOT_DESERVE_THREAD =
  "This reply would not deserve to be in the thread";

export type ReplyPolicyInput = {
  draftText: string;
  product: Pick<ProductRecord, "name" | "url" | "never_sound_like">;
  signalType?: SignalType;
  draftMode?: DraftMode;
  recommendedProduct?: Pick<KnownProductRecord, "name" | "url" | "relationship_disclosure"> | null;
  originalPost: string;
  painTags?: string[];
  isWarmMoment?: boolean;
  founderExperienceAllowed?: boolean;
  casualContext?: boolean;
};

export type ReplyPolicyResult = {
  allowed: boolean;
  violations: string[];
  includesProductMention: boolean;
  includesRecommendationMention: boolean;
  requiresManualProductApproval: boolean;
};

const bannedPhrases = [
  "delve",
  "dive in",
  "unpack",
  "nuanced",
  "landscape",
  "i hope this helps",
  "great question",
  "you should check out"
];

const linkPattern = /\b(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|io|ai|dev|app|co|net|org)\b)/i;
const bulletPattern = /^\s*(?:[-*+]|\d+[.)])\s+/m;
const firstPersonExperiencePattern =
  /\b(?:i|we)\s+(?:built|made|created|launched|ran|used|tried|fixed|solved|learned|saw|found|dealt with|went through|have|had|did)\b/i;

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function sentenceCount(value: string): number {
  const matches = value
    .trim()
    .split(/[.!?]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  return matches.length;
}

function productTerms(product: Pick<ProductRecord | KnownProductRecord, "name" | "url">): string[] {
  const terms = [product.name];

  if (product.url) {
    try {
      const host = new URL(product.url).hostname.replace(/^www\./, "");
      terms.push(host, host.split(".")[0] ?? "");
    } catch {
      terms.push(product.url);
    }
  }

  return terms
    .map((term) => normalize(term))
    .filter((term) => term.length >= 3)
    .filter((term, index, all) => all.indexOf(term) === index);
}

function containsNamedProductMention(
  draft: string,
  product: Pick<ProductRecord | KnownProductRecord, "name" | "url">
): boolean {
  const normalizedDraft = normalize(draft);
  return productTerms(product).some((term) => normalizedDraft.includes(term));
}

function containsDisclosure(
  draft: string,
  recommendedProduct: Pick<KnownProductRecord, "relationship_disclosure"> | null | undefined
): boolean {
  const normalizedDraft = normalize(draft);
  const disclosure = normalize(recommendedProduct?.relationship_disclosure ?? "");

  if (!disclosure) {
    return false;
  }

  if (normalizedDraft.includes(disclosure)) {
    return true;
  }

  return /\b(?:i built|we built|i know|i've used|i have used|not affiliated|no affiliation|friend built|they built)\b/i.test(
    draft
  );
}

function significantTerms(value: string): string[] {
  return normalize(value)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((term) => term.length >= 5)
    .filter(
      (term) =>
        ![
          "about",
          "after",
          "before",
          "could",
          "their",
          "there",
          "these",
          "those",
          "would",
          "should",
          "really",
          "because"
        ].includes(term)
    );
}

function hasThreadSpecificity(draft: string, originalPost: string, painTags: string[]): boolean {
  const draftTerms = new Set(significantTerms(draft));
  const postTerms = significantTerms(originalPost);
  const matchedPostTerms = postTerms.filter((term) => draftTerms.has(term));
  const matchedPainTags = painTags.some((tag) =>
    normalize(tag)
      .split(/\s+/)
      .some((term) => term.length >= 4 && draftTerms.has(term))
  );

  return matchedPainTags || matchedPostTerms.length >= 1;
}

export function validateOpeningReply(input: ReplyPolicyInput): ReplyPolicyResult {
  const draft = input.draftText.trim();
  const violations: string[] = [];
  const normalizedDraft = normalize(draft);
  const draftMode = input.draftMode ?? "founder_distribution_help";
  const signalType = input.signalType ?? "founder_distribution_pain";
  const includesProductMention = containsNamedProductMention(draft, input.product);
  const includesRecommendationMention = input.recommendedProduct
    ? containsNamedProductMention(draft, input.recommendedProduct)
    : false;
  const isDirectRecommendation =
    signalType === "user_solution_pain" && draftMode === "user_direct_recommendation";
  const requiresManualProductApproval = includesProductMention || includesRecommendationMention;

  if (!draft) {
    violations.push("Draft cannot be empty");
  }

  if (sentenceCount(draft) > 3) {
    violations.push("Opening replies must be at most 3 sentences");
  }

  if (draft.includes("—")) {
    violations.push("Opening replies must not use em dashes");
  }

  if (linkPattern.test(draft)) {
    violations.push("Opening replies must not include links");
  }

  if (includesProductMention && !input.isWarmMoment) {
    violations.push("Opening replies must not mention the product");
  }

  if (includesProductMention && input.isWarmMoment) {
    violations.push("Product mentions require manual approval");
  }

  if (includesRecommendationMention && !isDirectRecommendation) {
    violations.push("Known-product recommendations are only allowed in direct recommendation mode");
  }

  if (isDirectRecommendation) {
    if (!input.recommendedProduct) {
      violations.push("Direct recommendation mode requires a matched known product");
    } else if (!includesRecommendationMention) {
      violations.push("Direct recommendation mode must name the matched known product");
    }

    if (!containsDisclosure(draft, input.recommendedProduct)) {
      violations.push("Direct recommendations must disclose the founder relationship or lack of affiliation");
    }
  }

  const bannedPhrase = bannedPhrases.find((phrase) => normalizedDraft.includes(phrase));
  if (bannedPhrase) {
    violations.push(`Banned phrase: ${bannedPhrase}`);
  }

  if (input.product.never_sound_like) {
    const forbiddenVoice = normalize(input.product.never_sound_like)
      .split(",")
      .map((term) => term.trim())
      .filter((term) => term.length >= 3);
    const matchedForbiddenVoice = forbiddenVoice.find((term) => normalizedDraft.includes(term));
    if (matchedForbiddenVoice) {
      violations.push(`Matches forbidden voice guidance: ${matchedForbiddenVoice}`);
    }
  }

  if (!input.founderExperienceAllowed && firstPersonExperiencePattern.test(draft)) {
    violations.push("First-person experience claims require founder-provided context");
  }

  if (input.casualContext && bulletPattern.test(draft)) {
    violations.push("Casual opening replies must not use bullet points");
  }

  if (!hasThreadSpecificity(draft, input.originalPost, input.painTags ?? [])) {
    violations.push(REJECTION_REPLY_DOES_NOT_DESERVE_THREAD);
  }

  return {
    allowed: violations.length === 0,
    violations,
    includesProductMention,
    includesRecommendationMention,
    requiresManualProductApproval
  };
}
