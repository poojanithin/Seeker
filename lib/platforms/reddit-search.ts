import { getServerEnv } from "@/lib/env";
import type { PublicThreadCandidate } from "@/lib/platforms/hacker-news";

export async function searchRedditPublic(input: {
  subreddit: string;
  query: string;
  limit?: number;
}): Promise<PublicThreadCandidate[]> {
  const env = getServerEnv();
  const url = new URL(`https://www.reddit.com/r/${encodeURIComponent(input.subreddit)}/search.json`);
  url.searchParams.set("q", input.query);
  url.searchParams.set("restrict_sr", "1");
  url.searchParams.set("sort", "new");
  url.searchParams.set("limit", String(Math.min(input.limit ?? 10, 25)));

  const response = await fetch(url, {
    headers: {
      "user-agent": env.REDDIT_USER_AGENT
    }
  });

  if (!response.ok) {
    throw new Error(`Reddit public search failed with ${response.status}`);
  }

  const json = (await response.json()) as {
    data?: {
      children?: Array<{
        data?: {
          id?: string;
          title?: string;
          selftext?: string;
          author?: string;
          permalink?: string;
          subreddit_name_prefixed?: string;
        };
      }>;
    };
  };

  return (json.data?.children ?? [])
    .map((child) => child.data)
    .filter((data): data is NonNullable<typeof data> => Boolean(data?.id))
    .map((data) => ({
      platform: "reddit" as const,
      post_url: `https://www.reddit.com${data.permalink ?? ""}`,
      post_id: String(data.id),
      post_content: [data.title, data.selftext].filter(Boolean).join("\n").trim(),
      author_handle: data.author,
      community: data.subreddit_name_prefixed ?? `r/${input.subreddit}`
    }))
    .filter((candidate) => candidate.post_content.length >= 20);
}
