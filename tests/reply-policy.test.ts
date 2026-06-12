import { describe, expect, it } from "vitest";
import { validateOpeningReply } from "@/lib/policy/reply-policy";
import type { KnownProductRecord, ProductRecord } from "@/lib/types";

const product: ProductRecord = {
  id: "00000000-0000-0000-0000-000000000001",
  user_id: "00000000-0000-0000-0000-000000000002",
  name: "Seeker",
  url: "https://seeker.dev",
  what_it_does: "Finds high-intent conversations",
  pain_it_solves: "Manual founder distribution",
  who_has_pain: "Founders",
  never_sound_like: "salesy, chatbot",
  product_brain: {},
  enabled_autonomy_phase: 1,
  eligible_autonomy_phase: 1,
  autonomy_stats: {},
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
};

const knownProduct: KnownProductRecord = {
  id: "00000000-0000-0000-0000-000000000003",
  user_id: product.user_id,
  name: "LaunchMap",
  url: "https://launchmap.example",
  what_it_solves: "Helps founders find launch communities",
  audience: "B2B founders",
  relationship_disclosure: "not affiliated, just seems relevant",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
};

describe("validateOpeningReply", () => {
  it("blocks product mentions, links, banned phrases, and unsupported experience claims", () => {
    const result = validateOpeningReply({
      draftText:
        "Great question, I built Seeker for this. You should check out https://seeker.dev because we solved this.",
      product,
      originalPost: "I keep missing good founder distribution conversations and launch opportunities.",
      painTags: ["founder distribution"]
    });

    expect(result.allowed).toBe(false);
    expect(result.violations).toContain("Opening replies must not mention the product");
    expect(result.violations).toContain("Opening replies must not include links");
    expect(result.violations).toContain("Banned phrase: great question");
    expect(result.violations).toContain("First-person experience claims require founder-provided context");
  });

  it("allows a specific founder-distribution helper reply", () => {
    const result = validateOpeningReply({
      draftText:
        "This sounds like a distribution problem more than a launch problem. I'd start by listing the communities where the pain already shows up, then only reply where you can add something specific. Which group is giving you the clearest signal right now?",
      product,
      signalType: "founder_distribution_pain",
      draftMode: "founder_distribution_help",
      originalPost: "I'm a founder struggling with distribution and finding the right communities before launch.",
      painTags: ["founder distribution"],
      casualContext: true
    });

    expect(result.allowed).toBe(true);
  });

  it("allows direct known-product recommendations only with disclosure", () => {
    const result = validateOpeningReply({
      draftText:
        "LaunchMap is worth looking at for this exact launch community problem, and I'm not affiliated, just seems relevant. The useful test is whether it can point you to people already asking for this.",
      product,
      signalType: "user_solution_pain",
      draftMode: "user_direct_recommendation",
      recommendedProduct: knownProduct,
      originalPost: "I need a way to find launch communities where users are already discussing this problem.",
      painTags: ["launch community"]
    });

    expect(result.allowed).toBe(true);
    expect(result.includesRecommendationMention).toBe(true);
    expect(result.requiresManualProductApproval).toBe(true);
  });

  it("blocks direct recommendations without disclosure", () => {
    const result = validateOpeningReply({
      draftText: "LaunchMap is worth looking at for this launch community problem.",
      product,
      signalType: "user_solution_pain",
      draftMode: "user_direct_recommendation",
      recommendedProduct: knownProduct,
      originalPost: "I need a way to find launch communities where users are already discussing this problem.",
      painTags: ["launch community"]
    });

    expect(result.allowed).toBe(false);
    expect(result.violations).toContain(
      "Direct recommendations must disclose the founder relationship or lack of affiliation"
    );
  });
});
