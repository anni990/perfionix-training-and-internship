import { CheckCircle2, Clock, Laptop, Layers, Wrench } from "lucide-react";
import {
  PROGRAM_CONFIG,
  SAMPLE_CURRICULUM_MODULES,
  TOOLS_AND_TECH,
} from "@/config/program";
import { UnfoldCurriculum } from "@/components/3d/UnfoldCurriculum";
import { MagneticButton } from "@/components/layout/MagneticButton";
import { CourseTrackCarousel } from "@/components/public/CourseTrackCarousel";
import { ScrollReveal } from "@/components/public/ScrollReveal";
import { TiltCard } from "@/components/public/TiltCard";

const OUTCOMES = [
  "Write clean Python pipelines for data cleaning, feature preparation, and visualization.",
  "Train, evaluate, and compare classical Machine Learning models on real datasets.",
  "Understand neural network architectures and build foundational Deep Learning workflows.",
  "Apply Generative AI and prompt engineering patterns inside an end-to-end Capstone project.",
];

export default function ModulesPage() {
  return (
    <div>
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        {/* Header */}
        <ScrollReveal className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
            AI Training Module
          </p>
          <h1
            className="mt-2 bg-gradient-to-b from-white to-slate-300 bg-clip-text text-3xl font-bold text-transparent sm:text-5xl"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Full Training Curriculum
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
            Explore the structured modules, tools, and engineering outcomes you will achieve in the {PROGRAM_CONFIG.title}.
          </p>
        </ScrollReveal>

        {/* Program Overview */}
        <section className="mt-12 grid gap-5 md:grid-cols-3">
          <TiltCard>
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
              <Clock className="h-4 w-4" strokeWidth={1.6} />
            </div>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Duration
            </p>
            <p className="mt-1 text-base font-semibold text-white">
              {PROGRAM_CONFIG.duration}
            </p>
          </TiltCard>

          <TiltCard delay={0.06}>
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
              <Laptop className="h-4 w-4" strokeWidth={1.6} />
            </div>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Mode
            </p>
            <p className="mt-1 text-base font-semibold text-white">
              {PROGRAM_CONFIG.mode}
            </p>
          </TiltCard>

          <TiltCard delay={0.12}>
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
              <Layers className="h-4 w-4" strokeWidth={1.6} />
            </div>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Prerequisites
            </p>
            <p className="mt-1 text-sm font-medium leading-snug text-white">
              {PROGRAM_CONFIG.prerequisites}
            </p>
          </TiltCard>
        </section>

        {/* Explore Courses by Track Carousel */}
        <section className="mt-14">
          <CourseTrackCarousel />
        </section>

        {/* Module-wise Curriculum (Unfold Scroll-Driven Curved Path) */}
        <section className="mt-14">
          <UnfoldCurriculum modules={SAMPLE_CURRICULUM_MODULES} />
        </section>

        {/* Tools & Technologies Covered */}
        <section className="mt-14">
          <ScrollReveal>
            <div className="glass-panel rounded-2xl p-6 sm:p-8">
              <div className="flex items-center gap-2.5">
                <Wrench className="h-5 w-5 text-amber-300" />
                <h2 className="text-xl font-bold text-white sm:text-2xl">
                  Tools &amp; Technologies Covered
                </h2>
              </div>
              <div className="mt-5 flex flex-wrap gap-2.5">
                {TOOLS_AND_TECH.map((tool) => (
                  <span
                    key={tool}
                    className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-1.5 text-sm font-medium text-slate-200"
                  >
                    {tool}
                  </span>
                ))}
              </div>
            </div>
          </ScrollReveal>
        </section>
      </div>

      {/* Full-Width Light Contrast Band: Student Outcomes + CTA */}
      <section className="w-full bg-[#f4f5f7] py-16 text-slate-950">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <ScrollReveal>
            <h2
              className="text-2xl font-bold text-slate-950 sm:text-3xl"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Student Outcomes After Training
            </h2>
            <ul className="mt-6 grid gap-3.5 sm:grid-cols-2">
              {OUTCOMES.map((outcome) => (
                <li
                  key={outcome}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-sm"
                >
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <span>{outcome}</span>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex justify-center sm:justify-start">
              <MagneticButton href="/register">Register Now</MagneticButton>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </div>
  );
}
