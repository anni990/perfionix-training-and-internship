import "dotenv/config";
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";

async function main() {
  const email = (process.env.ADMIN_EMAIL || "admin@perfionixai.com").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "ChangeThisStrongPassword123!";

  const passwordHash = await bcrypt.hash(password, 12);

  await db.admin.upsert({
    where: { email },
    update: { password_hash: passwordHash },
    create: {
      email,
      password_hash: passwordHash,
    },
  });

  console.log(`Admin seeded for ${email}`);
}

main()
  .catch((err) => {
    console.error("Error seeding admin:", err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
