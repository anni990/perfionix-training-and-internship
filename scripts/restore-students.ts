/**
 * Restores the 15 students lost in the database migration.
 *
 *   npm run restore-students -- --dry   (shows the plan, writes nothing)
 *   npm run restore-students            (writes)
 *
 * - 14 students come from transactions.csv (real Cashfree payments of Rs 499, matched by phone).
 * - Kunal Rahangdale paid by QR, so he gets a MANUAL_QR payment.
 * - Passwords are random. They are written to backups/restored-student-credentials.csv (git-ignored).
 * - Safe to re-run: students whose email already exists are skipped.
 * - DATABASE_URL is read from .env only.
 */
import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { approvePaymentAndAllocateSeatTx, CASHFREE_AUTO_VERIFIED_BY } from "../src/lib/payment-approval";
import { DEFAULT_MAX_REGISTRATION_LIMIT } from "../src/lib/registration-cycles";

const COLLEGE = "Priyadarshini College of Engineering";
const BRANCH = "Artificial Intelligence and Data Science";
const COURSE = "AI/ML";
const ACADEMIC_YEAR = "2027";
const FEE = 499;
const CSV_PATH = path.resolve(__dirname, "..", "transactions.csv");
const ROSTER_PATH = path.resolve(__dirname, "..", "backups", "restore-roster.json"); // git-ignored: holds student personal data
const OUT_PATH = path.resolve(__dirname, "..", "backups", "restored-student-credentials.csv");

interface Roster {
  name: string;
  mobile: string;
  email: string;
  channel: "CASHFREE" | "MANUAL_QR";
}

const ROSTER: Roster[] = JSON.parse(fs.readFileSync(ROSTER_PATH, "utf8"));

interface CashfreeRow {
  paidAt: Date;
  merchantOrderId: string;
  cfPaymentId: string;
  phone: string;
  mode: string;
}

/** Reads the dashboard export. Keeps only successful Rs 499 rows (the Rs 1 rows are test payments). */
function readTransactions(): Map<string, CashfreeRow> {
  const lines = fs.readFileSync(CSV_PATH, "utf8").split(/\r?\n/).filter(Boolean);
  const header = lines[0].split(",");
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`transactions.csv has no "${name}" column.`);
    return i;
  };
  const [time, orderId, ref, phone, mode, status, amount] = [
    "Transaction Time",
    "Order Id",
    "Reference Id",
    "Customer Phone",
    "Payment Mode",
    "Transaction Status",
    "Transaction Amount",
  ].map(col);

  const byPhone = new Map<string, CashfreeRow>();
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    if (cells[status] !== "SUCCESS" || Number(cells[amount]) !== FEE) continue;
    const digits = cells[phone].replace(/\D/g, "").slice(-10);
    // The dashboard shows India time.
    const paidAt = new Date(`${cells[time].replace(" ", "T")}+05:30`);
    byPhone.set(digits, {
      paidAt,
      merchantOrderId: cells[orderId],
      cfPaymentId: cells[ref],
      phone: digits,
      mode: cells[mode],
    });
  }
  return byPhone;
}

function generatePassword(): string {
  const pick = (chars: string) => chars[crypto.randomInt(chars.length)];
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$%&!";
  const chars = [pick(upper), pick(upper), pick(lower), pick(lower), pick(lower), pick(lower), pick(digits), pick(digits), pick(digits), pick(symbols)];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

async function main() {
  const dry = process.argv.includes("--dry");
  const transactions = readTransactions();

  // Cashfree students in payment order, then the QR student.
  const plan = ROSTER.map((entry) => ({ entry, tx: transactions.get(entry.mobile) ?? null }));
  for (const { entry, tx } of plan) {
    if (entry.channel === "CASHFREE" && !tx) throw new Error(`No Rs ${FEE} Cashfree payment in the CSV for ${entry.name} (${entry.mobile}).`);
  }
  plan.sort((a, b) => {
    if (!a.tx || !b.tx) return a.tx ? -1 : b.tx ? 1 : 0; // QR student last
    return a.tx.paidAt.getTime() - b.tx.paidAt.getTime();
  });

  console.log(`${dry ? "DRY RUN - nothing will be written\n" : ""}Students to restore: ${plan.length}`);
  for (const { entry, tx } of plan) {
    console.log(
      `  ${entry.name.padEnd(20)} ${entry.mobile}  ${entry.channel.padEnd(9)} ${tx ? `${tx.merchantOrderId}  ${tx.paidAt.toISOString()}` : "(QR payment)"}`
    );
  }
  if (dry) return;

  let cycle = await db.registrationCycle.findFirst({ orderBy: { cycle_number: "desc" } });
  if (!cycle) {
    cycle = await db.registrationCycle.create({
      data: { cycle_number: 1, name: "Batch 01", max_limit: DEFAULT_MAX_REGISTRATION_LIMIT, is_open: true, manually_closed: false },
    });
    console.log(`\nCreated ${cycle.name} with ${cycle.max_limit} seats.`);
  } else if (cycle.max_limit < DEFAULT_MAX_REGISTRATION_LIMIT) {
    cycle = await db.registrationCycle.update({ where: { id: cycle.id }, data: { max_limit: DEFAULT_MAX_REGISTRATION_LIMIT } });
    console.log(`\nRaised ${cycle.name} to ${cycle.max_limit} seats.`);
  }
  const cycleId = cycle.id;
  const adminEmail = (process.env.ADMIN_EMAIL || "admin").trim().toLowerCase();

  const credentials: string[] = ["name,email,mobile,registration_id,password"];
  let created = 0;
  let skipped = 0;

  for (const { entry, tx } of plan) {
    const existing = await db.student.findFirst({
      where: { OR: [{ email: entry.email }, { mobile: entry.mobile }] },
      select: { id: true, email: true },
    });
    if (existing) {
      console.log(`SKIP  ${entry.name}: already exists (${existing.email})`);
      skipped++;
      continue;
    }

    const password = generatePassword();
    const passwordHash = await bcrypt.hash(password, 12);
    const when = tx?.paidAt ?? new Date();

    const result = await db.$transaction(async (t) => {
      const student = await t.student.create({
        data: {
          student_name: entry.name,
          college_name: COLLEGE,
          branch: BRANCH,
          academic_year: ACADEMIC_YEAR,
          internship_course: COURSE,
          password_hash: passwordHash,
          mobile: entry.mobile,
          email: entry.email,
          technical_skills: [],
          registration_status: "Pending",
          cycle_id: cycleId,
          created_at: when,
        },
      });

      const isCashfree = entry.channel === "CASHFREE" && tx;
      const payment = await t.payment.create({
        data: isCashfree
          ? {
              student_id: student.id,
              payment_channel: "CASHFREE",
              cashfree_order_id: tx.merchantOrderId,
              cashfree_payment_id: tx.cfPaymentId,
              amount: FEE,
              currency: "INR",
              status: "Success",
              verification_status: "PENDING",
              is_test_payment: false,
              payment_method: tx.mode.toLowerCase(),
              created_at: when,
              completed_at: when,
            }
          : {
              student_id: student.id,
              payment_channel: "MANUAL_QR",
              payment_method: "MANUAL_QR",
              amount: FEE,
              currency: "INR",
              status: "PENDING_VERIFICATION",
              verification_status: "PENDING",
              is_test_payment: false,
              created_at: when,
            },
      });

      const approval = await approvePaymentAndAllocateSeatTx(t, {
        paymentId: payment.id,
        studentId: student.id,
        studentName: student.student_name,
        studentEmail: student.email,
        courseName: COURSE,
        amount: FEE,
        isTestPayment: false,
        paymentChannel: isCashfree ? "CASHFREE" : "MANUAL_QR",
        hasScreenshot: false,
        existingPaymentStatus: payment.status,
        existingCompletedAt: isCashfree ? when : null,
        previousVerificationStatus: "PENDING",
        verifiedBy: isCashfree ? CASHFREE_AUTO_VERIFIED_BY : adminEmail,
        approvalReason: "Restored after database migration",
        cycleId,
        allowCapacityOverflow: true,
        now: when,
      });
      return approval.student;
    });

    credentials.push([entry.name, entry.email, entry.mobile, result.registration_id ?? "", password].join(","));
    console.log(`OK    ${entry.name} -> ${result.registration_id}`);
    created++;
  }

  if (created > 0) {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    // New file per run so a second run never overwrites passwords that were already handed out.
    const out = fs.existsSync(OUT_PATH) ? OUT_PATH.replace(".csv", `-${Date.now()}.csv`) : OUT_PATH;
    fs.writeFileSync(out, credentials.join("\n") + "\n");
    console.log(`\nPasswords saved to ${out}`);
  }
  console.log(`\nDone. Created ${created}, skipped ${skipped}.`);
}

main()
  .catch((err) => {
    console.error("Restore failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
