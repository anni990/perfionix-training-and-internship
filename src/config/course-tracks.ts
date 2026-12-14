export type CourseTrackAccent = "indigo" | "teal" | "blue";

export interface CourseTrackItem {
  id: string;
  title: string;
  moduleCountLabel: string;
  description: string;
  modules: string[];
  tags: string[];
  accent: CourseTrackAccent;
}

export const COURSE_TRACKS: CourseTrackItem[] = [
  {
    id: "ai-ml",
    title: "AI/ML",
    moduleCountLabel: "05 Modules",
    description:
      "Learn artificial intelligence and machine learning through practical programming and real-world applications.",
    modules: [
      "Python",
      "Machine Learning (ML)",
      "Deep Learning (DL)",
      "Natural Language Processing (NLP)",
      "Generative AI (Gen AI)",
    ],
    tags: ["Python", "ML", "DL", "NLP", "Gen AI"],
    accent: "indigo",
  },
  {
    id: "data-analytics",
    title: "Data Analytics",
    moduleCountLabel: "03 Modules",
    description:
      "Transform raw data into meaningful business insights and interactive dashboards.",
    modules: [
      "SQL for Business Analytics",
      "Interactive Dashboards in Power BI",
      "Product and Growth Metrics",
    ],
    tags: ["SQL", "Power BI", "Business Analytics"],
    accent: "teal",
  },
  {
    id: "data-science",
    title: "Data Science",
    moduleCountLabel: "03 Modules",
    description:
      "Develop practical skills in statistical analysis, predictive modelling, and data-driven experimentation.",
    modules: [
      "Python and Statistical Inference",
      "Predictive Modelling with Scikit-learn",
      "Experimentation and Causal Impact",
    ],
    tags: ["Python", "Scikit-learn", "Statistics"],
    accent: "blue",
  },
];
