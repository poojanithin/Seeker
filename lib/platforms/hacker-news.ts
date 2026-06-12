export type PublicThreadCandidate = {
  platform: "hacker_news" | "reddit";
  post_url: string;
  post_id: string;
  post_content: string;
  author_handle?: string;
  community?: string;
};

export async function searchHackerNews(query: string, limit = 10): Promise<PublicThreadCandidate[]> {
  const url = new URL("https://hn.algolia.com/api/v1/search");
  url.searchParams.set("query", query);
  url.searchParams.set("tags", "story,comment");
  url.searchParams.set("hitsPerPage", String(Math.min(limit, 20)));

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HN search failed with ${response.status}`);
  }

  const json = (await response.json()) as {
    hits?: Array<{
      objectID?: string;
      title?: string;
      story_title?: string;
      comment_text?: string;
      author?: string;
      url?: string;
      story_url?: string;
    }>;
  };

  return (json.hits ?? [])
    .filter((hit) => hit.objectID)
    .map((hit) => {
      const title = hit.title ?? hit.story_title ?? "";
      const content = [title, hit.comment_text ?? ""].filter(Boolean).join("\n");
      return {
        platform: "hacker_news" as const,
        post_url: hit.url ?? hit.story_url ?? `https://news.ycombinator.com/item?id=${hit.objectID}`,
        post_id: String(hit.objectID),
        post_content: content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
        author_handle: hit.author,
        community: "Hacker News"
      };
    })
    .filter((candidate) => candidate.post_content.length >= 20);
}
