import { createClient } from "@/lib/supabase/server";
import { PageShell } from "@/components/ui/page-shell";
import { VideosClient, type VideoRow } from "./videos-client";

export const dynamic = "force-dynamic";

export default async function VideosPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("ct_videos").select("id, name, path, size_bytes, created_at, width, height, fps, duration_seconds, cover_path, cover_name").order("created_at", { ascending: false });
  // Cover photos live in the same private bucket, so each one gets a short-lived link to show it.
  const coverPaths = (data ?? []).map((v) => v.cover_path as string | null).filter((p): p is string => !!p);
  const signed = coverPaths.length ? (await supabase.storage.from("videos").createSignedUrls(coverPaths, 3600)).data ?? [] : [];
  const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));
  const videos: VideoRow[] = (data ?? []).map((v) => ({
    id: v.id as string,
    name: v.name as string,
    path: v.path as string,
    size: Number(v.size_bytes),
    createdAt: v.created_at as string,
    width: v.width as number | null,
    height: v.height as number | null,
    fps: v.fps == null ? null : Number(v.fps),
    duration: v.duration_seconds == null ? null : Number(v.duration_seconds),
    coverPath: (v.cover_path as string | null) ?? null,
    coverName: (v.cover_name as string | null) ?? null,
    coverUrl: v.cover_path ? urlOf.get(v.cover_path as string) ?? null : null,
  }));
  return (
    <PageShell>
      <div>
        <h1 className="text-[34px] leading-[0.95] font-black tracking-[-0.04em] md:text-[64px]">
          Videos
          <span className="ml-1 inline-block size-2 rounded-full bg-[#C6FF3D] align-baseline md:size-3" />
        </h1>
        <p className="mt-1 text-[13.5px] font-medium text-[#4a4a48] md:mt-2 md:text-[15px]">Upload a video from your phone, add a cover photo to it, and download either back exactly as it was, with no quality lost.</p>
      </div>
      <VideosClient initial={videos} />
    </PageShell>
  );
}
