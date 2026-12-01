"use client";

import * as React from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { BellRing, Check, Flag, Mail, MessageSquare, Scale, Send } from "lucide-react";
import { cn } from "@/lib/utils";

/** One metric shown inside the inner orbital dome. */
export interface CreatorStat {
  value: string;
  label: string;
}

/** Which cluster of orbital nodes is emphasised for the active tab. */
export type HighlightGroup = "offer" | "negotiate" | "escalate" | "chase";

/** Orbital node values paired with a tab. Counts describe the sample roster. */
export interface CreatorCategoryActivity {
  statusBadge: string;
  invitationsLabel: string;
  agreedCount: number;
  stackCount: string;
  repliedCount: number;
  escalatedCount: number;
  highlightGroup: HighlightGroup;
}

export interface CreatorCategoryItem {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  stats: CreatorStat[];
  activity: CreatorCategoryActivity;
}

export interface CreatorCommunityArcProps {
  headline?: string;
  subheadline?: string;
  categories?: CreatorCategoryItem[];
  defaultCategory?: string;
  ctaLabel?: string;
  ctaHref?: string;
  showOrbitalNodes?: boolean;
  showReactions?: boolean;
  onCategoryChange?: (categoryId: string) => void;
  onCtaClick?: (activeCategoryId: string) => void;
  className?: string;
  /** Replaces the call-to-action link, e.g. an upload box placed right in the hero. */
  children?: React.ReactNode;
}

/* ----------------------------- illustrations ----------------------------- */

function CurlyCreatorAvatar() {
  return (
    <svg viewBox="0 0 80 80" className="h-full w-full" role="img" aria-label="Creator portrait with curly hair">
      <rect width="80" height="80" className="fill-amber-50 dark:fill-amber-950" />
      <path d="M18 80c0-15 10-23 22-23s22 8 22 23" className="fill-stone-700 dark:fill-stone-600" />
      <path d="M31 58l9 10 9-10" className="fill-amber-100 dark:fill-amber-200" />
      <circle cx="25" cy="30" r="10" className="fill-amber-950 dark:fill-amber-900" />
      <circle cx="55" cy="30" r="10" className="fill-amber-950 dark:fill-amber-900" />
      <circle cx="22" cy="42" r="9" className="fill-amber-950 dark:fill-amber-900" />
      <circle cx="58" cy="42" r="9" className="fill-amber-950 dark:fill-amber-900" />
      <circle cx="40" cy="22" r="14" className="fill-amber-950 dark:fill-amber-900" />
      <rect x="34" y="47" width="12" height="12" rx="5" className="fill-amber-200" />
      <circle cx="40" cy="36" r="15" className="fill-amber-200" />
      <path d="M25 32c3-9 10-12 15-12s12 3 15 12c-4-4-10-5-15-5s-11 1-15 5z" className="fill-amber-950 dark:fill-amber-900" />
      <circle cx="34.5" cy="36.5" r="2" className="fill-stone-900" />
      <circle cx="45.5" cy="36.5" r="2" className="fill-stone-900" />
      <circle cx="31" cy="40" r="2.2" className="fill-rose-300/70" />
      <circle cx="49" cy="40" r="2.2" className="fill-rose-300/70" />
      <path d="M36 43.5q4 3 8 0" fill="none" strokeWidth="2" strokeLinecap="round" className="stroke-stone-800" />
    </svg>
  );
}

function CenterCreatorAvatar() {
  return (
    <svg viewBox="0 0 80 80" className="h-full w-full" role="img" aria-label="Creator portrait with short hair">
      <rect width="80" height="80" className="fill-sky-100 dark:fill-sky-950" />
      <path d="M17 80c0-15 11-23 23-23s23 8 23 23" className="fill-sky-700 dark:fill-sky-600" />
      <rect x="34" y="47" width="12" height="12" rx="5" className="fill-orange-200" />
      <circle cx="40" cy="35" r="16" className="fill-orange-200" />
      <path d="M23 33c0-11 8-18 17-18s17 7 17 18c-3-6-9-9-17-9s-14 3-17 9z" className="fill-stone-800 dark:fill-stone-900" />
      <circle cx="34" cy="36" r="2" className="fill-stone-900" />
      <circle cx="46" cy="36" r="2" className="fill-stone-900" />
      <path d="M35.5 43.5q4.5 3.5 9 0" fill="none" strokeWidth="2" strokeLinecap="round" className="stroke-stone-800" />
    </svg>
  );
}

function CapCreatorAvatar() {
  return (
    <svg viewBox="0 0 80 80" className="h-full w-full" role="img" aria-label="Creator portrait wearing a cap">
      <rect width="80" height="80" className="fill-violet-100 dark:fill-violet-950" />
      <path d="M17 80c0-15 11-23 23-23s23 8 23 23" className="fill-indigo-600 dark:fill-indigo-500" />
      <rect x="34" y="47" width="12" height="12" rx="5" className="fill-amber-700" />
      <circle cx="40" cy="37" r="15.5" className="fill-amber-700" />
      <path d="M23 30c1-11 9-17 18-17s17 6 17 16l-35 1z" className="fill-indigo-900 dark:fill-indigo-800" />
      <path d="M22 29h38c2 0 3 2 1 3H21c-2-1-1-3 1-3z" className="fill-indigo-950 dark:fill-indigo-700" />
      <circle cx="34.5" cy="38" r="2" className="fill-stone-950" />
      <circle cx="45.5" cy="38" r="2" className="fill-stone-950" />
      <path d="M36 45q4 3 8 0" fill="none" strokeWidth="2" strokeLinecap="round" className="stroke-amber-100" />
    </svg>
  );
}

function MiniCreatorAvatar() {
  return (
    <svg viewBox="0 0 40 40" className="h-full w-full" role="img" aria-label="Creator avatar">
      <rect width="40" height="40" className="fill-teal-100 dark:fill-teal-950" />
      <path d="M9 40c0-8 5-12 11-12s11 4 11 12" className="fill-rose-500" />
      <circle cx="20" cy="18" r="9" className="fill-stone-900" />
      <circle cx="20" cy="19" r="7.5" className="fill-amber-200" />
      <path d="M12.5 17c1-5 5-7 8-7s6 2 7 7c-2-2-5-3-7.5-3s-5.5 1-7.5 3z" className="fill-stone-900" />
      <circle cx="17.5" cy="19" r="1" className="fill-stone-900" />
      <circle cx="22.5" cy="19" r="1" className="fill-stone-900" />
    </svg>
  );
}

/** The offer email: an envelope with a wine seal. */
function OfferEnvelope() {
  return (
    <svg viewBox="0 0 48 48" className="h-full w-full" role="img" aria-label="Offer email">
      <rect width="48" height="48" rx="8" className="fill-rose-50 dark:fill-stone-900" />
      <rect x="7" y="13" width="34" height="23" rx="3" className="fill-white dark:fill-stone-700" />
      <path d="M7 16l17 12 17-12" fill="none" strokeWidth="2" strokeLinejoin="round" className="stroke-fuchsia-900 dark:stroke-rose-300" />
      <circle cx="24" cy="28" r="4" className="fill-fuchsia-900 dark:fill-rose-300" />
    </svg>
  );
}

/** The one-page summary the manager receives. */
function SummarySheet() {
  return (
    <svg viewBox="0 0 48 48" className="h-full w-full" role="img" aria-label="Summary sheet">
      <rect width="48" height="48" rx="8" className="fill-rose-50 dark:fill-stone-900" />
      <rect x="11" y="7" width="26" height="34" rx="2" className="fill-white dark:fill-stone-700" />
      {[14, 20, 26, 32].map((y, i) => (
        <g key={y}>
          <rect x="15" y={y} width="5" height="3" rx="1" className="fill-fuchsia-900 dark:fill-rose-300" />
          <rect x="23" y={y} width={i % 2 ? 9 : 6} height="3" rx="1" className="fill-stone-300 dark:fill-stone-500" />
        </g>
      ))}
    </svg>
  );
}

/* --------------------------------- data ---------------------------------- */

/**
 * Each tab is one of the rules the agent follows. The pill counts describe a
 * sample roster of 12 invitations, not live data.
 */
export const OUTREACH_CATEGORIES: CreatorCategoryItem[] = [
  {
    id: "offer",
    label: "Offer",
    icon: Send,
    stats: [
      { value: "1", label: "Email per creator" },
      { value: "Std", label: "Fee, every time" },
      { value: "0", label: "Rows for you to chase" },
    ],
    activity: { statusBadge: "Standard fee offered", invitationsLabel: "12 invitations sent", agreedCount: 7, stackCount: "+11", repliedCount: 11, escalatedCount: 2, highlightGroup: "offer" },
  },
  {
    id: "negotiate",
    label: "Negotiate",
    icon: Scale,
    stats: [
      { value: "≤ Max", label: "Agreed on the spot" },
      { value: "1", label: "Counter, at the max" },
      { value: "0", label: "Fees above the max" },
    ],
    activity: { statusBadge: "Agreed within max", invitationsLabel: "12 invitations sent", agreedCount: 7, stackCount: "+11", repliedCount: 11, escalatedCount: 2, highlightGroup: "negotiate" },
  },
  {
    id: "escalate",
    label: "Escalate",
    icon: Flag,
    stats: [
      { value: "2", label: "Asks that go to you" },
      { value: "0", label: "Agreed or refused by AI" },
      { value: "1", label: "Holding reply to creator" },
    ],
    activity: { statusBadge: "Sent to manager", invitationsLabel: "12 invitations sent", agreedCount: 7, stackCount: "+11", repliedCount: 11, escalatedCount: 2, highlightGroup: "escalate" },
  },
  {
    id: "chase",
    label: "Chase",
    icon: BellRing,
    stats: [
      { value: "1", label: "Reminder, then stop" },
      { value: "1", label: "Clarification, then no" },
      { value: "1", label: "Summary when settled" },
    ],
    activity: { statusBadge: "Summary delivered", invitationsLabel: "12 invitations sent", agreedCount: 7, stackCount: "+11", repliedCount: 11, escalatedCount: 2, highlightGroup: "chase" },
  },
];

/* ------------------------------- component ------------------------------- */

const pill =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground tabular-nums transition-[border-color,box-shadow] duration-200";
const ringOn = "border-primary/60 ring-2 ring-primary/30";

export function CreatorCommunityArc({
  headline = "Every creator, settled by lunch.",
  subheadline,
  categories = OUTREACH_CATEGORIES,
  defaultCategory = "offer",
  ctaLabel = "Upload a roster",
  ctaHref = "#upload",
  showOrbitalNodes = true,
  showReactions = true,
  onCategoryChange,
  onCtaClick,
  className,
  children,
}: CreatorCommunityArcProps) {
  const safeCategories = categories.length > 0 ? categories : OUTREACH_CATEGORIES;
  const resolveId = React.useCallback(
    (candidate: string) => (safeCategories.some((c) => c.id === candidate) ? candidate : safeCategories[0].id),
    [safeCategories]
  );
  const [activeId, setActiveId] = React.useState<string>(() => resolveId(defaultCategory));
  React.useEffect(() => setActiveId(resolveId(defaultCategory)), [defaultCategory, resolveId]);

  const active = React.useMemo(() => safeCategories.find((c) => c.id === activeId) ?? safeCategories[0], [safeCategories, activeId]);
  const arcId = React.useId();
  const mobileArcId = React.useId();
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const select = (id: string) => {
    setActiveId(id);
    onCategoryChange?.(id);
  };

  const onTabKey = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const n = safeCategories.length;
    const next = e.key === "ArrowRight" ? (index + 1) % n : e.key === "ArrowLeft" ? (index - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (next >= 0) {
      e.preventDefault();
      select(safeCategories[next].id);
      tabRefs.current[next]?.focus();
    }
  };

  const { activity } = active;
  const hl = activity.highlightGroup;
  const node = (left: string, top: string) => ({ style: { left, top }, className: "absolute -translate-x-1/2 -translate-y-1/2" });
  const grow = (on: boolean) => ({ animate: { scale: on ? 1.06 : 1 }, transition: { duration: 0.2, ease: "easeOut" as const } });

  return (
    <MotionConfig reducedMotion="user">
      <section aria-label="How GL Creator Outreach works" className={cn("relative mx-auto w-full max-w-6xl overflow-hidden rounded-2xl bg-card px-4 py-10 sm:px-8 sm:py-14", className)}>
        {/* Desktop and tablet: concentric orbital stage */}
        <div className="relative mx-auto hidden aspect-[820/400] w-full max-w-3xl sm:block">
          <svg viewBox="0 0 820 400" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full text-foreground/25">
            <defs>
              <linearGradient id={arcId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity="1" />
                <stop offset="68%" stopColor="currentColor" stopOpacity="0.9" />
                <stop offset="86%" stopColor="currentColor" stopOpacity="0.45" />
                <stop offset="99%" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <circle cx="410" cy="410" r="356" fill="none" stroke={`url(#${arcId})`} strokeWidth="1.5" />
            <circle cx="410" cy="410" r="256" fill="none" stroke={`url(#${arcId})`} strokeWidth="1.5" />
          </svg>

          {showOrbitalNodes && (
            <div className="absolute inset-0">
              <div {...node("50%", "13.5%")}>
                <motion.div {...grow(hl === "offer")} className={cn(pill, "pl-1.5 pr-3.5", hl === "offer" && ringOn)}>
                  <span className="h-6 w-6 shrink-0 overflow-hidden rounded-full border border-border"><MiniCreatorAvatar /></span>
                  <span>{activity.invitationsLabel}</span>
                </motion.div>
              </div>

              {showReactions && (
                <div {...node("25.1%", "29.6%")}>
                  <motion.div {...grow(hl === "offer")} className={cn("relative h-12 w-12 rounded-xl border border-border bg-card p-1 transition-[border-color,box-shadow] duration-200", hl === "offer" && ringOn)}>
                    <OfferEnvelope />
                    <span className="absolute -bottom-2 -right-2.5 rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold leading-none text-foreground tabular-nums">{activity.stackCount}</span>
                  </motion.div>
                </div>
              )}

              <div {...node("12.4%", "58%")}>
                <motion.div {...grow(hl === "negotiate")} className={cn("inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-[border-color,box-shadow] duration-200", "border-emerald-600/40 bg-emerald-50 text-emerald-800 dark:border-emerald-500/45 dark:bg-emerald-950/90 dark:text-emerald-200", hl === "negotiate" && "ring-2 ring-emerald-500/40")}>
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white dark:bg-emerald-500"><Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" /></span>
                  <span>{activity.statusBadge}</span>
                </motion.div>
              </div>

              {showReactions && (
                <div {...node("73%", "27%")}>
                  <motion.div {...grow(hl === "negotiate")} className={cn(pill, hl === "negotiate" && ringOn)}>
                    <Mail className="h-3.5 w-3.5 text-primary dark:text-[var(--accent-text)]" aria-hidden="true" />
                    <span>{activity.repliedCount} replied</span>
                  </motion.div>
                </div>
              )}

              <div {...node("84.2%", "47.7%")}>
                <motion.div {...grow(hl === "escalate")} className={cn("h-12 w-12 overflow-hidden rounded-full border-2 border-card bg-card ring-1 ring-border transition-shadow duration-200", hl === "escalate" && "ring-2 ring-primary/60")}>
                  <CapCreatorAvatar />
                </motion.div>
              </div>

              {showReactions && (
                <div {...node("90.5%", "75%")}>
                  <motion.div {...grow(hl === "escalate")} className={cn(pill, hl === "escalate" && ringOn)}>
                    <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>{activity.escalatedCount} to manager</span>
                  </motion.div>
                </div>
              )}

              <div {...node("50%", "38.5%")}>
                <div className="h-11 w-11 overflow-hidden rounded-full border-2 border-card bg-card ring-1 ring-border"><CenterCreatorAvatar /></div>
              </div>

              {showReactions && (
                <div {...node("29.1%", "54.9%")}>
                  <motion.div {...grow(hl === "negotiate")} className={cn(pill, hl === "negotiate" && ringOn)}>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>{activity.agreedCount} agreed</span>
                  </motion.div>
                </div>
              )}

              <div {...node("21.5%", "76.5%")}>
                <motion.div {...grow(hl === "negotiate")} className={cn("h-12 w-12 overflow-hidden rounded-full border-2 border-card bg-card ring-1 ring-border transition-shadow duration-200", hl === "negotiate" && "ring-2 ring-primary/60")}>
                  <CurlyCreatorAvatar />
                </motion.div>
              </div>

              {showReactions && (
                <div {...node("70.9%", "54.9%")}>
                  <motion.div {...grow(hl === "chase")} className={cn("h-12 w-12 rounded-xl border border-border bg-card p-1 transition-[border-color,box-shadow] duration-200", hl === "chase" && ringOn)}>
                    <SummarySheet />
                  </motion.div>
                </div>
              )}

              <div {...node("78.5%", "76.5%")}>
                <motion.div {...grow(hl === "chase")} className={cn("flex h-10 w-10 items-center justify-center rounded-full border transition-shadow duration-200", "border-emerald-600/40 bg-emerald-50 dark:border-emerald-500/45 dark:bg-emerald-950/90", hl === "chase" && "ring-2 ring-emerald-500/40")}>
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white dark:bg-emerald-500"><Check className="h-3 w-3 stroke-[3]" aria-hidden="true" /></span>
                </motion.div>
              </div>
            </div>
          )}

          <div role="tabpanel" id={`panel-${active.id}`} aria-labelledby={`tab-${active.id}`} aria-live="polite" className="absolute bottom-5 left-1/2 w-full max-w-md -translate-x-1/2 px-2">
            <AnimatePresence mode="wait">
              <motion.dl key={active.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18, ease: "easeOut" }} className="grid grid-cols-3 gap-4 text-center">
                {active.stats.slice(0, 3).map((s) => (
                  <div key={s.label} className="flex flex-col items-center">
                    <dt className="order-2 mt-1 text-xs font-medium text-muted-foreground">{s.label}</dt>
                    <dd className="order-1 text-2xl font-bold tracking-tight text-foreground tabular-nums sm:text-3xl">{s.value}</dd>
                  </div>
                ))}
              </motion.dl>
            </AnimatePresence>
          </div>
        </div>

        {/* Phone: compact arc */}
        <div className="sm:hidden">
          <div className="relative mx-auto aspect-[360/165] w-full max-w-sm">
            <svg viewBox="0 0 360 165" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full text-foreground/25">
              <defs>
                <linearGradient id={mobileArcId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="currentColor" stopOpacity="1" />
                  <stop offset="72%" stopColor="currentColor" stopOpacity="0.7" />
                  <stop offset="99%" stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
              </defs>
              <circle cx="180" cy="182" r="150" fill="none" stroke={`url(#${mobileArcId})`} strokeWidth="1.5" />
              <circle cx="180" cy="182" r="102" fill="none" stroke={`url(#${mobileArcId})`} strokeWidth="1.5" />
            </svg>
            {showOrbitalNodes && (
              <div className="absolute inset-0">
                <div {...node("50%", "20%")}>
                  <div className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card py-1 pl-1 pr-2.5 text-[11px] font-medium text-foreground tabular-nums">
                    <span className="h-5 w-5 overflow-hidden rounded-full border border-border"><MiniCreatorAvatar /></span>
                    <span>{activity.invitationsLabel}</span>
                  </div>
                </div>
                <div {...node("22%", "68%")}>
                  <div className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-600/40 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/45 dark:bg-emerald-950/90 dark:text-emerald-200">
                    <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-600 text-white dark:bg-emerald-500"><Check className="h-2 w-2 stroke-[3]" aria-hidden="true" /></span>
                    <span>{activity.statusBadge}</span>
                  </div>
                </div>
                <div {...node("50%", "52%")}><div className="h-9 w-9 overflow-hidden rounded-full border-2 border-card bg-card ring-1 ring-border"><CenterCreatorAvatar /></div></div>
                <div {...node("78%", "68%")}><div className="h-9 w-9 overflow-hidden rounded-full border-2 border-card bg-card ring-1 ring-border"><CapCreatorAvatar /></div></div>
              </div>
            )}
          </div>
          <div aria-live="polite" className="mt-2 grid grid-cols-3 gap-2 text-center">
            {active.stats.slice(0, 3).map((s) => (
              <div key={s.label} className="rounded-xl bg-secondary px-2 py-3">
                <div className="text-xl font-bold tracking-tight text-foreground tabular-nums">{s.value}</div>
                <div className="mt-0.5 text-[12px] font-medium text-muted-foreground">{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Headline, tabs, action */}
        <div className="mt-6 flex flex-col items-center text-center sm:mt-2">
          <h1 className="max-w-3xl text-balance text-4xl font-bold leading-[1.02] tracking-[-0.04em] text-foreground sm:text-6xl">{headline}</h1>
          {subheadline && <p className="mt-5 max-w-2xl text-base text-muted-foreground sm:text-lg">{subheadline}</p>}

          <div role="tablist" aria-label="What the agent does" className="mt-8 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            {safeCategories.map((c, index) => {
              const on = c.id === active.id;
              const Icon = c.icon;
              return (
                <button
                  key={c.id}
                  ref={(el) => { tabRefs.current[index] = el; }}
                  id={`tab-${c.id}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={`panel-${c.id}`}
                  tabIndex={on ? 0 : -1}
                  onClick={() => select(c.id)}
                  onKeyDown={(e) => onTabKey(e, index)}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:scale-[0.97]",
                    on ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"
                  )}
                >
                  {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  <span>{c.label}</span>
                </button>
              );
            })}
          </div>

          {children ? (
            <div id="upload" className="mt-10 w-full max-w-2xl scroll-mt-24 text-left">{children}</div>
          ) : ctaLabel && ctaHref && (
            <a
              href={ctaHref}
              onClick={() => onCtaClick?.(active.id)}
              className="mt-8 inline-flex min-h-12 no-underline items-center justify-center rounded-lg bg-primary px-7 text-base font-semibold text-primary-foreground transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:scale-[0.98]"
            >
              {ctaLabel}
            </a>
          )}
          <p className="mt-4 text-sm text-muted-foreground">Pills show a sample roster of 12 invitations.</p>
        </div>
      </section>
    </MotionConfig>
  );
}

export default CreatorCommunityArc;
