import Image from "next/image";
import Link from "next/link";
import {
  Briefcase,
  CheckCircle2,
  Clock,
  Cpu,
  FolderGit2,
  GraduationCap,
  Laptop,
  Sparkles,
  Users,
} from "lucide-react";
import { PROGRAM_CONFIG } from "@/config/program";
import { MagneticButton } from "@/components/layout/MagneticButton";
import { ScrollReveal } from "@/components/public/ScrollReveal";
import { TiltCard } from "@/components/public/TiltCard";

const LEARNING_POINTS = [
  {
    title: "Python & Data Foundations",
    description:
      "Write clean Python for numerical computation, data preparation, and exploratory visualization.",
  },
  {
    title: "Classical Machine Learning Models",
    description:
      "Train, evaluate, and tune supervised and unsupervised ML pipelines on real datasets.",
  },
  {
    title: "Deep Learning & Neural Networks",
    description:
      "Understand how neural networks learn and implement modern deep learning architectures.",
  },
  {
    title: "Generative AI & Prompt Engineering",
    description:
      "Design effective LLM workflows, structured prompts, and an applied AI capstone project.",
  },
];

export default function HomePage() {
  return (
    <div className="overflow-x-hidden">
      {/* DARK BAND 1: Hero Section with glowing 3D horizon orb below */}
      <section className="relative flex min-h-[82vh] flex-col items-center justify-start px-4 pt-14 pb-16 text-center sm:px-6 sm:pt-20">
        <div className="mx-auto max-w-4xl space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-4 py-1.5 text-xs font-medium text-amber-200 backdrop-blur-md">
            <Image
              src="/images/perfionix-logo.svg"
              alt="Perfionix AI"
              width={18}
              height={18}
              className="h-4 w-4 object-contain"
            />
            <span>Perfionix AI · Applied Student Program</span>
          </div>

          <h1
            className="mx-auto max-w-4xl bg-gradient-to-b from-white via-slate-100 to-slate-400 bg-clip-text pt-[0.04em] pb-[0.18em] text-center text-[clamp(1.85rem,4.6vw,3.55rem)] font-bold leading-[1.2] tracking-tight text-transparent"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {PROGRAM_CONFIG.title}
          </h1>

          <p className="mx-auto max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
            {PROGRAM_CONFIG.tagline}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
            <MagneticButton href="/register">Register Now</MagneticButton>
            <Link
              href="/modules"
              data-cursor-label="View"
              className="rounded-full border border-white/15 bg-[#12151f]/80 px-6 py-3.5 text-sm font-medium text-slate-200 backdrop-blur-md transition hover:border-amber-300/50 hover:text-amber-200 sm:text-base"
            >
              Explore Curriculum
            </Link>
          </div>
        </div>

        {/* Breathing room framing the glowing 3D orb horizon */}
        <div className="mt-32 flex items-center gap-2 rounded-full border border-white/10 bg-[#0d0f16]/80 px-4 py-1.5 text-xs text-slate-400 backdrop-blur-md sm:mt-44">
          <Sparkles className="h-3.5 w-3.5 text-amber-300" />
          <span>Scroll to explore highlights &amp; curriculum</span>
        </div>
      </section>

      {/* DARK BAND 1 (cont.): Program Highlights directly beneath the orb horizon */}
      <section className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6">
        <ScrollReveal className="mb-12 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
            Program Overview
          </p>
          <h2
            className="mt-2 text-3xl font-bold text-white sm:text-4xl"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Program Highlights
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-slate-400 sm:text-base">
            Key cohort details structured for college engineering and technology students.
          </p>
        </ScrollReveal>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <TiltCard delay={0}>
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
                <Clock className="h-[18px] w-[18px]" strokeWidth={1.6} />
              </div>
              <span className="font-mono text-[11px] tracking-widest text-slate-500">01</span>
            </div>
            <h3 className="mt-5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Duration
            </h3>
            <p className="mt-1.5 text-lg font-semibold text-white">
              {PROGRAM_CONFIG.duration}
            </p>
          </TiltCard>

          <TiltCard delay={0.06}>
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
                <Laptop className="h-[18px] w-[18px]" strokeWidth={1.6} />
              </div>
              <span className="font-mono text-[11px] tracking-widest text-slate-500">02</span>
            </div>
            <h3 className="mt-5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Mode
            </h3>
            <p className="mt-1.5 text-lg font-semibold text-white">
              {PROGRAM_CONFIG.mode}
            </p>
          </TiltCard>

          <TiltCard delay={0.12}>
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
                <GraduationCap className="h-[18px] w-[18px]" strokeWidth={1.6} />
              </div>
              <span className="font-mono text-[11px] tracking-widest text-slate-500">03</span>
            </div>
            <h3 className="mt-5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Who Can Join
            </h3>
            <p className="mt-1.5 text-sm font-medium leading-snug text-white">
              {PROGRAM_CONFIG.eligibility}
            </p>
          </TiltCard>
        </div>
      </section>

      {/* FULL-WIDTH LIGHT BAND 2 (Reference Image contrast band): What Students Will Learn */}
      <section className="relative z-10 w-full bg-[#f4f5f7] py-20 text-slate-950">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <ScrollReveal>
            <div className="grid items-center gap-12 lg:grid-cols-12">
              {/* Left Column: Heading, 4 Key Learning Points, Pill CTA */}
              <div className="space-y-6 lg:col-span-6">
                <span className="inline-block rounded-full bg-amber-400/25 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-amber-900">
                  Curriculum Focus
                </span>
                <h2
                  className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  What Students Will Learn
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                  A structured progression taking you from Python fundamentals to modern neural networks and Generative AI engineering.
                </p>

                <ul className="space-y-4">
                  {LEARNING_POINTS.map((point) => (
                    <li key={point.title} className="flex items-start gap-3">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                          {point.title}
                        </h3>
                        <p className="text-sm text-slate-600">{point.description}</p>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="pt-2">
                  <Link
                    href="/modules"
                    data-cursor-label="View"
                    className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 shadow-md transition hover:brightness-105"
                  >
                    <Cpu className="h-4 w-4" />
                    <span>Explore Full Modules</span>
                  </Link>
                </div>
              </div>

              {/* Right Column: Framed Dark Visual Showcase Card (Reference style) */}
              <div className="lg:col-span-6">
                <div className="relative overflow-hidden rounded-3xl border border-slate-900/15 bg-gradient-to-br from-[#0e1017] via-[#131722] to-[#090a0f] p-7 text-white shadow-2xl sm:p-9">
                  <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-amber-400/15 blur-3xl" />
                  <div className="pointer-events-none absolute -bottom-12 -left-12 h-44 w-44 rounded-full bg-cyan-400/15 blur-3xl" />

                  <div className="relative flex items-center justify-between border-b border-white/10 pb-5">
                    <div className="flex items-center gap-3">
                      <Image
                        src="/images/perfionix-logo.svg"
                        alt="Perfionix AI"
                        width={36}
                        height={36}
                        className="h-9 w-9 object-contain"
                      />
                      <div>
                        <p className="text-sm font-bold text-white">Applied AI Track</p>
                        <p className="text-xs text-slate-400">7 Progressive Modules</p>
                      </div>
                    </div>
                    <span className="rounded-full border border-amber-300/30 bg-amber-400/10 px-3 py-1 text-[11px] font-semibold text-amber-300">
                      Hands-On
                    </span>
                  </div>

                  <div className="relative mt-6 space-y-3">
                    {LEARNING_POINTS.map((step, i) => (
                      <div
                        key={step.title}
                        className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400/15 text-xs font-bold text-amber-300">
                            0{i + 1}
                          </span>
                          <span className="text-sm font-medium text-slate-100">
                            {step.title}
                          </span>
                        </div>
                        <span className="text-xs text-cyan-300">Core</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* DARK BAND 3 (Reference Image Learning Paths spotlight style): Program Benefits */}
      <section className="relative z-10 w-full bg-[#090a0f]/85 py-20 backdrop-blur-sm">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <ScrollReveal className="mb-12 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
              Why Join Perfionix AI
            </p>
            <h2
              className="mt-2 text-3xl font-bold text-white sm:text-4xl"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Key Student Benefits
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-slate-400 sm:text-base">
              Built around practical output, direct mentorship, and portfolio credibility.
            </p>
          </ScrollReveal>

          <div className="grid gap-6 md:grid-cols-3">
            <TiltCard delay={0}>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
                  <FolderGit2 className="h-5 w-5" strokeWidth={1.6} />
                </div>
                <span className="font-mono text-[11px] tracking-widest text-slate-500">01</span>
              </div>
              <h3 className="mt-5 text-xl font-semibold text-white">
                Hands-on Projects
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Build practical machine learning and Generative AI applications instead of memorizing isolated theory.
              </p>
            </TiltCard>

            <TiltCard delay={0.08}>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
                  <Users className="h-5 w-5" strokeWidth={1.6} />
                </div>
                <span className="font-mono text-[11px] tracking-widest text-slate-500">02</span>
              </div>
              <h3 className="mt-5 text-xl font-semibold text-white">
                Guided Mentorship
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Learn directly with structured feedback, debugging support, and clear engineering best practices.
              </p>
            </TiltCard>

            <TiltCard delay={0.16}>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
                  <Briefcase className="h-5 w-5" strokeWidth={1.6} />
                </div>
                <span className="font-mono text-[11px] tracking-widest text-slate-500">03</span>
              </div>
              <h3 className="mt-5 text-xl font-semibold text-white">
                GitHub-Ready Portfolio
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Graduate with documented AI capstone repositories you can showcase to internship and placement recruiters.
              </p>
            </TiltCard>
          </div>
        </div>
      </section>

      {/* FULL-WIDTH LIGHT BAND 4: Second Call to Action */}
      <section className="relative z-10 w-full bg-[#f4f5f7] py-20 text-slate-950">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
          <ScrollReveal>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700">
              Enroll Today
            </p>
            <h2
              className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Ready to Start Your AI Engineering Journey?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-slate-600 sm:text-base">
              Complete your student profile, scan the payment QR code, and upload your payment success screenshot to reserve your seat.
            </p>
            <div className="mt-8 flex justify-center">
              <MagneticButton href="/register">Register Now</MagneticButton>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </div>
  );
}
