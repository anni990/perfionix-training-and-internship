"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";

interface MentorProfile {
  id: string;
  name: string;
  designation: string;
  additionalDesignation?: string;
  imageSrc: string;
  objectPosition: string;
}

const MENTORS: MentorProfile[] = [
  {
    id: "shubham-rahangdale",
    name: "Shubham Rahangdale",
    designation: "Founder & CEO of Perfionix",
    additionalDesignation: "Data Scientist",
    imageSrc: "/images/mentors/shubham-rahangdale.webp",
    objectPosition: "50% 18%",
  },
  {
    id: "aniket-kumar-mishra",
    name: "Aniket Kumar Mishra",
    designation: "Co-founder & COO of Perfionix AI",
    imageSrc: "/images/mentors/aniket-kumar-mishra.webp",
    objectPosition: "50% 18%",
  },
  {
    id: "dr-minal-saxena",
    name: "Dr. Minal Saxena",
    designation: "Director of SIRTE",
    additionalDesignation: "Mentor of Perfionix AI",
    imageSrc: "/images/mentors/dr-minal-saxena.webp",
    objectPosition: "50% 14%",
  },
];

const TOTAL_CARDS = MENTORS.length;
const INITIAL_PHASE = Math.PI / 2; // Centers Card 01 (Shubham Rahangdale) initially
const STEP_ANGLE = (Math.PI * 2) / TOTAL_CARDS;
const HOLD_DURATION_SEC = 2;
const SLIDE_DURATION_SEC = 0.75;

function computeHorizontalRadius(containerWidth: number, cardWidth: number): number {
  if (containerWidth < 640) {
    // Allow partial side-card previews on mobile inside overflow-hidden stage
    return Math.min(148, Math.max(110, containerWidth * 0.37));
  }
  if (containerWidth < 1024) {
    return Math.min(225, Math.max(150, (containerWidth - cardWidth * 0.92) * 0.48));
  }
  return Math.min(315, Math.max(220, (containerWidth - cardWidth * 0.95) * 0.44));
}

export function MentorshipOrbit() {
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const textRefs = useRef<(HTMLDivElement | null)[]>([]);

  const orbitStateRef = useRef({ phase: INITIAL_PHASE });
  const radiusRef = useRef(260);
  const stepIndexRef = useRef(0);
  const activeIndexRef = useRef(0);

  const slideTweenRef = useRef<gsap.core.Tween | null>(null);
  const holdCallRef = useRef<gsap.core.Tween | null>(null);
  const isHoveredRef = useRef(false);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const applyOrbitalPositions = useCallback((phase: number) => {
    const cards = cardRefs.current;
    const rx = radiusRef.current;

    for (let i = 0; i < TOTAL_CARDS; i++) {
      const card = cards[i];
      if (!card) continue;

      const angle = (i / TOTAL_CARDS) * Math.PI * 2 + phase;
      const depth = Math.sin(angle); // +1 front center, -1 back center
      const depthNorm = (depth + 1) / 2; // 0..1

      gsap.set(card, {
        xPercent: -50,
        yPercent: -50,
        // Negated cosine places the next member in sequence on the right and slides it left into center
        x: -Math.cos(angle) * rx,
        y: 0,
        scale: 0.78 + 0.28 * depthNorm, // 0.78 back -> 0.85 side -> 1.06 front center
        opacity: 0.45 + 0.55 * depthNorm, // 0.45 back -> 0.62 side -> 1.0 front center
        zIndex: Math.round(10 + depth * 10), // 0..20
      });
    }
  }, []);

  const animateFocusedText = useCallback((focusedIdx: number) => {
    const textEl = textRefs.current[focusedIdx];
    if (!textEl) return;

    gsap.killTweensOf(textEl);
    gsap.fromTo(
      textEl,
      { opacity: 0, y: 12 },
      { opacity: 1, y: 0, duration: 0.48, ease: "power3.out" }
    );
  }, []);

  const updateRadiusFromDom = useCallback(() => {
    const stage = stageRef.current;
    const firstCard = cardRefs.current[0];
    if (!stage || !firstCard) return;

    const containerWidth = stage.clientWidth;
    const cardWidth = firstCard.offsetWidth || 240;
    radiusRef.current = computeHorizontalRadius(containerWidth, cardWidth);
  }, []);

  const scheduleNextHold = useCallback((onTrigger: () => void) => {
    holdCallRef.current?.kill();
    const call = gsap.delayedCall(HOLD_DURATION_SEC, onTrigger);
    if (isHoveredRef.current) {
      call.pause();
    }
    holdCallRef.current = call;
  }, []);

  const transitionToStep = useCallback(
    (nextStep: number, triggerTextAnim = true) => {
      slideTweenRef.current?.kill();
      holdCallRef.current?.kill();

      stepIndexRef.current = nextStep;
      const normalizedIdx = ((nextStep % TOTAL_CARDS) + TOTAL_CARDS) % TOTAL_CARDS;
      activeIndexRef.current = normalizedIdx;
      setActiveIndex(normalizedIdx);

      if (triggerTextAnim) {
        animateFocusedText(normalizedIdx);
      }

      const targetPhase = INITIAL_PHASE - nextStep * STEP_ANGLE;

      slideTweenRef.current = gsap.to(orbitStateRef.current, {
        phase: targetPhase,
        duration: SLIDE_DURATION_SEC,
        ease: "power3.inOut",
        onUpdate: () => {
          applyOrbitalPositions(orbitStateRef.current.phase);
        },
        onComplete: () => {
          scheduleNextHold(() => {
            transitionToStep(stepIndexRef.current + 1, true);
          });
        },
      });
    },
    [animateFocusedText, applyOrbitalPositions, scheduleNextHold]
  );

  const goToMember = useCallback(
    (targetIdx: number) => {
      if (prefersReducedMotion) {
        setActiveIndex(targetIdx);
        return;
      }

      const currentIdx = activeIndexRef.current;
      if (targetIdx === currentIdx) return;

      // Shortest cyclic step in {-1, +1} for 3 items
      let diff = (targetIdx - currentIdx + TOTAL_CARDS) % TOTAL_CARDS;
      if (diff > TOTAL_CARDS / 2) {
        diff -= TOTAL_CARDS;
      }

      transitionToStep(stepIndexRef.current + diff, true);
    },
    [prefersReducedMotion, transitionToStep]
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mediaQuery.matches);

    const onMediaChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    mediaQuery.addEventListener("change", onMediaChange);

    return () => {
      mediaQuery.removeEventListener("change", onMediaChange);
    };
  }, []);

  useEffect(() => {
    if (prefersReducedMotion) {
      slideTweenRef.current?.kill();
      holdCallRef.current?.kill();
      return;
    }

    const stage = stageRef.current;
    if (!stage) return;

    stepIndexRef.current = 0;
    activeIndexRef.current = 0;
    orbitStateRef.current.phase = INITIAL_PHASE;
    setActiveIndex(0);

    updateRadiusFromDom();
    applyOrbitalPositions(INITIAL_PHASE);
    animateFocusedText(0);

    scheduleNextHold(() => {
      transitionToStep(stepIndexRef.current + 1, true);
    });

    const resizeObserver = new ResizeObserver(() => {
      updateRadiusFromDom();
      applyOrbitalPositions(orbitStateRef.current.phase);
    });
    resizeObserver.observe(stage);

    return () => {
      resizeObserver.disconnect();
      slideTweenRef.current?.kill();
      holdCallRef.current?.kill();
      slideTweenRef.current = null;
      holdCallRef.current = null;
      textRefs.current.forEach((el) => {
        if (el) gsap.killTweensOf(el);
      });
    };
  }, [
    prefersReducedMotion,
    animateFocusedText,
    applyOrbitalPositions,
    scheduleNextHold,
    transitionToStep,
    updateRadiusFromDom,
  ]);

  const handleMouseEnter = () => {
    if (prefersReducedMotion) return;
    isHoveredRef.current = true;
    slideTweenRef.current?.pause();
    holdCallRef.current?.pause();
  };

  const handleMouseLeave = () => {
    if (prefersReducedMotion) return;
    isHoveredRef.current = false;
    if (slideTweenRef.current && slideTweenRef.current.isActive()) {
      slideTweenRef.current.resume();
    } else if (slideTweenRef.current && slideTweenRef.current.progress() < 1) {
      slideTweenRef.current.resume();
    } else if (holdCallRef.current && holdCallRef.current.progress() < 1) {
      holdCallRef.current.resume();
    } else {
      scheduleNextHold(() => {
        transitionToStep(stepIndexRef.current + 1, true);
      });
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (
      touchStartXRef.current === null ||
      touchStartYRef.current === null ||
      e.changedTouches.length === 0
    ) {
      return;
    }

    const dx = e.changedTouches[0].clientX - touchStartXRef.current;
    const dy = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;

    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) {
        goToMember((activeIndexRef.current + 1) % TOTAL_CARDS);
      } else {
        goToMember((activeIndexRef.current - 1 + TOTAL_CARDS) % TOTAL_CARDS);
      }
    }
  };

  if (prefersReducedMotion) {
    return (
      <div className="grid gap-6 sm:grid-cols-3">
        {MENTORS.map((mentor) => (
          <article
            key={mentor.id}
            className="relative mx-auto w-full max-w-[280px] overflow-hidden rounded-2xl border border-white/15 bg-[#0e1118] shadow-[0_20px_50px_-15px_rgba(0,0,0,0.8)]"
          >
            <div className="relative aspect-[3/4] w-full overflow-hidden">
              <Image
                src={mentor.imageSrc}
                alt={`${mentor.name} — ${mentor.designation}`}
                fill
                sizes="(max-width: 640px) 280px, 33vw"
                className="object-cover"
                style={{ objectPosition: mentor.objectPosition }}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-[#06080e] via-[#06080e]/85 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-4">
                <h3
                  className="text-base font-bold leading-snug text-white"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {mentor.name}
                </h3>
                <p className="mt-0.5 text-xs font-medium leading-snug text-amber-300">
                  {mentor.designation}
                </p>
                {mentor.additionalDesignation ? (
                  <p className="mt-0.5 text-xs leading-snug text-slate-300">
                    {mentor.additionalDesignation}
                  </p>
                ) : null}
              </div>
            </div>
          </article>
        ))}
      </div>
    );
  }

  return (
    <div
      className="relative mx-auto w-full select-none"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        ref={stageRef}
        className="relative mx-auto w-full overflow-hidden py-5"
      >
        <div className="relative mx-auto h-[320px] w-full sm:h-[375px] lg:h-[425px]">
          {MENTORS.map((mentor, index) => {
            const isActive = activeIndex === index;
            return (
              <article
                key={mentor.id}
                ref={(el) => {
                  cardRefs.current[index] = el;
                }}
                onClick={() => goToMember(index)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    goToMember(index);
                  }
                }}
                tabIndex={0}
                role="button"
                aria-pressed={isActive}
                aria-label={`${mentor.name}, ${mentor.designation}${
                  mentor.additionalDesignation
                    ? `, ${mentor.additionalDesignation}`
                    : ""
                }`}
                className={`absolute left-1/2 top-1/2 w-[210px] cursor-pointer overflow-hidden rounded-2xl border bg-[#0e1118] transition-[border-color,box-shadow] duration-500 focus:outline-none sm:w-[235px] lg:w-[265px] ${
                  isActive
                    ? "border-amber-300/60 shadow-[0_0_38px_-6px_rgba(250,204,21,0.34),0_26px_60px_-15px_rgba(0,0,0,0.92)]"
                    : "border-white/15 shadow-[0_20px_48px_-16px_rgba(0,0,0,0.85)] hover:border-amber-300/40"
                }`}
                style={{ willChange: "transform, opacity" }}
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden">
                  <Image
                    src={mentor.imageSrc}
                    alt={`${mentor.name} — ${mentor.designation}`}
                    fill
                    priority={index === 0}
                    sizes="(max-width: 640px) 210px, (max-width: 1024px) 235px, 265px"
                    className={`object-cover transition-[filter] duration-500 ${
                      isActive ? "brightness-105" : "brightness-75"
                    }`}
                    style={{ objectPosition: mentor.objectPosition }}
                    draggable={false}
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[56%] bg-gradient-to-t from-[#06080e] via-[#06080e]/88 to-transparent" />
                  <div
                    ref={(el) => {
                      textRefs.current[index] = el;
                    }}
                    className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4"
                  >
                    <h3
                      className={`font-bold leading-snug ${
                        isActive
                          ? "text-base text-white sm:text-lg"
                          : "text-sm text-slate-200 sm:text-base"
                      }`}
                      style={{ fontFamily: "var(--font-display)" }}
                    >
                      {mentor.name}
                    </h3>
                    <p className="mt-0.5 text-[11px] font-medium leading-snug text-amber-300 sm:text-xs">
                      {mentor.designation}
                    </p>
                    {mentor.additionalDesignation ? (
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-300 sm:text-xs">
                        {mentor.additionalDesignation}
                      </p>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Minimal pagination indicators */}
      <div
        className="mt-2 flex items-center justify-center gap-2"
        role="tablist"
        aria-label="Select leadership team member"
      >
        {MENTORS.map((mentor, index) => {
          const isActive = activeIndex === index;
          return (
            <button
              key={mentor.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={`Focus ${mentor.name}`}
              onClick={() => goToMember(index)}
              className={`h-2 rounded-full transition-all duration-300 ${
                isActive
                  ? "w-7 bg-amber-300 shadow-[0_0_12px_rgba(250,204,21,0.55)]"
                  : "w-2 bg-white/25 hover:bg-white/45"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
