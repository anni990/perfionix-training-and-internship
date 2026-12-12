import Image from "next/image";
import { Compass, Eye, Linkedin, Mail, Phone, TrendingUp } from "lucide-react";
import { PROGRAM_CONFIG } from "@/config/program";
import { MagneticButton } from "@/components/layout/MagneticButton";
import { MentorshipOrbit } from "@/components/public/MentorshipOrbit";
import { ScrollReveal } from "@/components/public/ScrollReveal";
import { TiltCard } from "@/components/public/TiltCard";

export default function AboutPage() {
  return (
    <div>
      {/* Dark Hero & Mission/Vision */}
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <ScrollReveal className="mx-auto max-w-3xl text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-[#10131c] p-2.5">
            <Image
              src="/images/perfionix-logo.svg"
              alt="Perfionix AI logo"
              width={48}
              height={48}
              className="h-11 w-11 object-contain"
            />
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
            About Perfionix AI
          </p>
          <h1
            className="mt-2 bg-gradient-to-b from-white to-slate-300 bg-clip-text text-3xl font-bold text-transparent sm:text-5xl"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Empowering College Students to Build Real AI
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
            Perfionix AI delivers focused, practical Artificial Intelligence training designed specifically for undergraduate engineering and technology students ready to bridge classroom theory and modern AI engineering.
          </p>
        </ScrollReveal>

        <section className="mt-14 grid gap-6 md:grid-cols-2">
          <TiltCard>
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
              <Compass className="h-5 w-5" strokeWidth={1.6} />
            </div>
            <h2 className="mt-4 text-2xl font-bold text-white">Our Mission</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              To give college students a clear, hands-on pathway into Artificial Intelligence, Machine Learning, and Generative AI—focused on writing real code, building portfolio projects, and gaining industry readiness.
            </p>
          </TiltCard>

          <TiltCard delay={0.08}>
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-slate-100">
              <Eye className="h-5 w-5" strokeWidth={1.6} />
            </div>
            <h2 className="mt-4 text-2xl font-bold text-white">Our Vision</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              To cultivate a new generation of confident AI builders across campuses who can design, evaluate, and ship intelligent systems responsibly.
            </p>
          </TiltCard>
        </section>
      </div>

      {/* Full-Width Light Contrast Band: Why This Training */}
      <section className="w-full bg-[#f4f5f7] py-16 text-slate-950">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <ScrollReveal>
            <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
              <div className="max-w-2xl space-y-3">
                <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/25 px-3 py-1 text-xs font-semibold text-amber-900">
                  <TrendingUp className="h-3.5 w-3.5" />
                  <span>The AI Skills Gap &amp; Opportunity</span>
                </div>
                <h2
                  className="text-2xl font-bold text-slate-950 sm:text-3xl"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Why This Training Matters Now
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                  Traditional college syllabi move slower than modern AI engineering. Employers expect graduates to understand Python data pipelines, machine learning evaluation, neural networks, and Generative AI tools—backed by real GitHub projects. This program closes that gap step by step.
                </p>
              </div>
              <div className="shrink-0">
                <MagneticButton href="/register">Register Now</MagneticButton>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Dark Band: Mentorship Team & Contact Information */}
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <ScrollReveal className="mb-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
            Leadership &amp; Guidance
          </p>
          <h2
            className="mt-2 text-2xl font-bold text-white sm:text-3xl"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Mentorship &amp; Training Team
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-400">
            Guided by founders, academic leadership, and applied AI practitioners committed to building industry-ready talent.
          </p>
        </ScrollReveal>

        <MentorshipOrbit />

        <section className="mt-12">
          <ScrollReveal>
            <div className="glass-panel rounded-2xl p-6 sm:p-8">
              <h2 className="text-xl font-bold text-white">Contact Information</h2>
              <p className="mt-1 text-sm text-slate-300">
                Have questions about the program or eligibility? Reach out directly:
              </p>
              <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-8">
                <a
                  href={PROGRAM_CONFIG.contact.phoneHref}
                  className="inline-flex items-center gap-2.5 text-sm font-medium text-amber-300 hover:underline"
                >
                  <Phone className="h-4 w-4" />
                  <span>Phone / WhatsApp: {PROGRAM_CONFIG.contact.phone}</span>
                </a>
                <a
                  href={PROGRAM_CONFIG.contact.emailHref}
                  className="inline-flex items-center gap-2.5 text-sm font-medium text-amber-300 hover:underline"
                >
                  <Mail className="h-4 w-4" />
                  <span>Email: {PROGRAM_CONFIG.contact.email}</span>
                </a>
                <a
                  href={PROGRAM_CONFIG.contact.linkedinHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 text-sm font-medium text-sky-300 hover:underline"
                >
                  <Linkedin className="h-4 w-4" />
                  <span>LinkedIn: {PROGRAM_CONFIG.contact.linkedinLabel}</span>
                </a>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </div>
    </div>
  );
}
