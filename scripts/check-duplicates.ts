import "dotenv/config";
import { db } from "../src/lib/db";
import {
  normalizeEmail,
  normalizeMobile,
  normalizeOptionalPlatformUrl,
} from "../src/lib/validation";

interface ConflictGroup {
  field: "mobile" | "email" | "linkedin_url" | "github_url";
  normalizedValue: string;
  students: { id: string; student_name: string; rawValue: string | null }[];
}

async function main() {
  const shouldNormalize = process.argv.includes("--normalize");

  const students = await db.student.findMany({
    select: {
      id: true,
      student_name: true,
      mobile: true,
      email: true,
      linkedin_url: true,
      github_url: true,
    },
    orderBy: { created_at: "asc" },
  });

  console.log(`Scanned ${students.length} existing student record(s).`);

  const maps = {
    mobile: new Map<string, { id: string; student_name: string; rawValue: string | null }[]>(),
    email: new Map<string, { id: string; student_name: string; rawValue: string | null }[]>(),
    linkedin_url: new Map<string, { id: string; student_name: string; rawValue: string | null }[]>(),
    github_url: new Map<string, { id: string; student_name: string; rawValue: string | null }[]>(),
  };

  for (const s of students) {
    const mobile = normalizeMobile(s.mobile);
    if (mobile) {
      const list = maps.mobile.get(mobile) ?? [];
      list.push({ id: s.id, student_name: s.student_name, rawValue: s.mobile });
      maps.mobile.set(mobile, list);
    }

    const email = normalizeEmail(s.email);
    if (email) {
      const list = maps.email.get(email) ?? [];
      list.push({ id: s.id, student_name: s.student_name, rawValue: s.email });
      maps.email.set(email, list);
    }

    const linkedin = normalizeOptionalPlatformUrl(s.linkedin_url ?? "", "linkedin.com");
    if (linkedin) {
      const list = maps.linkedin_url.get(linkedin) ?? [];
      list.push({ id: s.id, student_name: s.student_name, rawValue: s.linkedin_url });
      maps.linkedin_url.set(linkedin, list);
    }

    const github = normalizeOptionalPlatformUrl(s.github_url ?? "", "github.com");
    if (github) {
      const list = maps.github_url.get(github) ?? [];
      list.push({ id: s.id, student_name: s.student_name, rawValue: s.github_url });
      maps.github_url.set(github, list);
    }
  }

  const conflicts: ConflictGroup[] = [];
  (Object.keys(maps) as (keyof typeof maps)[]).forEach((field) => {
    for (const [normalizedValue, list] of maps[field].entries()) {
      if (list.length > 1) {
        conflicts.push({ field, normalizedValue, students: list });
      }
    }
  });

  if (conflicts.length > 0) {
    console.error("\nCONFLICTS DETECTED — no records were modified or deleted:");
    for (const c of conflicts) {
      console.error(`- Field "${c.field}" value "${c.normalizedValue}":`);
      for (const st of c.students) {
        console.error(`    • id=${st.id} (${st.student_name}) raw=${JSON.stringify(st.rawValue)}`);
      }
    }
    process.exit(1);
  }

  console.log("No duplicate mobile, email, LinkedIn, or GitHub conflicts found.");

  if (shouldNormalize) {
    let updatedCount = 0;
    for (const s of students) {
      const mobile = normalizeMobile(s.mobile);
      const email = normalizeEmail(s.email);
      const linkedin_url = normalizeOptionalPlatformUrl(s.linkedin_url ?? "", "linkedin.com");
      const github_url = normalizeOptionalPlatformUrl(s.github_url ?? "", "github.com");

      if (
        mobile !== s.mobile ||
        email !== s.email ||
        linkedin_url !== s.linkedin_url ||
        github_url !== s.github_url
      ) {
        await db.student.update({
          where: { id: s.id },
          data: { mobile, email, linkedin_url, github_url },
        });
        updatedCount++;
      }
    }
    console.log(`Normalized ${updatedCount} existing student record(s) without deleting any data.`);
  }
}

main()
  .catch((err) => {
    console.error("Duplicate check failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
