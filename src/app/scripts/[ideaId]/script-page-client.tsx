"use client";

import { IDEA_FORMATS, formatIcon, type IdeaFormat } from "@/lib/idea-format";
import { FormatGate } from "@/components/format-gate";
import { narrationSeconds } from "@/lib/narration";
import { matchesSearch } from "@/lib/search-match";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { MaterialIcon } from "@/components/ui/material-icon";
import { AutoTextarea } from "@/components/auto-textarea";
import { DictateButton } from "@/components/dictate-button";
import { IdeaAttachments, type IdeaAttachment } from "@/components/idea-attachments";
import { copyText } from "@/lib/copy-text";
import { titleFromScript } from "@/lib/idea-title";
import { ExcludeCreators } from "@/components/exclude-creators";
import { NotesLane } from "./notes-lane";
import { OutlierFilter } from "@/components/outlier-filter";
import { TypeChips, TypeFilter, TypePicker, UNTAGGED } from "@/components/types-ui";
import { setIdeaTypes } from "@/app/types/actions";
import type { ContentType } from "@/lib/content-types";
import type { Outliers } from "@/lib/creator-typicals";
import type { OutlierGoal } from "@/lib/outlier";
import { useRememberedState } from "@/lib/use-remembered-state";
import { autosaveScript, renameIdeaTitle, saveScriptSections, scheduleIdea, setIdeaDraft, setIdeaFormat, setIdeaGoal, setIdeaInspiration, setIdeaPosted, updateJournalContent } from "@/app/idea/actions";
import { getReelTranscript, listAttachableReels, type AttachableReel } from "../actions";
import { countMissingNotes, prepareNotes, suggestReels, type SuggestedReel } from "../suggest-actions";
import { EqualizerIcon } from "@/components/equalizer-icon";
import { DownloadMenu } from "@/components/download-menu";
import type { ExportData } from "@/lib/export-files";
import { stageOf, type Idea } from "@/app/idea/idea-table";
import { fmtN } from "@/lib/format";
import { fmtRate } from "@/lib/rates";
import { IDEA_GOALS, type IdeaGoal } from "@/lib/idea-goals";
import { GoalInfo } from "@/components/goal-info";
import { friendlyError } from "@/lib/friendly-error";
import { atName, platformOfUrl } from "@/lib/platform";

export type ScriptReel = {
  id: string;
  url: string;
  caption: string | null;
  thumbnailUrl: string | null;
  owner: string | null;
  postedAt: string | null;
  views: number;
  likes: number;
  comments: number;
  shares: number | null;
  reposts: number | null;
  saves: number | null;
  durationSeconds: number | null;
  transcript: string | null;
  hook: string | null;
  cta: string | null;
  outlier: Outliers;
  typeIds: string[];
};
export type VaultHook = {
  id: string;
  hook: string;
  owner: string | null;
  postedAt: string | null;
  views: number;
  comments: number;
  shares: number | null;
  reposts: number | null;
  saves: number | null;
  goals: string[];
  outlier: Outliers;
  typeIds: string[];
  pinned?: boolean;
};

type Tab = "hook" | "script";
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "hook", label: "Hook", icon: "phishing" },
  { key: "script", label: "Script", icon: "edit_note" },
];

type HookSort = "views" | "comments" | "shares" | "engagement";
const HOOK_SORTS: { key: HookSort; label: string; icon: string }[] = [
  { key: "views", label: "Most Views", icon: "visibility" },
  { key: "comments", label: "Most Comments", icon: "comment" },
  { key: "shares", label: "Most Shares", icon: "send" },
  { key: "engagement", label: "Top Engagement Rate", icon: "bolt" },
];
const GOAL_FILTERS: { key: string; label: string; icon: string }[] = [
  { key: "all", label: "All Goals", icon: "target" },
  { key: "views", label: "Views", icon: "visibility" },
  { key: "comments", label: "Comments", icon: "comment" },
  { key: "shares", label: "Shares", icon: "send" },
];

// One look for every dropdown on this page: a button that opens an on-brand list (not the browser's own popup).
function Dropdown({ icon, value, onChange, options, compact = false, prefix }: { icon: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; compact?: boolean; prefix?: string }) {
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const current = options.find((o) => o.value === value) ?? options[0];
  function toggle() {
    if (pos) return setPos(null);
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.max(190, r.width);
    setPos({ top: Math.min(r.bottom + 4, window.innerHeight - 280), left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), width });
  }
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={toggle}
        className={`relative flex w-full cursor-pointer items-center rounded-md border border-[#E4E4E2] bg-white text-left font-semibold text-[#0D0D0D] hover:border-[#BDBDBB] ${compact ? "h-9 pr-7 pl-8 text-[12.5px]" : "h-10 pr-8 pl-9 text-[13px] max-md:h-12 max-md:pl-11 max-md:text-[16px]"}`}
        style={{ borderColor: pos ? "#0D0D0D" : undefined }}
      >
        <MaterialIcon name={icon} size={compact ? 16 : 17} className={`pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#4a4a48] ${compact ? "" : "max-md:left-3.5 max-md:text-[22px]!"}`} />
        <span className="truncate">
          {prefix && <span className="mr-1 font-bold text-[#6b6b69]">{prefix}</span>}
          {current?.label}
        </span>
        <MaterialIcon name="expand_more" size={18} className={`pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[#4a4a48] ${compact ? "" : "max-md:text-[22px]!"}`} />
      </button>
      {pos &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[80]" onClick={() => setPos(null)} />
            <div style={{ top: pos.top, left: pos.left, width: pos.width }} className="fixed z-[81] flex max-h-[270px] flex-col overflow-y-auto rounded-lg border border-[#E4E4E2] bg-white py-1 shadow-[0_12px_32px_rgba(13,13,13,0.18)]">
              {options.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => {
                    onChange(o.value);
                    setPos(null);
                  }}
                  className="flex items-center gap-2 px-3 py-2 text-left text-[13px] font-semibold hover:bg-[#F6F6F5] max-md:py-3 max-md:text-[16px]"
                  style={{ background: o.value === value ? "#F0F0F1" : undefined }}
                >
                  <span className="flex size-4 flex-none items-center justify-center">{o.value === value && <MaterialIcon name="check" size={15} />}</span>
                  <span className="truncate">{o.label}</span>
                </button>
              ))}
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

// A labelled dropdown with a leading icon - used by every filter bar on this page.
function FilterSelect({ icon, value, onChange, options, label, compact = false }: { icon: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string; compact?: boolean }) {
  if (compact) return <Dropdown compact icon={icon} value={value} onChange={onChange} options={options} />;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[11px] font-extrabold tracking-wide text-[#6b6b69] uppercase max-md:hidden">{label}</span>
      <Dropdown icon={icon} value={value} onChange={onChange} options={options} />
    </div>
  );
}

// "Sort by" plus one small button that flips the order, so there's no second list of "least ..." options.
function SortField({ value, onChange, asc, onToggleAsc, compact = false }: { value: string; onChange: (v: string) => void; asc: boolean; onToggleAsc: () => void; compact?: boolean }) {
  const isDate = value === "date";
  const tip = asc ? (isDate ? "Oldest first. Click for newest first." : "Lowest first. Click for highest first.") : isDate ? "Newest first. Click for oldest first." : "Highest first. Click for lowest first.";
  if (compact)
    return (
      <div className="flex gap-1">
        <div className="min-w-[150px]">
          <Dropdown compact prefix="Sort" icon="swap_vert" value={value} onChange={onChange} options={SORT_OPTIONS} />
        </div>
        <button
          type="button"
          onClick={onToggleAsc}
          title={tip}
          aria-label={tip}
          className="flex size-9 flex-none items-center justify-center rounded-md border bg-white hover:border-[#0D0D0D]"
          style={{ borderColor: asc ? "#FF1F8F" : "#E4E4E2", color: asc ? "#FF1F8F" : "#0D0D0D" }}
        >
          <MaterialIcon name={asc ? "arrow_upward" : "arrow_downward"} size={18} />
        </button>
      </div>
    );
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[11px] font-extrabold tracking-wide text-[#6b6b69] uppercase">Sort by</span>
      <div className="flex gap-1.5">
        <div className="min-w-0 flex-1">
          <Dropdown icon="swap_vert" value={value} onChange={onChange} options={SORT_OPTIONS} />
        </div>
        <button
          type="button"
          onClick={onToggleAsc}
          title={tip}
          aria-label={tip}
          className="flex size-10 flex-none items-center justify-center rounded-md border bg-white hover:border-[#0D0D0D]"
          style={{ borderColor: asc ? "#FF1F8F" : "#E4E4E2", color: asc ? "#FF1F8F" : "#0D0D0D" }}
        >
          <MaterialIcon name={asc ? "arrow_upward" : "arrow_downward"} size={19} />
        </button>
      </div>
    </div>
  );
}
const SORT_OPTIONS = [
  { value: "views", label: "Views" },
  { value: "comments", label: "Comments" },
  { value: "shares", label: "Shares" },
  { value: "engagement", label: "Engagement rate" },
  { value: "date", label: "Date posted" },
  { value: "outlier", label: "Outlier score" },
];
const GOAL_OPTIONS = [
  { value: "all", label: "All goals" },
  { value: "views", label: "Views" },
  { value: "comments", label: "Comments" },
  { value: "shares", label: "Shares" },
];
type Metrics = { views: number; comments: number; shares?: number | null; postedAt?: string | null; outlier?: Outliers };
// Sorts highest first (or lowest first), with anything that has no number always at the bottom.
const byMetric = (key: string, asc: boolean, om: OutlierGoal = "views") => (x: Metrics, y: Metrics) => {
  const a = metricOf(x, key, om);
  const b = metricOf(y, key, om);
  if (a < 0 && b >= 0) return 1;
  if (b < 0 && a >= 0) return -1;
  return asc ? a - b : b - a;
};
function metricOf(h: Metrics, k: string, om: OutlierGoal = "views") {
  if (k === "outlier") return h.outlier?.[om] ?? -1;
  if (k === "date") return h.postedAt ? new Date(h.postedAt).getTime() : -1;
  if (k === "shares") return h.shares ?? -1;
  return k === "views" ? h.views : k === "comments" ? h.comments : h.views > 0 ? h.comments / h.views : -1;
}

// State remembered for this browser tab, so what you searched and what the AI found is still there when you come back.
function useTabState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(key);
      return raw != null ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (next: T) => {
    setValue(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {}
  };
  return [value, set] as const;
}

function AttachReelDialog({ onClose, onPick, currentId, types, onTypesChange, ideaTypeIds, ideaText, ideaId }: { onClose: () => void; onPick: (id: string | null) => void; currentId: string | null; types: ContentType[]; onTypesChange: (t: ContentType[]) => void; ideaTypeIds: string[]; ideaText: string; ideaId: string }) {
  // first you choose how: browse and filter yourself, or let the AI pick
  const [sugSeen, setSugSeen] = useTabState<string[]>("vh-ai-seen-" + ideaId, []);
  const [sugResults, setSugResults] = useTabState<SuggestedReel[] | null>("vh-ai-results-" + ideaId, null);
  const [mode, setMode] = useState<"pick" | "manual" | "ai">(sugResults && sugResults.length > 0 ? "ai" : "pick");
  // "Suggest For Me": describe the idea, get the three closest saved reels.
  const [brief, setBrief] = useTabState("vh-ai-brief-" + ideaId, ideaText);
  const [looking, setLooking] = useTabState("vh-ai-looking-" + ideaId, "");
  const [sugFormat, setSugFormat] = useTabState<"all" | "reel" | "carousel">("vh-ai-format-" + ideaId, "all");
  const [sugBusy, setSugBusy] = useState(false);
  const [sugStatus, setSugStatus] = useState<string | null>(null);
  const [sugError, setSugError] = useState<string | null>(null);
  async function findFive() {
    if (sugBusy) return;
    setSugBusy(true);
    setSugError(null);
    setSugResults(null);
    try {
      // first time only: a one-line skim note for each analyzed reel, a few at a time
      let remaining = await countMissingNotes();
      const total = remaining;
      while (remaining > 0) {
        setSugStatus(`Getting your library ready… ${total - remaining} of ${total}`);
        const r = await prepareNotes(15);
        if (r.remaining >= remaining) break;
        remaining = r.remaining;
      }
      setSugStatus("Reading your transcripts…");
      // the attached reel comes first, then everything already shown, so every run gives new ones
      const next = await suggestReels({ brief, looking, format: sugFormat, exclude: [...(currentId ? [currentId] : []), ...sugSeen] });
      setSugSeen([...sugSeen, ...next.map((n) => n.id)]);
      setSugResults(next);
    } catch (e) {
      setSugError(friendlyError(e, "Couldn't find suggestions. Try again."));
    } finally {
      setSugBusy(false);
      setSugStatus(null);
    }
  }
  const [reels, setReels] = useState<AttachableReel[] | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("views");
  const [asc, setAsc] = useState(false);
  const [outMetric, setOutMetric] = useState<OutlierGoal>("views");
  const [outMin, setOutMin] = useState(0);
  const [goal, setGoal] = useState("all");
  const [creator, setCreator] = useState<string[]>([]);
  // Starts on your idea's own type, so you see reels like the one you're about to write.
  const [typeFilter, setTypeFilter] = useState<string[]>(ideaTypeIds);
  const [excluded, setExcluded] = useRememberedState<string[]>("vh-attach-excluded", []);
  const [openId, setOpenId] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<Record<string, { transcript: string | null; hook: string | null } | "loading">>({});
  function toggleOpen(id: string) {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    if (!transcripts[id]) {
      setTranscripts((t) => ({ ...t, [id]: "loading" }));
      getReelTranscript(id)
        .then((r) => setTranscripts((t) => ({ ...t, [id]: r })))
        .catch(() => setTranscripts((t) => ({ ...t, [id]: { transcript: null, hook: null } })));
    }
  }
  useEffect(() => {
    listAttachableReels().then(setReels).catch(() => setReels([]));
  }, []);
  const creators = useMemo(() => Array.from(new Set((reels ?? []).map((r) => r.owner).filter((o): o is string => !!o))).sort(), [reels]);
  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (reels ?? [])
      .filter((r) => (goal === "all" || r.goals.includes(goal)) && (creator.length === 0 || (r.owner != null && creator.includes(r.owner))) && !(r.owner && excluded.includes(r.owner)) && matchesTypes(typeFilter, r.typeIds) && (outMin === 0 || (r.outlier[outMetric] ?? -1) >= outMin) && (!query || matchesSearch(`${r.searchText} ${r.text} ${r.owner ?? ""}`, query)))
      .sort(byMetric(sort, asc, outMetric))
      ;
  }, [reels, q, sort, asc, goal, creator, excluded, outMetric, outMin, typeFilter]);

  return (
    <div onClick={onClose} className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(13,13,13,0.35)] p-4 backdrop-blur-[6px] max-md:p-2">
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-full w-full max-w-[720px] flex-col overflow-hidden rounded-2xl border border-[#F0F0F1] bg-white shadow-[0_24px_72px_rgba(13,13,13,0.28)]">
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
          <span className="flex items-center gap-2 text-[22px] font-extrabold tracking-[-0.01em]">
            {mode !== "pick" && (
              <button type="button" onClick={() => setMode("pick")} aria-label="Back" title="Back" className="flex size-9 items-center justify-center rounded-md hover:bg-[#F0F0F1]">
                <MaterialIcon name="arrow_back" size={20} />
              </button>
            )}
            {mode === "pick" ? "Choose A Reel" : mode === "manual" ? "Choose It Myself" : "Let AI Choose"}
          </span>
          <button type="button" onClick={onClose} aria-label="Close" className="flex size-9 items-center justify-center rounded-md hover:bg-[#F0F0F1]">
            <MaterialIcon name="close" size={22} />
          </button>
        </div>
        {mode === "manual" && (
          <div className="flex flex-wrap items-center gap-2 border-b border-[#F0F0F1] px-5 pb-3">
            <div className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-md border border-[#E4E4E2] px-2.5 focus-within:border-[#0D0D0D]">
              <MaterialIcon name="search" size={17} className="text-[#4a4a48]" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search reels or creators…" autoComplete="off" className="min-w-0 flex-1 border-0 bg-transparent text-[13px] font-medium outline-none" />
            </div>
            <SortField compact value={sort} onChange={setSort} asc={asc} onToggleAsc={() => setAsc((v) => !v)} />
            <div className="w-[130px]">
              <FilterSelect compact label="Built for" icon="target" value={goal} onChange={setGoal} options={GOAL_OPTIONS} />
            </div>
            <ExcludeCreators compact variant="include" heightClass="h-9" className="w-[150px]" creators={creators} value={creator} onChange={setCreator} />
            <ExcludeCreators compact heightClass="h-9" className="w-[150px]" creators={creators} value={excluded} onChange={setExcluded} />
            <OutlierFilter metric={outMetric} min={outMin} onChange={(m, n) => { setOutMetric(m); setOutMin(n); }} />
            <TypeFilter types={types} onTypesChange={onTypesChange} value={typeFilter} onChange={setTypeFilter} className="w-[170px]" />
            <button
              type="button"
              disabled={!(q || goal !== "all" || creator.length > 0 || sort !== "views" || asc || excluded.length > 0 || outMin > 0 || typeFilter.length > 0)}
              onClick={() => {
                setQ("");
                setGoal("all");
                setCreator([]);
                setSort("views");
                setAsc(false);
                setExcluded([]);
                setOutMin(0);
                setTypeFilter([]);
              }}
              title="Clear filters"
              aria-label="Clear filters"
              className="ml-auto flex h-8 items-center gap-1 rounded-md border border-[#E4E4E2] px-2 text-[12px] font-bold text-[#D10A6E] hover:border-[#D10A6E] disabled:text-[#9a9a98] disabled:hover:border-[#E4E4E2]"
            >
              <MaterialIcon name="filter_alt_off" size={15} /> Clear
            </button>
          </div>
        )}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {mode === "pick" && (
            <div className="grid gap-2 p-3 md:grid-cols-2 md:gap-3 md:p-5">
              <button
                type="button"
                onClick={() => setMode("manual")}
                className="flex items-center gap-3 rounded-xl border border-[#E4E4E2] bg-white p-3 text-left transition-all hover:border-[#0D0D0D] md:flex-col md:items-start md:gap-2 md:p-5 md:hover:-translate-y-0.5 md:hover:shadow-[0_10px_28px_rgba(13,13,13,0.12)]"
              >
                <span className="flex size-9 flex-none items-center justify-center rounded-full bg-[#F0F0F1] md:size-11">
                  <MaterialIcon name="tune" size={20} />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[15px] font-extrabold md:text-[17px]">Choose It Myself</span>
                  <span className="text-[12px] leading-snug font-medium text-[#4a4a48] md:text-[13px]">Browse your analyzed reels and narrow them down with filters.</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setMode("ai")}
                className="flex items-center gap-3 rounded-xl border border-[#FFC2E0] bg-[#FFF6FA] p-3 text-left transition-all hover:border-[#FF1F8F] md:flex-col md:items-start md:gap-2 md:p-5 md:hover:-translate-y-0.5 md:hover:shadow-[0_10px_28px_rgba(255,31,143,0.18)]"
              >
                <span className="flex size-9 flex-none items-center justify-center rounded-full bg-[#FFE3F0] text-[#FF1F8F] md:size-11">
                  <MaterialIcon name="auto_awesome" size={20} />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[15px] font-extrabold md:text-[17px]">Let AI Choose</span>
                  <span className="text-[12px] leading-snug font-medium text-[#4a4a48] md:text-[13px]">Describe your idea and the AI reads your transcripts and picks the three closest.</span>
                </span>
              </button>
            </div>
          )}
          {mode === "ai" && (
            <div className="flex flex-col gap-2.5 border-b border-[#F0F0F1] bg-[#FFF6FA] px-5 py-4">
              <span className="flex items-center gap-1.5 text-[14px] font-extrabold">
                <MaterialIcon name="auto_awesome" size={18} className="text-[#FF1F8F]" /> Suggest For Me
              </span>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-extrabold tracking-wide text-[#6b6b69] uppercase">Your Idea</span>
                <AutoTextarea
                  value={brief}
                  onChange={setBrief}
                  minRows={3}
                  placeholder="What your post is about"
                  className="w-full resize-none rounded-md border border-[#E4E4E2] bg-white px-3 py-2 text-[13px] leading-[1.45] font-medium outline-none focus:border-[#0D0D0D]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-extrabold tracking-wide text-[#6b6b69] uppercase">What Are You Looking For?</span>
                <AutoTextarea
                  value={looking}
                  onChange={setLooking}
                  minRows={3}
                  placeholder="e.g. funny, a personal story"
                  className="w-full resize-none rounded-md border border-[#E4E4E2] bg-white px-3 py-2 text-[13px] leading-[1.45] font-medium outline-none focus:border-[#0D0D0D]"
                />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex h-9 overflow-hidden rounded-md border border-[#E4E4E2] bg-white">
                  {([["all", "Any"], ["reel", "Reels"], ["carousel", "Carousels"]] as const).map(([v, label]) => (
                    <button key={v} type="button" onClick={() => setSugFormat(v)} className="px-3 text-[12.5px] font-bold hover:text-[#FF1F8F]" style={{ background: sugFormat === v ? "#F0F0F1" : undefined }}>
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={findFive}
                  disabled={sugBusy || !brief.trim()}
                  className="ml-auto flex h-9 items-center gap-1.5 rounded-md bg-[#FF1F8F] px-4 text-[13px] font-extrabold text-[#0D0D0D] hover:bg-[#0D0D0D] hover:text-[#FF1F8F] disabled:bg-[#E4E4E2] disabled:text-[#9a9a98]"
                >
                  {sugBusy ? <EqualizerIcon size={15} /> : <MaterialIcon name="auto_awesome" size={17} />}
                  {sugBusy ? "Finding…" : "Find 3"}
                </button>
              </div>
              {sugStatus && <span className="text-[12.5px] font-semibold text-[#4a4a48]">{sugStatus}</span>}
              {sugError && <span className="text-[12.5px] font-semibold text-[#D10A6E]">{sugError}</span>}
              {sugResults && sugResults.length === 0 && <span className="text-[12.5px] font-semibold text-[#4a4a48]">Nothing came back. Try describing the idea a little differently.</span>}
              {sugResults && sugResults.length > 0 && sugSeen.length > sugResults.length && !sugBusy && (
                <span className="text-[12.5px] font-medium text-[#6b6b69]">New picks. Each rerun drifts a little further from your description.</span>
              )}
              {sugResults && sugResults.length > 0 && (
                <div className="flex flex-col gap-2">
                  {sugResults.map((r, i) => (
                    <div key={r.id} className="flex flex-col gap-1.5 rounded-lg border border-[#F0F0F1] bg-white p-2">
                      {/* tap the reel to open its full page */}
                      <Link href={`/analyze-reel/reel/${r.id}`} prefetch={false} onClick={() => { try { sessionStorage.setItem("vh-attach-reopen-" + ideaId, "1"); sessionStorage.setItem("vh-attach-from", JSON.stringify({ ideaId, t: Date.now() })); } catch {} }} title="Open this reel's page" className="flex min-w-0 items-start gap-2 hover:opacity-80">
                        <span className="mt-0.5 flex size-5 flex-none items-center justify-center rounded-full bg-[#FFE3F0] text-[11px] font-extrabold text-[#D10A6E]">{i + 1}</span>
                        <span className="relative h-[52px] w-10 flex-none overflow-hidden rounded bg-[#2b2b29]">
                          {r.thumbnailUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={r.thumbnailUrl} alt="" className="absolute inset-0 size-full object-cover" />
                          )}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="line-clamp-2 text-[12.5px] leading-[1.3] font-bold">{r.text || "(no caption)"}</span>
                          <span className="text-[11px] font-bold text-[#6b6b69]">{r.owner ? atName(r.owner) : ""}{r.postType === "reel" ? "" : " · Carousel"}</span>
                        </span>
                      </Link>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-bold text-[#4a4a48] [font-variant-numeric:tabular-nums]">
                        <span className="flex items-center gap-1" title="Views"><MaterialIcon name="visibility" size={13} />{r.postType === "reel" ? fmtN(r.views) : "—"}</span>
                        <span className="flex items-center gap-1" title="Comments"><MaterialIcon name="comment" size={13} />{fmtN(r.comments)}</span>
                        <span className="flex items-center gap-1" title="Shares"><MaterialIcon name="send" size={13} />{r.shares == null ? "—" : fmtN(r.shares)}</span>
                        {r.typeIds.length > 0 && <TypeChips types={types} ids={r.typeIds} max={2} />}
                      </div>
                      <span className="text-[11.5px] leading-[1.35] font-medium text-[#D10A6E]">{r.reason}</span>
                      <button
                        type="button"
                        onClick={() => onPick(r.id)}
                        disabled={r.id === currentId}
                        className="flex h-8 w-full flex-none items-center justify-center rounded-md bg-[#FF1F8F] px-3.5 text-[12.5px] font-extrabold text-[#0D0D0D] hover:bg-[#0D0D0D] hover:text-[#FF1F8F] disabled:bg-[#E4E4E2] disabled:text-[#9a9a98]"
                      >
                        {r.id === currentId ? "Attached" : "Attach"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {mode === "manual" && (
            <>
              {reels === null && <span className="px-5 py-8 text-center text-sm font-medium text-[#4a4a48]">Loading your reels…</span>}
              {reels && list.length === 0 && <span className="px-5 py-8 text-center text-sm font-medium text-[#4a4a48]">No reels match these filters.</span>}
              {list.length > 100 && <span className="px-5 pt-3 pb-1 text-[12.5px] font-semibold text-[#6b6b69]">Showing the first 100 of {list.length}. Search or filter to find a specific one.</span>}
              {list.slice(0, 100).map((r) => (
                <div key={r.id} className="flex flex-col border-b border-[#F0F0F1] last:border-b-0">
                <div onClick={() => toggleOpen(r.id)} className="flex cursor-pointer items-center gap-3 px-5 py-3 hover:bg-[#FBFBFA]">
                  <span className="relative h-14 w-11 flex-none overflow-hidden rounded bg-[#2b2b29]">
                    {r.thumbnailUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.thumbnailUrl} alt="" className="absolute inset-0 size-full object-cover" />
                    )}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="line-clamp-2 text-[13.5px] leading-[1.3] font-bold">{r.text || "(no caption)"}</span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] font-bold text-[#4a4a48] [font-variant-numeric:tabular-nums]">
                      <span className="text-[#6b6b69]">{r.owner ? atName(r.owner) : ""}</span>
                      {r.postedAt && (
                        <span className="flex items-center gap-1" title="Date posted">
                          <MaterialIcon name="event" size={12} /> {shortDate(r.postedAt)}
                        </span>
                      )}
                      <OutlierChip outlier={r.outlier} metric={outMetric} />
                      <TypeChips types={types} ids={r.typeIds} max={2} />
                      <span className="flex items-center gap-1" title="Views"><MaterialIcon name="visibility" size={12} /> {fmtN(r.views)}</span>
                      <span className="flex items-center gap-1" title="Comments"><MaterialIcon name="comment" size={12} /> {fmtN(r.comments)}</span>
                      <span className="flex items-center gap-1" title="Shares"><MaterialIcon name="send" size={12} /> {r.shares == null ? "—" : fmtN(r.shares)}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPick(r.id);
                    }}
                    disabled={r.id === currentId}
                    className="flex h-9 flex-none items-center gap-1.5 rounded-md bg-[#FF1F8F] px-3.5 text-[12.5px] font-extrabold text-[#0D0D0D] hover:bg-[#0D0D0D] hover:text-[#FF1F8F] disabled:bg-[#E4E4E2] disabled:text-[#9a9a98]"
                  >
                    {r.id === currentId ? "Attached" : "Attach"}
                  </button>
                  <MaterialIcon name={openId === r.id ? "expand_less" : "expand_more"} size={20} className="flex-none text-[#9a9a98]" />
                </div>
                {openId === r.id && (
                  <div className="mx-5 mb-3 flex flex-col gap-2 rounded-lg bg-[#F6F6F5] p-3.5">
                    {transcripts[r.id] === "loading" || !transcripts[r.id] ? (
                      <span className="text-[13px] font-medium text-[#4a4a48]">Loading transcript…</span>
                    ) : (
                      <>
                        <span className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wide text-[#4a4a48] uppercase">
                          <MaterialIcon name="graphic_eq" size={14} className="text-[#FF1F8F]" /> Transcript
                        </span>
                        <p className="max-h-[220px] overflow-y-auto text-[13.5px] leading-[1.6] whitespace-pre-wrap text-[#2a2a28] [scrollbar-width:thin]">
                          {(transcripts[r.id] as { transcript: string | null }).transcript?.trim() || "Not analyzed yet."}
                        </p>
                      </>
                    )}
                  </div>
                )}
                </div>
              ))}
            </>
          )}
        </div>
        {currentId && (
          <div className="border-t border-[#F0F0F1] px-5 py-3">
            <button type="button" onClick={() => onPick(null)} className="text-[13px] font-bold text-[#D10A6E] hover:underline">
              Remove the attached reel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const shortDate = (v: string | null) => (v ? new Date(v).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
function OutlierChip({ outlier, metric }: { outlier: Outliers; metric: OutlierGoal }) {
  const v = outlier[metric];
  if (v == null) return null;
  return (
    <span
      className="flex items-center gap-1 rounded-md px-1.5 py-0.5"
      style={{ background: v >= 3 ? "#C6FF3D" : v >= 1.5 ? "#EAF8D8" : "#F0F0F1" }}
      title={`Views outlier score: ${v.toFixed(1)}x that creator's average post`}
    >
      <MaterialIcon name="rocket_launch" size={13} /> {v >= 10 ? v.toFixed(0) : v.toFixed(1)}x
    </span>
  );
}
const matchesTypes = (picked: string[], ids: string[]) => picked.length === 0 || (picked.includes(UNTAGGED) && ids.length === 0) || picked.some((t) => t !== UNTAGGED && ids.includes(t));

export function ScriptPageClient({ idea, reel, vault, types: initialTypes }: { idea: Idea; reel: ScriptReel | null; vault: VaultHook[]; types: ContentType[] }) {
  const [typeList, setTypeList] = useState(initialTypes);
  const [ideaTypeIds, setIdeaTypeIds] = useState(idea.typeIds);
  const [tab, setTab] = useState<Tab>("script");
  const [text, setText] = useState(idea.text);
  const [isPhone, setIsPhone] = useState(false);
  useEffect(() => setIsPhone(window.matchMedia("(max-width: 767px)").matches), []);
  const [titleLocked, setTitleLocked] = useState(Boolean(idea.titleLocked));
  // The hook sits in its own small block above the script so it's clear which part was brought over.
  const [hook, setHook] = useState(idea.hook);
  // The idea IS the script: if nothing's been written yet, the box starts with the idea text.
  const [script, setScript] = useState([idea.body, idea.cta].filter((t) => t.trim()).join("\n\n") || idea.text);
  const [scriptId, setScriptId] = useState(idea.scriptId);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hookSort, setHookSort] = useState<string>("views");
  const [goalFilter, setGoalFilter] = useState("all");
  const [hookQuery, setHookQuery] = useState("");
  const [hookCreator, setHookCreator] = useState<string[]>([]);
  const [hookAsc, setHookAsc] = useState(false);
  const [hookTypes, setHookTypes] = useState<string[]>(idea.typeIds);
  const [hookOutMetric, setHookOutMetric] = useState<OutlierGoal>("views");
  const [hookOutMin, setHookOutMin] = useState(0);
  const [hookExcluded, setHookExcluded] = useRememberedState<string[]>("vh-hook-excluded", []);
  const [attachOpen, setAttachOpen] = useState(false);
  const [attachments, setAttachments] = useState<IdeaAttachment[]>(idea.attachments);
  const [tOpen, setTOpen] = useState(false);
  // coming back from a reel you opened out of the picker: reopen the picker right where it was
  useEffect(() => {
    try {
      const k = "vh-attach-reopen-" + idea.id;
      sessionStorage.removeItem("vh-attach-from");
      if (sessionStorage.getItem(k) === "1") {
        sessionStorage.removeItem(k);
        setAttachOpen(true);
      }
    } catch {}
  }, [idea.id]);
  const [scheduledDate, setScheduledDate] = useState(idea.scheduledDate ?? "");
  const [posted, setPosted] = useState(idea.posted);
  const [draft, setDraft] = useState(idea.draft);
  const [format, setFormat] = useState(idea.format);
  const [goal, setGoal] = useState<string>(idea.goal ?? "");
  const [editedAt, setEditedAt] = useState(idea.updatedAt);
  const [editingTitle, setEditingTitle] = useState(false);
  const [notesW, setNotesW] = useState(280);
  useEffect(() => {
    try {
      const v = Number(localStorage.getItem("vh-notes-width"));
      if (v >= 200 && v <= 560) setNotesW(v);
    } catch {}
  }, []);
  function setNotesWidth(w: number) {
    setNotesW(w);
    try {
      localStorage.setItem("vh-notes-width", String(w));
    } catch {}
  }
  const router = useRouter();
  const [, startTransition] = useTransition();
  function attach(reelId: string | null) {
    setAttachOpen(false);
    startTransition(async () => {
      await setIdeaInspiration(idea.id, reelId);
      router.refresh();
    });
  }
  const latest = useRef(script);
  latest.current = script;
  const latestHook = useRef(hook);
  latestHook.current = hook;

  // Saves as you type: a short pause after the last key press writes the text straight away (a script that already exists).
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scriptIdRef = useRef(scriptId);
  scriptIdRef.current = scriptId;
  function saveWhileTyping() {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      typingTimer.current = null;
      const id = scriptIdRef.current;
      if (!id) return;
      autosaveScript(id, { hook: latestHook.current, body: latest.current })
        .then(() => {
          touched();
          setSaved(true);
          setTimeout(() => setSaved(false), 1500);
        })
        .catch(() => {});
    }, 500);
  }
  useEffect(() => () => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
  }, []);

  function saveScript(value: string, hookValue: string = latestHook.current) {
    if (typingTimer.current) {
      clearTimeout(typingTimer.current);
      typingTimer.current = null;
    }
    startTransition(async () => {
      const id = await saveScriptSections(idea.id, scriptId, { hook: hookValue, body: value, cta: "" });
      if (id && id !== scriptId) setScriptId(id);
      // the title follows the opening of the script (unless you renamed it by hand)
      if (!titleLocked) {
        const t = titleFromScript(value);
        if (t) setText(t);
      }
      touched();
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    });
  }
  const stage = stageOf({ ...idea, scheduledDate: scheduledDate || null, posted, draft, hook, body: !idea.body.trim() && !idea.cta.trim() && script === idea.text ? "" : script, cta: "" });
  const touched = () => setEditedAt(new Date().toISOString());
  // Nothing gets scheduled until its format is picked: ask first, then run the scheduling.
  const [gate, setGate] = useState<null | (() => void)>(null);
  function applyFormat(f: IdeaFormat) {
    setFormat(f);
    return setIdeaFormat(idea.id, f);
  }
  function changeStatus(v: string, picked?: IdeaFormat) {
    if (v === "sched" && !scheduledDate && !picked) {
      setGate(() => (f?: IdeaFormat) => changeStatus("sched", f));
      return;
    }
    if (v === "posted") {
      setPosted(true);
      setDraft(false);
      startTransition(async () => {
        await setIdeaPosted(idea.id, true);
        if (draft) await setIdeaDraft(idea.id, false);
        touched();
      });
    } else if (v === "sched") {
      const date = scheduledDate || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      setScheduledDate(date);
      setPosted(false);
      setDraft(false);
      startTransition(async () => {
        if (picked) await applyFormat(picked);
        await scheduleIdea(idea.id, date);
        if (posted) await setIdeaPosted(idea.id, false);
        if (draft) await setIdeaDraft(idea.id, false);
        touched();
      });
    } else {
      // Draft / Scripted: off the calendar and not posted
      const asDraft = v === "raw";
      setScheduledDate("");
      setPosted(false);
      setDraft(asDraft);
      startTransition(async () => {
        await scheduleIdea(idea.id, null);
        if (posted) await setIdeaPosted(idea.id, false);
        await setIdeaDraft(idea.id, asDraft);
        touched();
      });
    }
  }
  function togglePosted() {
    const next = !posted;
    setPosted(next);
    if (next) setDraft(false);
    startTransition(async () => {
      await setIdeaPosted(idea.id, next);
      if (next && draft) await setIdeaDraft(idea.id, false);
      touched();
    });
  }
  function changeDate(v: string, picked?: IdeaFormat) {
    if (v && !scheduledDate && !picked) {
      setGate(() => (f?: IdeaFormat) => changeDate(v, f));
      return;
    }
    setScheduledDate(v);
    if (!v) {
      // the date picker's Reset / Clear: take it off the calendar
      startTransition(async () => {
        await scheduleIdea(idea.id, null);
        touched();
      });
      return;
    }
    setPosted(false);
    startTransition(async () => {
      if (picked) await applyFormat(picked);
      await scheduleIdea(idea.id, v);
      touched();
    });
  }
  function changeFormat(v: string) {
    setFormat(v as IdeaFormat);
    startTransition(async () => {
      await setIdeaFormat(idea.id, v as IdeaFormat);
      touched();
    });
  }
  function changeGoal(v: string) {
    setGoal(v);
    startTransition(async () => {
      await setIdeaGoal(idea.id, (v || null) as IdeaGoal | null);
      touched();
    });
  }
  const niceDate = (v: string) => new Date(v).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  function saveText() {
    if (text === idea.text) return;
    setTitleLocked(true);
    startTransition(async () => {
      await renameIdeaTitle(idea.id, text);
    });
  }
  // The hook and idea blocks are reference points, so only the script itself is counted and copied.
  const words = script.trim() ? script.trim().split(/\s+/).length : 0;
  const sec = narrationSeconds(words);
  const narration = words === 0 ? "0 words" : `${words} words  •  ~${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} to narrate`;
  // What the Download button saves: this script with its hook, body, notes and details.
  function exportThisScript(): ExportData {
    const title = (text || "Untitled idea").split("\n")[0];
    const day = (v: string | null | undefined) => (v ? new Date(v.length <= 10 ? `${v}T12:00:00` : v).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
    let notes = "";
    try {
      const arr = JSON.parse(idea.notes || "[]") as { text?: string; done?: boolean }[];
      notes = Array.isArray(arr) ? arr.map((n) => (n.done ? "[done] " : "") + (n.text ?? "")).filter((t) => t.trim()).join("\n") : "";
    } catch {
      notes = idea.notes ?? "";
    }
    const meta = [stage, goal && `goal: ${goal}`, format, `created ${day(idea.createdAt)}`, scheduledDate && `scheduled ${day(scheduledDate)}`, reel?.owner && `reference ${atName(reel.owner)}`, reel?.url && reel.url]
      .filter(Boolean)
      .join("  ·  ");
    const body = [hook.trim() && `HOOK\n${hook.trim()}`, script.trim() && `SCRIPT\n${script.trim()}`, notes && `NOTES\n${notes}`].filter(Boolean).join("\n\n");
    return {
      title,
      filename: title,
      columns: ["Title", "Status", "Goal", "Format", "Created", "Scheduled", "Hook", "Script", "Notes", "Reference reel", "Reference link"],
      widths: [40, 12, 12, 10, 14, 14, 50, 90, 50, 20, 40],
      rows: [[title, stage, goal, format, day(idea.createdAt), day(scheduledDate), hook.trim(), script.trim(), notes, reel?.owner ? atName(reel.owner) : "", reel?.url ?? ""]],
      docs: [{ heading: title, meta, body }],
    };
  }
  const spoken = (cur: string, t: string) => (cur.trim() ? cur.replace(/\s+$/, "") + " " + t : t);

  const hookCreators = useMemo(() => Array.from(new Set(vault.map((h) => h.owner).filter((o): o is string => !!o))).sort(), [vault]);
  const hooks = useMemo(() => {
    const q = hookQuery.trim().toLowerCase();
    // The hook from the reel you picked is always the first one you can use, whatever the filters say.
    const pinned: VaultHook | null = reel?.hook?.trim()
      ? { id: "picked-" + reel.id, hook: reel.hook.trim(), owner: reel.owner, postedAt: reel.postedAt, views: reel.views, comments: reel.comments, shares: reel.shares, reposts: reel.reposts, saves: reel.saves, goals: [], outlier: reel.outlier, typeIds: reel.typeIds, pinned: true }
      : null;
    const rest = vault
      .filter(
        (h) =>
          h.id !== reel?.id &&
          !(pinned && h.hook.trim() === pinned.hook) &&
          !(h.owner && hookExcluded.includes(h.owner)) &&
          matchesTypes(hookTypes, h.typeIds) &&
          (hookOutMin === 0 || (h.outlier[hookOutMetric] ?? -1) >= hookOutMin) &&
          (goalFilter === "all" || h.goals.includes(goalFilter)) &&
          (hookCreator.length === 0 || (h.owner != null && hookCreator.includes(h.owner))) &&
          (!q || matchesSearch(`${h.hook} ${h.owner ?? ""}`, q)),
      )
      .sort(byMetric(hookSort, hookAsc, hookOutMetric))
      .slice(0, 40);
    return pinned ? [pinned, ...rest] : rest;
  }, [vault, reel, hookSort, hookAsc, goalFilter, hookQuery, hookCreator, hookExcluded, hookOutMetric, hookOutMin, hookTypes]);
  const hookFiltersOn = hookQuery !== "" || goalFilter !== "all" || hookCreator.length > 0 || hookSort !== "views" || hookAsc || hookExcluded.length > 0 || hookOutMin > 0 || hookTypes.length > 0;

  const card = "rounded-lg border border-[#F0F0F1] bg-white shadow-[0_4px_16px_rgba(13,13,13,0.09)]";

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {gate && (
        <FormatGate
          onCancel={() => setGate(null)}
          onDone={(f) => {
            const go = gate as (f?: IdeaFormat) => void;
            setGate(null);
            go(f);
          }}
        />
      )}
      <BackLink fallbackHref="/scripts" label="Back to Ideas Library" />
      {editingTitle ? (
        <AutoTextarea
          ownSize
          autoFocus
          value={text}
          onChange={setText}
          onBlur={() => {
            saveText();
            setEditingTitle(false);
          }}
          minRows={1}
          className="w-full border-0 bg-transparent text-[24px] leading-[1.15] font-black tracking-[-0.03em] outline-none md:text-[28px]"
        />
      ) : (
        <h1
          onClick={() => setEditingTitle(true)}
          className="group line-clamp-2 cursor-text text-[24px] leading-[1.15] font-black tracking-[-0.03em] md:text-[28px]"
          title="Click to rename"
        >
          {text || "Untitled idea"}
          <MaterialIcon name="edit" size={18} className="ml-2 align-middle text-[#BDBDBB] group-hover:text-[#FF1F8F]" />
        </h1>
      )}

      <div className="flex flex-col gap-2.5 rounded-lg border border-[#F0F0F1] bg-white p-3.5 shadow-[0_4px_16px_rgba(13,13,13,0.06)] max-md:gap-3 max-md:p-3.5">
        <div className="grid grid-cols-2 gap-2.5 max-md:gap-3 max-md:[&_button]:pl-10! max-md:[&_button]:text-[15px]! max-md:[&_button]:leading-tight! md:grid-cols-5">
          <FilterSelect
            label="Status"
            icon="pending_actions"
            value={stage}
            onChange={changeStatus}
            options={[
              { value: "raw", label: "Draft" },
              { value: "scripted", label: "Scripted" },
              { value: "sched", label: "Scheduled" },
              { value: "posted", label: "Posted" },
            ]}
          />
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-[11px] font-extrabold tracking-wide text-[#6b6b69] uppercase max-md:hidden">Scheduled date</span>
            <span className="relative block min-w-0">
              <MaterialIcon name="event" size={17} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#4a4a48] max-md:left-3.5 max-md:text-[22px]!" />
              <input
                type="date"
                data-own-size
                value={scheduledDate}
                onChange={(e) => changeDate(e.target.value)}
                className="block h-10 w-full min-w-0 max-w-full appearance-none max-md:flex max-md:h-12 max-md:items-center max-md:pl-11 max-md:text-[15px] rounded-md border border-[#E4E4E2] bg-white pr-2 pl-9 text-left text-[13px] font-semibold outline-none hover:border-[#BDBDBB] focus:border-[#0D0D0D]"
              />
            </span>
          </label>
          <FilterSelect
            label="Format"
            icon={formatIcon(format)}
            value={format}
            onChange={changeFormat}
            options={IDEA_FORMATS.map((f) => ({ value: f.key, label: f.label }))}
          />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[11px] font-extrabold tracking-wide text-[#6b6b69] uppercase max-md:hidden">Goal</span>
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1">
                <Dropdown
                  icon="target"
                  value={goal}
                  onChange={changeGoal}
                  options={[{ value: "", label: "No goal yet" }, ...IDEA_GOALS.map((g) => ({ value: g.key, label: g.label }))]}
                />
              </div>
              <GoalInfo className="size-8" />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1 max-md:col-span-2">
            <span className="text-[11px] font-extrabold tracking-wide text-[#6b6b69] uppercase max-md:hidden">Content Type</span>
            <TypePicker
              types={typeList}
              value={ideaTypeIds}
              onChange={(v) => {
                setIdeaTypeIds(v);
                setHookTypes(v);
                setIdeaTypes(idea.id, v).then(touched).catch(() => {});
              }}
              onTypesChange={setTypeList}
              title="What kind of content is this idea?"
              className="relative flex h-10 w-full items-center gap-1 overflow-hidden rounded-md border border-[#E4E4E2] bg-white pr-8 pl-9 text-left text-[13px] font-semibold hover:border-[#BDBDBB] max-md:h-12 max-md:pl-11 max-md:text-[16px]"
            >
              <MaterialIcon name="category" size={17} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#4a4a48] max-md:left-3.5 max-md:text-[22px]!" />
              {ideaTypeIds.length > 0 ? <TypeChips types={typeList} ids={ideaTypeIds} max={2} /> : <span className="text-[#9a9a98]">What Type Of Content Is It?</span>}
              <MaterialIcon name="expand_more" size={18} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[#4a4a48] max-md:text-[22px]!" />
            </TypePicker>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] font-semibold text-[#4a4a48] max-md:flex-col max-md:items-stretch max-md:gap-2.5 max-md:text-[14px]">
          <span className="flex items-center gap-1.5">
            <MaterialIcon name="add_circle" size={15} className="max-md:text-[19px]!" /> Created {niceDate(idea.createdAt)}
          </span>
          <span className="flex items-center gap-1.5">
            <MaterialIcon name="edit_calendar" size={15} className="max-md:text-[19px]!" /> Last edited {niceDate(editedAt)}
          </span>
          <button type="button" onClick={togglePosted} aria-pressed={posted} className="flex items-center gap-2 rounded-md border border-[#E4E4E2] bg-white px-3 py-1.5 text-[13.5px] font-bold text-[#0D0D0D] hover:border-[#0D0D0D] max-md:h-12 max-md:w-full max-md:justify-center max-md:text-[15px]">
            <span className="flex size-[18px] items-center justify-center rounded-[4px] border-[1.5px]" style={{ background: posted ? "#0D0D0D" : "#FFFFFF", borderColor: posted ? "#0D0D0D" : "#BDBDBB" }}>
              {posted && <MaterialIcon name="check" size={13} weight={500} className="text-white" />}
            </span>
            Posted
          </button>
          <span className="flex items-center gap-1.5 max-md:hidden" style={{ color: reel ? "#D10A6E" : undefined }}>
            <MaterialIcon name="smart_display" size={15} /> {reel ? `Reel picked${reel.owner ? " (@" + reel.owner + ")" : ""}` : "No reel picked yet"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-[320px_minmax(0,1fr)] md:items-start md:gap-6">
        {/* Left: the reel you're studying + its transcript, always in view while you write */}
        <aside className="flex flex-col gap-4 md:gap-3 md:sticky md:top-4 md:max-h-[calc(100vh-2rem)] md:overflow-y-auto md:pr-1 [scrollbar-width:thin]">
          {reel ? (
            <>
              <div className={`${card} flex shrink-0 flex-col overflow-hidden max-md:flex-row`}>
                <a
                  href={reel.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={platformOfUrl(reel.url) === "instagram" ? "Open on Instagram" : "Open on YouTube"}
                  className="relative block aspect-[3/4] w-full flex-none bg-[#2b2b29] max-md:w-[132px]"
                >
                  {reel.thumbnailUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={reel.thumbnailUrl} alt="" className="absolute inset-0 size-full object-cover" />
                  )}
                  {reel.durationSeconds != null && (
                    <span className="absolute right-2 bottom-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[11.5px] font-bold text-white [font-variant-numeric:tabular-nums]" title="Reel length">
                      {Math.floor(reel.durationSeconds / 60)}:{String(Math.round(reel.durationSeconds % 60)).padStart(2, "0")}
                    </span>
                  )}
                  <span className="absolute inset-0 flex items-center justify-center">
                    <MaterialIcon name="play_arrow" size={42} weight={500} className="text-white opacity-85" />
                  </span>
                </a>
                <div className="flex min-w-0 flex-1 flex-col gap-2 p-3 max-md:gap-2.5">
                  <span className="truncate text-[13px] font-extrabold max-md:text-[16px]">{reel.owner ? atName(reel.owner) : "—"}</span>
                  <div className="grid grid-cols-2 gap-1.5 text-[12px] font-bold max-md:text-[14px] [font-variant-numeric:tabular-nums]">
                    {(
                      [
                        ["visibility", "Views", fmtN(reel.views)],
                        ["favorite", "Likes", fmtN(reel.likes)],
                        ["comment", "Comments", fmtN(reel.comments)],
                        ["send", "Shares", reel.shares == null ? "—" : fmtN(reel.shares)],
                      ] as const
                    ).map(([icon, label, value]) => (
                      <span key={label} title={label} className="flex items-center gap-1 rounded-md bg-[#F6F6F5] px-1.5 py-1 max-md:py-2">
                        <MaterialIcon name={icon} size={13} className="text-[#4a4a48] max-md:text-[17px]!" />
                        {value}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11.5px] font-bold max-md:text-[13.5px]">
                    <span className="flex items-center gap-1 rounded-[10px] bg-[#EAF8D8] px-2 py-0.5 whitespace-nowrap text-[#3a8a00] max-md:py-1" title="Engagement rate (comments ÷ views)">
                      <MaterialIcon name="bolt" size={13} /> Engagement rate {fmtRate(reel.views > 0 ? reel.comments / reel.views : null)}
                    </span>
                  </div>
                  <button type="button" onClick={() => setAttachOpen(true)} className="flex items-center gap-1 text-[12px] font-bold text-[#4a4a48] hover:text-[#FF1F8F] max-md:h-10 max-md:text-[15px]">
                    <MaterialIcon name="swap_horiz" size={15} className="max-md:text-[20px]!" /> Change Reel
                  </button>
                  <div className="mt-auto grid grid-cols-2 gap-1.5">
                    <a
                      href={reel.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-9 items-center justify-center gap-1.5 rounded-md border border-[#E4E4E2] text-[12px] font-bold hover:border-[#0D0D0D] max-md:h-12 max-md:text-[15px]"
                    >
                      <MaterialIcon name="open_in_new" size={14} className="max-md:text-[19px]!" /> Instagram
                    </a>
                    <Link
                      href={`/analyze-reel/reel/${reel.id}`}
                      className="flex h-9 items-center justify-center gap-1.5 rounded-md border border-[#E4E4E2] text-[12px] font-bold hover:border-[#0D0D0D] max-md:h-12 max-md:text-[15px]"
                    >
                      <MaterialIcon name="smart_display" size={14} className="max-md:text-[19px]!" /> Reel Detail
                    </Link>
                  </div>
                </div>
              </div>

              <div className={`${card} flex shrink-0 flex-col gap-3 p-4`}>
                <div className="flex items-center gap-2 text-[13px] font-extrabold max-md:text-[17px]">
                  <MaterialIcon name="graphic_eq" size={18} className="text-[#FF1F8F] max-md:text-[24px]!" /> Transcript
                  {reel.transcript?.trim() && (
                    <span className="ml-auto text-[11.5px] font-semibold text-[#6b6b69] max-md:text-[14px]">{reel.transcript.trim().split(/\s+/).length} words</span>
                  )}
                </div>
                <div className="relative">
                  <p
                    className={`overflow-y-auto text-[13.5px] leading-[1.65] whitespace-pre-wrap text-[#2a2a28] [scrollbar-width:thin] max-md:text-[16.5px] max-md:leading-[1.6] md:max-h-[360px] ${tOpen ? "max-md:max-h-[420px]" : "max-md:max-h-[79px] max-md:overflow-hidden"}`}
                  >
                    {reel.transcript?.trim() || "Not analyzed yet."}
                  </p>
                  {!tOpen && reel.transcript?.trim() && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white to-transparent md:hidden" />}
                </div>
                {reel.transcript?.trim() && (
                  <button
                    type="button"
                    onClick={() => setTOpen((v) => !v)}
                    aria-expanded={tOpen}
                    className="flex h-12 items-center justify-center gap-1.5 rounded-full bg-[#F6F6F5] text-[15px] font-bold text-[#0D0D0D] active:bg-[#F0F0F1] md:hidden"
                  >
                    {tOpen ? "Show Less" : "Show Full Transcript"}
                    <MaterialIcon name={tOpen ? "expand_less" : "expand_more"} size={18} className="max-md:text-[24px]!" />
                  </button>
                )}
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAttachOpen(true)}
              className="flex flex-col items-center gap-2.5 rounded-lg border border-dashed border-[#BDBDBB] bg-white px-4 py-10 text-center transition-colors hover:border-[#FF1F8F] hover:bg-[#FFF8FB] max-md:flex-row max-md:gap-2.5 max-md:px-3 max-md:py-2.5 max-md:text-left"
            >
              <span className="flex size-12 flex-none items-center justify-center rounded-full bg-[#FFE3F0] text-[#FF1F8F] max-md:size-11">
                <MaterialIcon name="add_link" size={24} className="max-md:text-[24px]!" />
              </span>
              <span className="flex flex-col max-md:min-w-0">
                <span className="text-[14.5px] font-extrabold max-md:text-[17px]">Attach Reel</span>
                <span className="text-xs font-medium text-[#4a4a48] max-md:text-[14px]">Pick a reel to study while you write.</span>
              </span>
            </button>
          )}
          <IdeaAttachments ideaId={idea.id} attachments={attachments} onChange={setAttachments} />
        </aside>

        {/* Right: tabs + writing area */}
        <section className="flex min-w-0 flex-col gap-4 md:gap-3.5">
          <div className="flex items-center gap-1.5 rounded-xl border border-[#F0F0F1] bg-white p-1.5 shadow-[0_4px_16px_rgba(13,13,13,0.06)] max-md:p-1">
            {TABS.map((t) => {
              const on = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-[15px] font-bold whitespace-nowrap transition-colors hover:bg-[#F6F6F5] max-md:h-12 max-md:text-[16.5px] md:flex-none md:px-6"
                  style={{ background: on ? "#F0F0F1" : undefined }}
                >
                  <MaterialIcon name={t.icon} size={20} className={`max-md:text-[24px]! ${on ? "text-[#FF1F8F]" : "text-[#4a4a48]"}`} />
                  {t.label}
                </button>
              );
            })}
            <span className="ml-auto hidden items-center gap-1 pr-3 text-[12.5px] font-semibold text-[#3a8a00] md:flex">
              {saved && (
                <>
                  <MaterialIcon name="check" size={15} /> Saved
                </>
              )}
            </span>
          </div>

          {tab === "hook" && (
            <div className="flex flex-col gap-3">
              <div className={`${card} flex flex-wrap items-center gap-2 p-2.5`}>
                <div className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-md border border-[#E4E4E2] px-2.5 focus-within:border-[#0D0D0D]">
                  <MaterialIcon name="search" size={17} className="text-[#4a4a48]" />
                  <input
                    value={hookQuery}
                    onChange={(e) => setHookQuery(e.target.value)}
                    placeholder="Search hooks or creators…"
                    autoComplete="off"
                    className="min-w-0 flex-1 border-0 bg-transparent text-[13px] font-medium outline-none"
                  />
                </div>
                <SortField compact value={hookSort} onChange={setHookSort} asc={hookAsc} onToggleAsc={() => setHookAsc((v) => !v)} />
                <div className="w-[130px]">
                  <FilterSelect compact label="Built for" icon="target" value={goalFilter} onChange={setGoalFilter} options={GOAL_OPTIONS} />
                </div>
                <ExcludeCreators compact variant="include" heightClass="h-9" className="w-[150px]" creators={hookCreators} value={hookCreator} onChange={setHookCreator} />
                <ExcludeCreators compact heightClass="h-9" className="w-[150px]" creators={hookCreators} value={hookExcluded} onChange={setHookExcluded} />
                <OutlierFilter metric={hookOutMetric} min={hookOutMin} onChange={(m, n) => { setHookOutMetric(m); setHookOutMin(n); }} />
                <TypeFilter types={typeList} onTypesChange={setTypeList} value={hookTypes} onChange={setHookTypes} className="w-[170px]" />
                <div className="ml-auto flex items-center gap-2.5 text-[12px] font-semibold text-[#4a4a48]">
                  <span>
                    {hooks.length} {hooks.length === 1 ? "hook" : "hooks"}
                  </span>
                  <button
                    type="button"
                    disabled={!hookFiltersOn}
                    onClick={() => {
                      setHookQuery("");
                      setGoalFilter("all");
                      setHookCreator([]);
                      setHookSort("views");
                      setHookAsc(false);
                      setHookExcluded([]);
                      setHookOutMin(0);
                      setHookTypes([]);
                    }}
                    title="Clear filters"
                    aria-label="Clear filters"
                    className="flex h-8 items-center gap-1 rounded-md border border-[#E4E4E2] px-2 font-bold text-[#D10A6E] hover:border-[#D10A6E] disabled:text-[#9a9a98] disabled:hover:border-[#E4E4E2]"
                  >
                    <MaterialIcon name="filter_alt_off" size={15} /> Clear
                  </button>
                </div>
              </div>

              <div className={`${card} flex flex-col overflow-hidden`}>
                {hooks.length === 0 && <span className="px-5 py-8 text-center text-sm font-medium text-[#4a4a48]">No hooks match. Try another goal or search.</span>}
                {hooks.map((h, i) => (
                  <div key={h.id} className="flex items-center gap-3 border-b border-[#F0F0F1] px-4 py-3.5 last:border-b-0 md:px-5">
                    {h.pinned ? (
                      <span className="flex size-6 flex-none items-center justify-center rounded-full bg-[#FF1F8F] text-[#0D0D0D]" title="The hook from the reel you picked">
                        <MaterialIcon name="star" size={14} />
                      </span>
                    ) : (
                      <span className="flex size-6 flex-none items-center justify-center rounded-full bg-[#F0F0F1] text-[11px] font-extrabold">{hooks.slice(0, i + 1).filter((x) => !x.pinned).length}</span>
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      {h.pinned && <span className="w-fit rounded-xl bg-[#FFE3F0] px-2 py-0.5 text-[10.5px] font-extrabold tracking-wide text-[#D10A6E] uppercase">From your picked reel</span>}
                      <span className="text-[14.5px] leading-[1.4] font-semibold">{h.hook}</span>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-bold text-[#4a4a48] [font-variant-numeric:tabular-nums]">
                        <span className="text-[#6b6b69]">{h.owner ? atName(h.owner) : ""}</span>
                        {h.postedAt && (
                          <span className="flex items-center gap-1" title="Date posted">
                            <MaterialIcon name="event" size={13} /> {shortDate(h.postedAt)}
                          </span>
                        )}
                        <OutlierChip outlier={h.outlier} metric={hookOutMetric} />
                        <TypeChips types={typeList} ids={h.typeIds} max={2} />
                        {(
                          [
                            ["views", "visibility", fmtN(h.views)],
                            ["comments", "comment", fmtN(h.comments)],
                            ["shares", "send", h.shares == null ? "—" : fmtN(h.shares)],
                          ] as const
                        ).map(([k, icon, v]) => (
                          <span
                            key={k}
                            className="flex items-center gap-1 rounded-md px-1.5 py-0.5"
                            style={{ background: hookSort === k ? "#C6FF3D" : "transparent", color: "#0D0D0D" }}
                            title={k}
                          >
                            <MaterialIcon name={icon} size={13} /> {v}
                          </span>
                        ))}
                        {h.goals.map((g) => (
                          <span key={g} className="rounded-xl bg-[#FFE3F0] px-2 py-0.5 text-[10.5px] text-[#D10A6E] capitalize">
                            {g}
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setHook(h.hook);
                        saveScript(latest.current, h.hook);
                        setTab("script");
                      }}
                      title="Use this hook"
                      aria-label="Use this hook"
                      className="group relative flex size-9 flex-none items-center justify-center rounded-full bg-[#FF1F8F] text-[#0D0D0D] hover:bg-[#0D0D0D] hover:text-[#FF1F8F]"
                    >
                      <MaterialIcon name="add" size={20} weight={500} />
                      <span className="pointer-events-none absolute top-1/2 right-full mr-2 -translate-y-1/2 rounded-md bg-[#0D0D0D] px-2 py-1 text-[11.5px] font-bold whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100">Use this hook</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "script" && (
            <div className="grid grid-cols-1 gap-4 md:items-start md:gap-0 md:[grid-template-columns:minmax(0,1fr)_14px_var(--notes-w)]" style={{ "--notes-w": `${notesW}px` } as React.CSSProperties}>
            <div className="flex min-w-0 flex-col gap-4 md:gap-3">
              <div className={`${card} relative overflow-hidden`}>
                {hook.trim() && (
                  <div className="border-b border-[#F4D3E4] bg-[#FFF6FA] px-4 py-3 md:px-6">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="flex items-center gap-1 text-[10.5px] font-extrabold tracking-wide text-[#D10A6E] uppercase">
                        <MaterialIcon name="phishing" size={13} /> Hook
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = [hook, latest.current].filter((t) => t.trim()).join("\n\n");
                          setHook("");
                          setScript(next);
                          saveScript(next, "");
                        }}
                        title="Fold the hook back into the script"
                        className="ml-auto text-[11.5px] font-bold text-[#6b6b69] hover:text-[#D10A6E]"
                      >
                        Unmark
                      </button>
                    </div>
                    <AutoTextarea
                      ownSize
                      value={hook}
                      onChange={(v) => {
                        setHook(v);
                        latestHook.current = v;
                        saveWhileTyping();
                      }}
                      onBlur={() => saveScript(latest.current, hook)}
                      minRows={1}
                      className="w-full resize-none border-0 bg-transparent text-[15px] leading-[1.6] font-semibold outline-none max-md:text-[17px]"
                    />
                  </div>
                )}
                <div className="relative px-4 py-4 md:px-6">
                <AutoTextarea
                  ownSize
                  value={script}
                  onChange={(v) => {
                    setScript(v);
                    latest.current = v;
                    saveWhileTyping();
                  }}
                  onBlur={() => saveScript(script)}
                  minRows={isPhone ? 7 : 14}
                  placeholder="Write your idea here. It becomes your script."
                  className="w-full resize-none border-0 bg-transparent pb-10 text-[15px] leading-[1.7] outline-none placeholder:text-[#9a9a98] max-md:text-[18px] max-md:leading-[1.6]"
                />
                <DictateButton
                  className="absolute right-3 bottom-3"
                  onText={(t) => {
                    const next = spoken(latest.current, t);
                    setScript(next);
                    saveScript(next);
                  }}
                />
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] font-semibold text-[#4a4a48] max-md:text-[14.5px]">{narration}</span>
                <span className="ml-auto flex items-center gap-2">
                <DownloadMenu getData={exportThisScript} />
                <button
                  type="button"
                  onClick={async () => {
                    if (await copyText(script)) {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }
                  }}
                  className="flex h-9 items-center gap-1.5 rounded-md border border-[#E4E4E2] px-3.5 text-[12.5px] font-bold hover:border-[#0D0D0D] max-md:h-12 max-md:px-4 max-md:text-[15px]"
                >
                  <MaterialIcon name={copied ? "check" : "copy_all"} size={15} className="max-md:text-[20px]!" />
                  {copied ? "Copied" : "Copy Script"}
                </button>
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-dashed border-[#BDBDBB] bg-white px-4 py-3 text-[13.5px] font-medium text-[#9a9a98] max-md:hidden">
                <MaterialIcon name="auto_awesome" size={17} />
                What changes would you like to make? (AI edits are coming with the script builder)
              </div>
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              title="Drag to make the script or the notes wider. Double-click to reset."
              onDoubleClick={() => setNotesWidth(280)}
              onPointerDown={(e) => {
                e.preventDefault();
                const startX = e.clientX;
                const startW = notesW;
                const el = e.currentTarget;
                el.setPointerCapture(e.pointerId);
                const move = (ev: PointerEvent) => setNotesWidth(Math.max(200, Math.min(560, startW + (startX - ev.clientX))));
                const up = () => {
                  el.removeEventListener("pointermove", move);
                  el.removeEventListener("pointerup", up);
                };
                el.addEventListener("pointermove", move);
                el.addEventListener("pointerup", up);
              }}
              className="group relative hidden cursor-col-resize touch-none items-stretch justify-center self-stretch md:flex"
            >
              <span className="my-2 w-px bg-[#E4E4E2] transition-colors group-hover:bg-[#BDBDBB] group-active:bg-[#9a9a98]" />
            </div>
            <div className="max-md:order-first"><NotesLane ideaId={idea.id} initial={idea.notes} onSaved={touched} /></div>
            </div>
          )}
        </section>
      </div>
      {attachOpen && <AttachReelDialog onClose={() => setAttachOpen(false)} onPick={attach} currentId={reel?.id ?? null} types={typeList} onTypesChange={setTypeList} ideaTypeIds={ideaTypeIds} ideaText={text.replace(/…$/, "")} ideaId={idea.id} />}
    </div>
  );
}
