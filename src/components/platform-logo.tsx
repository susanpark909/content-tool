import { useId } from "react";
import { MaterialIcon } from "@/components/ui/material-icon";
import { platformLabel, platformOfUrl, type Platform } from "@/lib/platform";

// Hover text for the small link icon on post rows: what the post is and where the link opens.
export function postLinkTitle(url: string, postType: string): string {
  const p = platformOfUrl(url);
  if (p === "shorts") return "Short. View on YouTube";
  if (p === "youtube") return "Video. View on YouTube";
  return postType === "reel" ? "Reel. View on Instagram" : "Carousel. View on Instagram";
}

// The small icon on every post row (Library, creator pages) that opens the post where it lives.
// YouTube posts show the YouTube or Shorts logo; Instagram keeps its reel / carousel icons.
// `phone` is the smaller icon used in the stacked phone rows.
export function PostLinkIcon({ url, postType, phone = false }: { url: string; postType: string; phone?: boolean }) {
  const p = platformOfUrl(url);
  if (p !== "instagram") return <PlatformLogo platform={p} size={phone ? 14 : 18} />;
  if (phone) return <MaterialIcon name={postType === "reel" ? "smart_display" : "collections"} size={14} className={postType === "reel" ? "text-[#FF1F8F]" : "text-[#2F6BFF]"} />;
  return postType === "reel" ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FF1F8F" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1.2" fill="#FF1F8F" stroke="none" />
    </svg>
  ) : (
    <MaterialIcon name="collections" size={19} className="text-[#2F6BFF]" />
  );
}

// The one small logo for where a post came from (Instagram, YouTube or YouTube Shorts), used on every page
// so it looks the same everywhere.
export function PlatformLogo({ platform, size = 16, className = "" }: { platform: Platform; size?: number; className?: string }) {
  const id = useId();
  const label = platformLabel(platform);
  return (
    <span role="img" aria-label={label} title={label} className={`inline-flex flex-none items-center justify-center ${className}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
        {platform === "instagram" && (
          <>
            <defs>
              <linearGradient id={`ig${id}`} x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stopColor="#FEDA75" />
                <stop offset="0.3" stopColor="#FA7E1E" />
                <stop offset="0.6" stopColor="#D62976" />
                <stop offset="0.85" stopColor="#962FBF" />
                <stop offset="1" stopColor="#4F5BD5" />
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="20" height="20" rx="6" fill={`url(#ig${id})`} />
            <circle cx="12" cy="12" r="4.3" fill="none" stroke="#fff" strokeWidth="2" />
            <circle cx="17.2" cy="6.8" r="1.3" fill="#fff" />
          </>
        )}
        {platform === "youtube" && (
          <>
            <rect x="1" y="4.5" width="22" height="15" rx="4.5" fill="#FF0000" />
            <path d="M9.8 8.6v6.8l5.9-3.4z" fill="#fff" />
          </>
        )}
        {platform === "shorts" && (
          <>
            <rect x="6" y="1.5" width="12" height="21" rx="6" fill="#FF0000" transform="rotate(-25 12 12)" />
            <path d="M10 8.8v6.4l5.4-3.2z" fill="#fff" />
          </>
        )}
      </svg>
    </span>
  );
}
