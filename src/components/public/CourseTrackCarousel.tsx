"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  BarChart3,
  BookOpen,
  BrainCircuit,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
} from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  COURSE_TRACKS,
  type CourseTrackAccent,
  type CourseTrackItem,
} from "@/config/course-tracks";
import styles from "./CourseTrackCarousel.module.css";

gsap.registerPlugin(ScrollTrigger);

const TOTAL_TRACKS = COURSE_TRACKS.length; // 3
// Render 3 contiguous sets so sliding across wrap boundaries is seamless in both directions.
const CLONED_SLIDES = [...COURSE_TRACKS, ...COURSE_TRACKS, ...COURSE_TRACKS];
const INITIAL_VIRTUAL_INDEX = TOTAL_TRACKS; // AI/ML active & centered by default (index 3 -> track 0)
const AUTOPLAY_DELAY_MS = 3000;

function normalizeTrackIndex(idx: number): number {
  return ((idx % TOTAL_TRACKS) + TOTAL_TRACKS) % TOTAL_TRACKS;
}

const ACCENT_STYLES: Record<
  CourseTrackAccent,
  {
    cardClass: string;
    iconBoxClass: string;
    badgeClass: string;
    tagClass: string;
    moduleBadgeClass: string;
    buttonDefaultClass: string;
    buttonOpenClass: string;
  }
> = {
  indigo: {
    cardClass: styles.accentIndigo,
    iconBoxClass: "border-indigo-400/35 bg-indigo-500/15 text-indigo-300",
    badgeClass: "border-indigo-400/30 bg-indigo-500/12 text-indigo-200",
    tagClass: "border-indigo-400/20 bg-indigo-500/10 text-indigo-100",
    moduleBadgeClass: "bg-indigo-500/20 text-indigo-200",
    buttonDefaultClass:
      "border-indigo-400/35 bg-indigo-500/12 text-indigo-100 hover:border-indigo-400/65 hover:bg-indigo-500/20",
    buttonOpenClass:
      "border-indigo-400/60 bg-indigo-500/25 text-white hover:bg-indigo-500/30",
  },
  teal: {
    cardClass: styles.accentTeal,
    iconBoxClass: "border-teal-400/35 bg-teal-500/15 text-teal-300",
    badgeClass: "border-teal-400/30 bg-teal-500/12 text-teal-200",
    tagClass: "border-teal-400/20 bg-teal-500/10 text-teal-100",
    moduleBadgeClass: "bg-teal-500/20 text-teal-200",
    buttonDefaultClass:
      "border-teal-400/35 bg-teal-500/12 text-teal-100 hover:border-teal-400/65 hover:bg-teal-500/20",
    buttonOpenClass:
      "border-teal-400/60 bg-teal-500/25 text-white hover:bg-teal-500/30",
  },
  blue: {
    cardClass: styles.accentBlue,
    iconBoxClass: "border-blue-400/35 bg-blue-500/15 text-blue-300",
    badgeClass: "border-blue-400/30 bg-blue-500/12 text-blue-200",
    tagClass: "border-blue-400/20 bg-blue-500/10 text-blue-100",
    moduleBadgeClass: "bg-blue-500/20 text-blue-200",
    buttonDefaultClass:
      "border-blue-400/35 bg-blue-500/12 text-blue-100 hover:border-blue-400/65 hover:bg-blue-500/20",
    buttonOpenClass:
      "border-blue-400/60 bg-blue-500/25 text-white hover:bg-blue-500/30",
  },
};

function renderTrackIcon(accent: CourseTrackAccent) {
  switch (accent) {
    case "indigo":
      return <BrainCircuit className="h-5 w-5" strokeWidth={1.8} />;
    case "teal":
      return <BarChart3 className="h-5 w-5" strokeWidth={1.8} />;
    case "blue":
      return <FlaskConical className="h-5 w-5" strokeWidth={1.8} />;
  }
}

export function CourseTrackCarousel() {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const rafSnapRef = useRef<number | null>(null);

  const [virtualIndex, setVirtualIndex] = useState<number>(INITIAL_VIRTUAL_INDEX);
  const [disableTransition, setDisableTransition] = useState<boolean>(false);
  const [expandedTrackId, setExpandedTrackId] = useState<string | null>(null);
  const [isCardHovered, setIsCardHovered] = useState<boolean>(false);
  const [isKeyboardActive, setIsKeyboardActive] = useState<boolean>(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(false);

  const activeTrackIndex = normalizeTrackIndex(virtualIndex);
  const activeTrack: CourseTrackItem = COURSE_TRACKS[activeTrackIndex];

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, []);

  // Refresh ScrollTrigger positions for the Seven Chapters section below after expand/collapse settles.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      ScrollTrigger.refresh();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [expandedTrackId]);

  useEffect(() => {
    return () => {
      if (rafSnapRef.current !== null) {
        window.cancelAnimationFrame(rafSnapRef.current);
      }
    };
  }, []);

  const stepToVirtualIndex = useCallback((nextVirtual: number) => {
    setExpandedTrackId(null);

    if (nextVirtual < 1 || nextVirtual > CLONED_SLIDES.length - 2) {
      const normalized = normalizeTrackIndex(nextVirtual) + TOTAL_TRACKS;
      setDisableTransition(false);
      setVirtualIndex(normalized);
      return;
    }

    setDisableTransition(false);
    setVirtualIndex(nextVirtual);
  }, []);

  const handlePrev = useCallback(() => {
    stepToVirtualIndex(virtualIndex - 1);
  }, [stepToVirtualIndex, virtualIndex]);

  const handleNext = useCallback(() => {
    stepToVirtualIndex(virtualIndex + 1);
  }, [stepToVirtualIndex, virtualIndex]);

  const handleGoToTrack = useCallback(
    (targetTrackIdx: number) => {
      if (targetTrackIdx === activeTrackIndex) return;
      let diff = (targetTrackIdx - activeTrackIndex + TOTAL_TRACKS) % TOTAL_TRACKS;
      if (diff > TOTAL_TRACKS / 2) {
        diff -= TOTAL_TRACKS;
      }
      stepToVirtualIndex(virtualIndex + diff);
    },
    [activeTrackIndex, stepToVirtualIndex, virtualIndex]
  );

  // Single-timer autoplay lifecycle: pauses while hovered, expanded, or keyboard-interacting;
  // automatically resets to a fresh 3000ms wait after manual navigation, hover leave, or collapse.
  useEffect(() => {
    if (
      prefersReducedMotion ||
      isCardHovered ||
      expandedTrackId !== null ||
      isKeyboardActive
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      setDisableTransition(false);
      setVirtualIndex((prev) => {
        const next = prev + 1;
        if (next > CLONED_SLIDES.length - 2) {
          return normalizeTrackIndex(next) + TOTAL_TRACKS;
        }
        return next;
      });
    }, AUTOPLAY_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [
    virtualIndex,
    isCardHovered,
    expandedTrackId,
    isKeyboardActive,
    prefersReducedMotion,
  ]);

  const handleTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.target !== trackRef.current || e.propertyName !== "transform") return;

    if (virtualIndex < TOTAL_TRACKS || virtualIndex >= TOTAL_TRACKS * 2) {
      const normalizedMiddle = normalizeTrackIndex(virtualIndex) + TOTAL_TRACKS;
      setDisableTransition(true);
      setVirtualIndex(normalizedMiddle);

      if (rafSnapRef.current !== null) {
        window.cancelAnimationFrame(rafSnapRef.current);
      }
      rafSnapRef.current = window.requestAnimationFrame(() => {
        rafSnapRef.current = window.requestAnimationFrame(() => {
          setDisableTransition(false);
        });
      });
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;

    const dx = touch.clientX - touchStartXRef.current;
    const dy = touch.clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;

    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      if (dx < 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.target.matches(":focus-visible")) {
      setIsKeyboardActive(true);
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!rootRef.current?.contains(e.relatedTarget as Node | null)) {
      setIsKeyboardActive(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setIsKeyboardActive(true);
      handlePrev();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setIsKeyboardActive(true);
      handleNext();
    }
  };

  const toggleExpand = (trackId: string) => {
    setExpandedTrackId((prev) => (prev === trackId ? null : trackId));
  };

  const carouselStyle = {
    "--v-idx": virtualIndex,
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      className={styles.carouselRoot}
      style={carouselStyle}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      role="region"
      aria-roledescription="carousel"
      aria-label="Explore Courses by Track"
    >
      {/* Header + Top-Right Arrow Controls */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-amber-300">
            Specialization Tracks
          </p>
          <h2
            className="mt-1.5 bg-gradient-to-b from-white to-slate-300 bg-clip-text text-2xl font-bold text-transparent sm:text-3xl"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Explore Courses by Track
          </h2>
          <p className="mt-1.5 text-sm text-slate-400">
            Select a learning path and click Explore Courses to view its complete module breakdown.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 self-end sm:self-auto">
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous course track"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-slate-200 transition hover:border-amber-300/60 hover:bg-amber-300/10 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next course track"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-slate-200 transition hover:border-amber-300/60 hover:bg-amber-300/10 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Horizontal Infinite Carousel Viewport */}
      <div
        className={styles.viewport}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className={styles.edgeFadeLeft} aria-hidden="true" />
        <div className={styles.edgeFadeRight} aria-hidden="true" />

        <div
          ref={trackRef}
          onTransitionEnd={handleTransitionEnd}
          className={`${styles.track} ${disableTransition ? styles.trackNoTransition : ""}`}
        >
          {CLONED_SLIDES.map((track, cloneIdx) => {
            const isActive = cloneIdx === virtualIndex;
            const isExpanded = isActive && expandedTrackId === track.id;
            const accent = ACCENT_STYLES[track.accent];

            return (
              <article
                key={`${track.id}-${cloneIdx}`}
                data-track-id={track.id}
                data-active={isActive ? "true" : "false"}
                aria-hidden={!isActive && Math.abs(cloneIdx - virtualIndex) > 1}
                onMouseEnter={() => setIsCardHovered(true)}
                onMouseLeave={() => setIsCardHovered(false)}
                onClick={() => {
                  if (isActive) {
                    handleNext();
                  } else {
                    stepToVirtualIndex(cloneIdx);
                  }
                }}
                className={`${styles.card} ${accent.cardClass} ${
                  isActive ? styles.cardActive : styles.cardInactive
                }`}
              >
                {/* Top Icon & Module Count Indicator */}
                <div className="flex items-center justify-between gap-3">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl border ${accent.iconBoxClass}`}
                  >
                    {renderTrackIcon(track.accent)}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${accent.badgeClass}`}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    {track.moduleCountLabel}
                  </span>
                </div>

                {/* Track Title & Description */}
                <h3
                  className="mt-5 text-xl font-bold tracking-tight text-white"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {track.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                  {track.description}
                </p>

                {/* Technology Tags */}
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {track.tags.map((tag) => (
                    <span
                      key={tag}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium ${accent.tagClass}`}
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                {/* Expandable Module List */}
                <div
                  className={`${styles.expandWrap} ${
                    isExpanded ? styles.expandWrapOpen : ""
                  }`}
                >
                  <div className={styles.expandInner}>
                    <div
                      className="mt-5 border-t border-white/10 pt-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                        Modules
                      </p>
                      <ol className="mt-3 space-y-2">
                        {track.modules.map((moduleName, modIdx) => (
                          <li
                            key={moduleName}
                            className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 text-sm text-slate-100"
                          >
                            <span
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold ${accent.moduleBadgeClass}`}
                            >
                              {String(modIdx + 1).padStart(2, "0")}
                            </span>
                            <span className="leading-snug">{moduleName}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                </div>

                {/* Card Footer CTA Button */}
                <div className="mt-5 pt-1">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isActive) {
                        stepToVirtualIndex(cloneIdx);
                        return;
                      }
                      toggleExpand(track.id);
                    }}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                      isExpanded
                        ? accent.buttonOpenClass
                        : accent.buttonDefaultClass
                    }`}
                  >
                    <span>{isExpanded ? "Hide Courses" : "Explore Courses"}</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-300 ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Three Pagination Indicators */}
      <div
        className="mt-2 flex items-center justify-center gap-2.5"
        role="tablist"
        aria-label="Course track pagination"
      >
        {COURSE_TRACKS.map((track, idx) => {
          const isCurrent = idx === activeTrackIndex;
          return (
            <button
              key={track.id}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              aria-label={`Show ${track.title} track`}
              onClick={() => handleGoToTrack(idx)}
              className={`h-2.5 rounded-full transition-all duration-300 ${
                isCurrent
                  ? "w-8 bg-gradient-to-r from-amber-300 to-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.45)]"
                  : "w-2.5 bg-white/20 hover:bg-white/40"
              }`}
            />
          );
        })}
      </div>

      <p className="sr-only" aria-live="polite">
        Showing {activeTrack.title} track ({activeTrack.moduleCountLabel})
      </p>
    </div>
  );
}
