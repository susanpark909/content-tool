// Which app a saved post came from, and the small helpers every page uses to show it the same way.
// Everything saved before YouTube was added is "instagram" (the database default), so nothing old changes.
export type Platform = "instagram" | "youtube" | "shorts";

export const PLATFORMS: { key: Platform; label: string }[] = [
  { key: "instagram", label: "Instagram" },
  { key: "youtube", label: "YouTube" },
  { key: "shorts", label: "YouTube Shorts" },
];

export function platformLabel(p: string | null | undefined): string {
  return PLATFORMS.find((x) => x.key === p)?.label ?? "Instagram";
}

// The 11-character video id from any YouTube link: watch?v=, youtu.be/, /shorts/, /live/, /embed/, phone (m.) links.
export function youtubeIdOf(url: string): string | null {
  const s = url.trim();
  const m =
    s.match(/youtu\.be\/([A-Za-z0-9_-]{11})/i) ??
    s.match(/youtube\.com\/(?:shorts|live|embed|v)\/([A-Za-z0-9_-]{11})/i) ??
    s.match(/youtube\.com\/watch\?(?:[^#\s]*&)?v=([A-Za-z0-9_-]{11})/i);
  return m?.[1] ?? null;
}

// which app a saved post is from, read off its saved link (YouTube links are saved as /shorts/ or /watch?v=)
export function platformOfUrl(url: string | null | undefined): Platform {
  if (!url) return "instagram";
  if (/youtube\.com\/shorts\//i.test(url)) return "shorts";
  if (/youtube\.com\/watch|youtu\.be\//i.test(url)) return "youtube";
  return "instagram";
}
// a creator's app: YouTube channels are saved as "yt:handle"
export function platformOfOwner(owner: string | null | undefined): Platform {
  return owner?.startsWith("yt:") ? "youtube" : "instagram";
}

export function isYouTubeLink(url: string): boolean {
  return youtubeIdOf(url) != null;
}

// every YouTube video link in some pasted text
export function youtubeLinksIn(raw: string): string[] {
  return raw.match(/https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?[^\s,]*|shorts\/[^\s,]+|live\/[^\s,]+|embed\/[^\s,]+)|youtu\.be\/[^\s,]+)/gi) ?? [];
}

// The one saved link for a YouTube video, so the same video pasted in different shapes is never saved twice.
export function youtubeCanonical(id: string, shorts: boolean): string {
  return shorts ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`;
}

// YouTube channels are saved as "yt:handle", so a YouTube channel never gets mixed up with an Instagram account
// that happens to have the same name (their averages and outliers stay separate).
export const YT_PREFIX = "yt:";
export function isYouTubeOwner(owner: string | null | undefined): boolean {
  return !!owner && owner.startsWith(YT_PREFIX);
}
export function handleOf(owner: string | null | undefined): string {
  if (!owner) return "";
  return owner.startsWith(YT_PREFIX) ? owner.slice(YT_PREFIX.length) : owner;
}
// "@name", the way every page shows a creator
export function atName(owner: string | null | undefined): string {
  const h = handleOf(owner);
  return h ? (h.startsWith("UC") && h.length === 24 ? h : "@" + h) : "";
}
// the creator's own page on their app
export function creatorProfileUrl(owner: string): string {
  if (isYouTubeOwner(owner)) {
    const h = handleOf(owner);
    return h.startsWith("UC") && h.length === 24 ? `https://www.youtube.com/channel/${h}` : `https://www.youtube.com/@${h}`;
  }
  return `https://www.instagram.com/${owner}/`;
}
