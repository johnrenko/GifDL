type Variant = { content_type: string; bitrate?: number; url: string };
type Tweet = {
  mediaDetails?: Array<{
    type: string;
    media_url_https?: string;
    video_info?: { variants: Variant[] };
  }>;
};

export function endpoint(id: string) {
  const token = ((Number(id) / 1e15) * Math.PI)
    .toString(36)
    .replace(/0|\./g, "");
  return (
    "https://cdn.syndication.twimg.com/tweet-result?id=" +
    id +
    "&token=" +
    token
  );
}

export function extract(text: string) {
  const item = (JSON.parse(text) as Tweet).mediaDetails?.[0];
  if (item?.type === "photo") return item.media_url_https;
  return item?.video_info?.variants
    .filter((v) => v.content_type === "video/mp4")
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]?.url;
}

export function extractFx(text: string, id: string): string | undefined {
  const post = JSON.parse(text).tweet;
  if (post?.id !== id) return;
  const item = post.media?.all?.[0];
  if (["video", "photo", "gif"].includes(item?.type)) return item.url;
}
