export interface TrainingModuleItem {
  number: string;
  title: string;
  summary: string;
  topics: string[];
  imageUrl: string;
  isSamplePlaceholder: boolean;
}

const rawFee = Number(process.env.NEXT_PUBLIC_PROGRAM_FEE_INR ?? "499");
export const PROGRAM_FEE_INR = Number.isFinite(rawFee) && rawFee > 0 ? Math.round(rawFee) : 499;

const LINKEDIN_URL =
  process.env.NEXT_PUBLIC_SOCIAL_LINKEDIN ||
  "https://www.linkedin.com/company/perfionix-ai/";

const DEFAULT_PROGRAM_TITLE =
  "Perfionix AI Internship and Mentorship Program";
const rawProgramTitle = process.env.NEXT_PUBLIC_PROGRAM_TITLE?.trim();
const RESOLVED_PROGRAM_TITLE =
  !rawProgramTitle || rawProgramTitle === "Perfionix AI Training Program"
    ? DEFAULT_PROGRAM_TITLE
    : rawProgramTitle;

export const PROGRAM_CONFIG = {
  brandName: "Perfionix AI",
  title: RESOLVED_PROGRAM_TITLE,
  tagline:
    process.env.NEXT_PUBLIC_PROGRAM_TAGLINE ||
    "Master Applied AI, Machine Learning, and Generative AI through real engineering projects and guided mentorship.",
  feeInr: PROGRAM_FEE_INR,
  feeDisplay: `₹${PROGRAM_FEE_INR.toLocaleString("en-IN")}`,
  duration: process.env.NEXT_PUBLIC_PROGRAM_DURATION || "3-6 months",
  mode: process.env.NEXT_PUBLIC_PROGRAM_MODE || "Remote/Hybrid",
  startDate: process.env.NEXT_PUBLIC_PROGRAM_START_DATE || "[TBD — Start Date]",
  schedule: process.env.NEXT_PUBLIC_PROGRAM_SCHEDULE || "[TBD — Schedule]",
  prerequisites:
    process.env.NEXT_PUBLIC_PROGRAM_PREREQUISITES ||
    "Basic programming familiarity; enthusiasm to build AI systems.",
  eligibility:
    process.env.NEXT_PUBLIC_PROGRAM_ELIGIBILITY ||
    "College students across CSE, IT, ECE, Mechanical & related branches",
  paymentQrUrl:
    process.env.NEXT_PUBLIC_PAYMENT_QR_URL || "/images/payment-qr.jpg",
  contact: {
    phone: "6261330148",
    phoneHref: "tel:6261330148",
    email: "connect@perfionixai.com",
    emailHref: "mailto:connect@perfionixai.com",
    linkedinLabel: "Perfionix AI",
    linkedinHref: LINKEDIN_URL,
  },
  socials: [
    { label: "LinkedIn", href: LINKEDIN_URL },
    { label: "GitHub", href: process.env.NEXT_PUBLIC_SOCIAL_GITHUB || "" },
    { label: "Instagram", href: process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM || "" },
    { label: "X", href: process.env.NEXT_PUBLIC_SOCIAL_X || "" },
  ],
  copyright: `© ${new Date().getFullYear()} Perfionix AI. All rights reserved.`,
};

export const SAMPLE_CURRICULUM_MODULES: TrainingModuleItem[] = [
  {
    number: "01",
    title: "Introduction to AI and Machine Learning",
    summary:
      "Core AI landscape, supervised vs unsupervised learning, and framing real-world engineering problems.",
    topics: ["AI vs ML vs DL", "Problem Formulation", "Model Evaluation Mindset"],
    imageUrl: "/images/modules/module-01.jpg",
    isSamplePlaceholder: true,
  },
  {
    number: "02",
    title: "Python for AI",
    summary:
      "Production Python foundations, vectorized numerical computing, and clean modular code patterns for AI workflows.",
    topics: ["NumPy & Vectorization", "Data Structures", "Modular AI Scripting"],
    imageUrl: "/images/modules/module-02.jpg",
    isSamplePlaceholder: true,
  },
  {
    number: "03",
    title: "Data Handling and Visualization",
    summary:
      "Cleaning messy datasets, exploratory data analysis, feature engineering, and visual storytelling.",
    topics: ["Pandas Pipelines", "Feature Engineering", "Matplotlib & Seaborn"],
    imageUrl: "/images/modules/module-03.jpg",
    isSamplePlaceholder: true,
  },
  {
    number: "04",
    title: "Machine Learning Models",
    summary:
      "Building, tuning, and validating classical ML algorithms for regression, classification, and clustering.",
    topics: ["Scikit-learn Workflows", "Cross-Validation", "Hyperparameter Tuning"],
    imageUrl: "/images/modules/module-04.jpg",
    isSamplePlaceholder: true,
  },
  {
    number: "05",
    title: "Deep Learning and Neural Networks",
    summary:
      "Neural architectures, backpropagation, activation functions, and training deep networks effectively.",
    topics: ["Perceptrons & MLPs", "PyTorch / TensorFlow", "Overfitting Control"],
    imageUrl: "/images/modules/module-05.jpg",
    isSamplePlaceholder: true,
  },
  {
    number: "06",
    title: "Generative AI and Prompt Engineering",
    summary:
      "Modern large language models, structured prompting, retrieval-augmented patterns, and AI app integration.",
    topics: ["LLM Foundations", "Prompt Patterns", "RAG & Tool Use"],
    imageUrl: "/images/modules/module-06.jpg",
    isSamplePlaceholder: true,
  },
  {
    number: "07",
    title: "Mini Project and Capstone",
    summary:
      "End-to-end applied AI build from problem statement to working repository, demo, and portfolio showcase.",
    topics: ["Architecture Design", "Model Integration", "GitHub Portfolio Delivery"],
    imageUrl: "/images/modules/module-07.jpg",
    isSamplePlaceholder: true,
  },
];

export const TOOLS_AND_TECH = [
  "Python",
  "NumPy",
  "Pandas",
  "Scikit-learn",
  "PyTorch",
  "TensorFlow",
  "Jupyter",
  "Large Language Models",
  "Prompt Engineering",
  "Git & GitHub",
];

export const BRANCH_OPTIONS = [
  "AI & DS",
  "AI & ML",
  "CSE",
  "IT",
  "ECE",
  "Other",
] as const;

export const DEFAULT_INTERNSHIP_COURSE = "AI/ML";
export const DEFAULT_INTERNSHIP_COURSE_LABEL =
  "AI/ML (Artificial Intelligence & Machine Learning)";

export const INTERNSHIP_COURSE_OPTIONS: readonly string[] = [
  DEFAULT_INTERNSHIP_COURSE,
];

export const TECHNICAL_SKILL_OPTIONS = [
  "Python",
  "Java",
  "SQL",
  "HTML",
  "ML",
  "C / C++",
  "JavaScript",
  "Data Science",
  "Deep Learning",
  "Git / GitHub",
] as const;
