import { createClient } from "@/lib/supabase/server";
import { extractHookBodyCta } from "@/lib/reel-hook-extraction";
import { YT_PREFIX, youtubeCanonical, youtubeIdOf, type Platform } from "@/lib/platform";

// YouTube videos and Shorts, one link at a time. Three sources, cheapest first:
//  1. YouTube's public oEmbed (free, no key): title, channel handle, thumbnail.
//  2. YouTube Data API (free, needs YOUTUBE_API_KEY): exact views, likes, comments, posted date, length, channel picture.
//  3. One scraper run ($0.0007 per video): the transcript (from YouTube's captions), plus views and length when there's no key.
// Nothing here ever calls the Instagram scrapers.
const TRANSCRIPT_ACTOR = "supreme_coder~youtube-transcript-scraper";

type Details = {
  title: string | null;
  description: string | null;
  handle: string | null;
  channelId: string | null;
  avatar: string | null;
  thumbnail: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  postedAt: string | null;
  duration: number | null;
};

// captions come back with HTML codes for some characters (it&#39;s): turn them back into the real characters
function decode(t: string): string {
  return t
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

// "PT1H2M10S" -> 3730
function isoSeconds(d: string | undefined): number | null {
  const m = d?.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  return Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0);
}

async function getJson(url: string, ms = 10_000): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ms), cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// Is it a Short? youtube.com/shorts/<id> opens for a Short and redirects to the normal watch page for anything else.
async function isShort(id: string, linkSaysShorts: boolean): Promise<boolean> {
  if (linkSaysShorts) return true;
  try {
    const res = await fetch(`https://www.youtube.com/shorts/${id}`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(6000), cache: "no-store" });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function oembed(id: string): Promise<Partial<Details>> {
  const j = await getJson(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`);
  if (!j) return {};
  const authorUrl = String(j.author_url ?? "");
  return {
    title: (j.title as string) ?? null,
    handle: authorUrl.match(/youtube\.com\/@([^/?#]+)/)?.[1] ?? null,
    channelId: authorUrl.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})/)?.[1] ?? null,
    thumbnail: (j.thumbnail_url as string) ?? null,
  };
}

async function dataApi(id: string): Promise<Partial<Details>> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return {};
  const v = await getJson(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${id}&key=${key}`);
  const item = (v?.items as Record<string, Record<string, unknown>>[] | undefined)?.[0];
  if (!item) return {};
  const sn = item.snippet as Record<string, unknown>;
  const st = item.statistics as Record<string, unknown>;
  const thumbs = (sn.thumbnails ?? {}) as Record<string, { url?: string }>;
  const channelId = (sn.channelId as string) ?? null;
  let handle: string | null = null;
  let avatar: string | null = null;
  if (channelId) {
    const c = await getJson(`https://www.googleapis.com/youtube/v3/channels?part=snippet&id=${channelId}&key=${key}`);
    const cs = ((c?.items as Record<string, Record<string, unknown>>[] | undefined)?.[0]?.snippet ?? {}) as Record<string, unknown>;
    handle = typeof cs.customUrl === "string" ? cs.customUrl.replace(/^@/, "") : null;
    const ct = (cs.thumbnails ?? {}) as Record<string, { url?: string }>;
    avatar = ct.medium?.url ?? ct.default?.url ?? null;
  }
  return {
    title: (sn.title as string) ?? null,
    description: (sn.description as string) ?? null,
    channelId,
    handle,
    avatar,
    thumbnail: thumbs.maxres?.url ?? thumbs.high?.url ?? thumbs.medium?.url ?? null,
    views: num(st?.viewCount),
    likes: num(st?.likeCount),
    comments: num(st?.commentCount),
    postedAt: (sn.publishedAt as string) ?? null,
    duration: isoSeconds((item.contentDetails as Record<string, string>)?.duration),
  };
}

type TranscriptResult = { transcript: string | null; views: number | null; duration: number | null; description: string | null; title: string | null; author: string | null; channelId: string | null; likes?: number | null; postedAt?: string | null; noSpeech?: boolean };

// Captions first ($0.0007). Many Shorts have captions turned off: then a second scraper listens to the audio
// (about $0.011 a minute, so a Short is about a cent). Videos over 3 minutes with no captions are skipped: longer audio can't be
// transcribed inside our time window, and the scraper's newer versions give up straight away if asked for more.
async function transcriptOf(id: string): Promise<TranscriptResult> {
  const first = await captionsOf(id);
  if (first.transcript) return first;
  const second = await listenTo(id);
  return { ...first, ...Object.fromEntries(Object.entries(second).filter(([, v]) => v != null)) } as TranscriptResult;
}

const AI_ACTOR = "codepoetry~youtube-transcript-ai-scraper";
// Pinned to the version that worked on 2026-11-28 (2.8.64 came out 2026-11-30).
const AI_ACTOR_BUILD = "2.8.56";
async function listenTo(id: string): Promise<Partial<TranscriptResult>> {
  const token = process.env.APIFY_API_TOKEN;
  if (!token) return {};
  try {
    // The scraper refuses to start when its time limit is short (with 170 seconds it quit at once, nothing returned),
    // so it gets 10 minutes; a Short normally finishes in about 25 seconds and our own wait below is what bounds it.
    const res = await fetch(`https://api.apify.com/v2/acts/${AI_ACTOR}/run-sync-get-dataset-items?token=${token}&timeout=600&build=${AI_ACTOR_BUILD}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startUrls: [{ url: `https://www.youtube.com/watch?v=${id}` }], outputFormats: ["text"], enableAiFallback: true, skipAiFallbackIfLongerThan: 3, maxAiMinutes: 3, useAnyAvailableCaptionLanguage: true }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!res.ok) return {};
    const item = ((await res.json()) as Record<string, unknown>[])[0];
    if (!item) return {};
    const md = (item.metadata ?? {}) as Record<string, unknown>;
    const raw = decode(String(item.transcript_text ?? "")).replace(/\s+/g, " ").trim();
    // only music or sound effects, no words ("*music*", "[Music]")
    const words = raw.replace(/[*[(][^*\])]*[*\])]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const up = String(md.upload_date ?? "");
    return {
      transcript: words.split(" ").length >= 3 ? raw : null,
      noSpeech: !!raw && words.split(" ").length < 3,
      views: num(md.view_count),
      likes: num(md.like_count),
      duration: num(md.duration),
      description: (md.description as string) ?? null,
      title: (md.title as string) ?? null,
      author: (md.channel as string) ?? null,
      channelId: (md.channel_id as string) ?? null,
      postedAt: /^\d{8}$/.test(up) ? `${up.slice(0, 4)}-${up.slice(4, 6)}-${up.slice(6)}T12:00:00Z` : null,
    };
  } catch {
    return {};
  }
}

async function captionsOf(id: string): Promise<TranscriptResult> {
  const empty: TranscriptResult = { transcript: null, views: null, duration: null, description: null, title: null, author: null, channelId: null };
  const token = process.env.APIFY_API_TOKEN;
  if (!token) return empty;
  try {
    const res = await fetch(`https://api.apify.com/v2/acts/${TRANSCRIPT_ACTOR}/run-sync-get-dataset-items?token=${token}&timeout=60`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ urls: [{ url: `https://www.youtube.com/watch?v=${id}` }], outputFormat: "text" }),
      signal: AbortSignal.timeout(65_000),
    });
    if (!res.ok) return empty;
    const item = ((await res.json()) as Record<string, unknown>[])[0];
    if (!item) return empty;
    const raw = item.transcript;
    const text =
      typeof raw === "string"
        ? raw
        : Array.isArray(raw)
          ? raw.map((s) => (typeof s === "string" ? s : String((s as { text?: string }).text ?? ""))).join(" ")
          : "";
    const vd = (item.videoDetails ?? {}) as Record<string, unknown>;
    return {
      transcript: decode(text).replace(/\s+/g, " ").trim() || null,
      views: num(vd.viewCount),
      duration: num(vd.lengthSeconds),
      description: (vd.shortDescription as string) ?? null,
      title: (vd.title as string) ?? null,
      author: (vd.author as string) ?? null,
      channelId: (vd.channelId as string) ?? null,
    };
  } catch {
    return empty;
  }
}

export const NO_CAPTIONS = "Couldn't get a transcript: this YouTube video has no captions and wasn't transcribed (videos over 3 minutes without captions are skipped).";
export const NO_SPEECH = "No spoken words in this video, only music or sound.";

// The post text shown in the Library: the title, then the description.
function captionFrom(title: string | null, description: string | null): string | null {
  const parts = [title?.trim(), description?.trim()].filter(Boolean);
  return parts.length ? parts.join("\n\n").slice(0, 2200) : null;
}

export type YouTubeResult = { url: string; status: "saved" | "already" | "error"; message?: string };

// Saves each YouTube link into the Library (with its transcript and hook), or refreshes it if it's already there.
// A video already saved with its transcript costs nothing again: only the free numbers are refreshed.
export async function analyzeYouTubeLinks(links: string[], opts: { saveNote?: string | null } = {}): Promise<YouTubeResult[]> {
  const supabase = await createClient();
  const note = opts.saveNote?.trim() || null;
  const out: YouTubeResult[] = [];
  const seen = new Set<string>();
  for (const link of links) {
    const id = youtubeIdOf(link);
    if (!id) {
      out.push({ url: link, status: "error", message: "That doesn't look like a YouTube video link." });
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    try {
      out.push(await analyzeOne(supabase, id, link, note));
    } catch (e) {
      out.push({ url: link, status: "error", message: e instanceof Error ? e.message : "Couldn't save this video." });
    }
  }
  return out;
}

async function analyzeOne(supabase: Awaited<ReturnType<typeof createClient>>, id: string, link: string, note: string | null): Promise<YouTubeResult> {
  const now = new Date().toISOString();
  const { data: existing } = await supabase.from("ct_reels").select("id, url, transcript, transcription_status, hook_text").eq("short_code", id).in("platform", ["youtube", "shorts"]).maybeSingle();

  if (existing) {
    const needsTranscript = !existing.transcript;
    const [api, tr] = await Promise.all([dataApi(id), needsTranscript ? transcriptOf(id) : Promise.resolve(null)]);
    const update: Record<string, unknown> = { created_at: now, ...(note ? { save_note: note } : {}) };
    if (api.views != null) Object.assign(update, { views: api.views, likes: api.likes ?? 0, comments_count: api.comments ?? 0 });
    // no YouTube key: the numbers the scraper read are better than none
    else if (tr?.views != null) Object.assign(update, { views: tr.views, ...(tr.likes != null ? { likes: tr.likes } : {}) });
    const dur = api.duration ?? tr?.duration ?? null;
    if (dur != null) update.duration_seconds = dur;
    const posted = api.postedAt ?? tr?.postedAt ?? null;
    if (posted) update.posted_at = posted;
    if (tr?.transcript) Object.assign(update, { transcript: tr.transcript, transcription_status: "ready", transcription_error: null });
    else if (needsTranscript) Object.assign(update, { transcription_status: "error", transcription_error: tr?.noSpeech ? NO_SPEECH : NO_CAPTIONS });
    await supabase.from("ct_reels").update(update).eq("id", existing.id);
    if (tr?.transcript || (existing.transcript && !existing.hook_text)) await extractHookBodyCta(existing.id as string);
    return { url: existing.url as string, status: "already" };
  }

  const [shorts, oe, api, tr] = await Promise.all([isShort(id, /\/shorts\//i.test(link)), oembed(id), dataApi(id), transcriptOf(id)]);
  const platform: Platform = shorts ? "shorts" : "youtube";
  const url = youtubeCanonical(id, shorts);
  const handle = api.handle ?? oe.handle ?? null;
  const channelId = api.channelId ?? oe.channelId ?? tr.channelId ?? null;
  if (!oe.title && !api.title && !tr.title) throw new Error("Couldn't find this YouTube video. It may be private or deleted.");
  const owner = handle ? YT_PREFIX + handle : channelId ? YT_PREFIX + channelId : null;

  const { data: batch, error: batchError } = await supabase
    .from("ct_research_batches")
    .insert({ kind: "single_reel", input_value: link, creator_username: owner, creator_avatar_url: api.avatar ?? null })
    .select("id")
    .single();
  if (batchError) throw new Error(batchError.message);

  const { data: row, error } = await supabase
    .from("ct_reels")
    .insert({
      batch_id: batch.id,
      platform,
      post_type: "reel",
      url,
      short_code: id,
      caption: captionFrom(api.title ?? oe.title ?? tr.title, api.description ?? tr.description),
      thumbnail_url: api.thumbnail ?? oe.thumbnail ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      owner_username: owner,
      owner_avatar_url: api.avatar ?? null,
      posted_at: api.postedAt ?? tr.postedAt ?? null,
      views: api.views ?? tr.views ?? 0,
      likes: api.likes ?? tr.likes ?? 0,
      comments_count: api.comments ?? 0,
      duration_seconds: api.duration ?? tr.duration ?? null,
      scan_only: false,
      transcript: tr.transcript,
      transcription_status: tr.transcript ? "ready" : "error",
      transcription_error: tr.transcript ? null : tr.noSpeech ? NO_SPEECH : NO_CAPTIONS,
      created_at: now,
      ...(note ? { save_note: note } : {}),
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  if (tr.transcript) await extractHookBodyCta(row.id as string);
  return { url, status: "saved" };
}
