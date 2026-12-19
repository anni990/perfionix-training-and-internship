import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { MongoClient, type AnyBulkWriteOperation, type Db } from "mongodb";

type Mode = "backup" | "dry-run" | "migrate" | "verify";

const args = new Set(process.argv.slice(2));
const mode: Mode = args.has("--backup-only")
  ? "backup"
  : args.has("--dry-run")
    ? "dry-run"
    : args.has("--verify")
      ? "verify"
      : args.has("--migrate")
        ? "migrate"
        : "dry-run";

const BATCH_SIZE = 200;

const SOURCE_POSTGRES_URL =
  process.env.SOURCE_POSTGRES_URL || process.env.DATABASE_URL || "";
const TARGET_MONGO_URL =
  process.env.TARGET_MONGO_URL || "mongodb://localhost:27017";
const TARGET_MONGO_DB = process.env.TARGET_MONGO_DB || "perfionix_ai";

if (!SOURCE_POSTGRES_URL || !SOURCE_POSTGRES_URL.startsWith("postgres")) {
  console.error(
    "ERROR: SOURCE_POSTGRES_URL (or DATABASE_URL pointing to PostgreSQL) is required."
  );
  process.exit(1);
}

const pg = new PrismaClient({
  datasources: {
    db: { url: SOURCE_POSTGRES_URL },
  },
});

interface CollectionSpec {
  name: string;
  fetchBatch: (skip: number, take: number) => Promise<Record<string, unknown>[]>;
  count: () => Promise<number>;
  transform: (row: Record<string, unknown>) => Record<string, unknown>;
}

function toFixedNumber(val: unknown): number {
  if (val === null || val === undefined) return 0;
  const num = Number(val);
  return Math.round(num * 100) / 100;
}

function mapDocWithId(row: Record<string, unknown>): Record<string, unknown> {
  const { id, ...rest } = row;
  return { _id: id, id, ...rest };
}

const COLLECTIONS: CollectionSpec[] = [
  {
    name: "RegistrationCycle",
    count: () => pg.registrationCycle.count(),
    fetchBatch: (skip, take) =>
      pg.registrationCycle.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "Student",
    count: () => pg.student.count(),
    fetchBatch: (skip, take) =>
      pg.student.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "PendingRegistrationCheckout",
    count: () => pg.pendingRegistrationCheckout.count(),
    fetchBatch: (skip, take) =>
      pg.pendingRegistrationCheckout.findMany({
        skip,
        take,
        orderBy: { id: "asc" },
      }),
    transform: mapDocWithId,
  },
  {
    name: "PendingCashfreeOrder",
    count: () => pg.pendingCashfreeOrder.count(),
    fetchBatch: (skip, take) =>
      pg.pendingCashfreeOrder.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: (row) => ({
      ...mapDocWithId(row),
      amount: toFixedNumber(row.amount),
    }),
  },
  {
    name: "Payment",
    count: () => pg.payment.count(),
    fetchBatch: (skip, take) =>
      pg.payment.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: (row) => ({
      ...mapDocWithId(row),
      amount: toFixedNumber(row.amount),
    }),
  },
  {
    name: "StudentSession",
    count: () => pg.studentSession.count(),
    fetchBatch: (skip, take) =>
      pg.studentSession.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "PaymentVerificationLog",
    count: () => pg.paymentVerificationLog.count(),
    fetchBatch: (skip, take) =>
      pg.paymentVerificationLog.findMany({
        skip,
        take,
        orderBy: { id: "asc" },
      }),
    transform: mapDocWithId,
  },
  {
    name: "TrainingModule",
    count: () => pg.trainingModule.count(),
    fetchBatch: (skip, take) =>
      pg.trainingModule.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "Assignment",
    count: () => pg.assignment.count(),
    fetchBatch: (skip, take) =>
      pg.assignment.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "AssignmentAttachment",
    count: () => pg.assignmentAttachment.count(),
    fetchBatch: (skip, take) =>
      pg.assignmentAttachment.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "AssignmentSubmission",
    count: () => pg.assignmentSubmission.count(),
    fetchBatch: (skip, take) =>
      pg.assignmentSubmission.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "MentorDoubt",
    count: () => pg.mentorDoubt.count(),
    fetchBatch: (skip, take) =>
      pg.mentorDoubt.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "DoubtReply",
    count: () => pg.doubtReply.count(),
    fetchBatch: (skip, take) =>
      pg.doubtReply.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "TrainingMeeting",
    count: () => pg.trainingMeeting.count(),
    fetchBatch: (skip, take) =>
      pg.trainingMeeting.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "NotificationEvent",
    count: () => pg.notificationEvent.count(),
    fetchBatch: (skip, take) =>
      pg.notificationEvent.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "Admin",
    count: () => pg.admin.count(),
    fetchBatch: (skip, take) =>
      pg.admin.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "PaymentGatewaySettings",
    count: () => pg.paymentGatewaySettings.count(),
    fetchBatch: (skip, take) =>
      pg.paymentGatewaySettings.findMany({
        skip,
        take,
        orderBy: { id: "asc" },
      }),
    transform: (row) => ({
      _id: row.id,
      id: row.id,
      active_payment_gateway: row.activePaymentGateway,
      tasks_coming_soon_mode: Boolean(row.tasksComingSoonMode),
      config_version: Number(row.configVersion ?? 1),
      updated_by: row.updatedBy ?? null,
      created_at: row.createdAt,
      updated_at: row.updatedAt,
    }),
  },
  {
    name: "StudentNotification",
    count: () => pg.studentNotification.count(),
    fetchBatch: (skip, take) =>
      pg.studentNotification.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
  {
    name: "RegistrationIdSequence",
    count: () => pg.registrationIdSequence.count(),
    fetchBatch: (skip, take) =>
      pg.registrationIdSequence.findMany({
        skip,
        take,
        orderBy: { id: "asc" },
      }),
    transform: mapDocWithId,
  },
  {
    name: "StudentRegistrationIdMapping",
    count: () => pg.studentRegistrationIdMapping.count(),
    fetchBatch: (skip, take) =>
      pg.studentRegistrationIdMapping.findMany({
        skip,
        take,
        orderBy: { id: "asc" },
      }),
    transform: mapDocWithId,
  },
  {
    name: "StudentContactVerification",
    count: () => pg.studentContactVerification.count(),
    fetchBatch: (skip, take) =>
      pg.studentContactVerification.findMany({
        skip,
        take,
        orderBy: { id: "asc" },
      }),
    transform: mapDocWithId,
  },
  {
    name: "AdminNotification",
    count: () => pg.adminNotification.count(),
    fetchBatch: (skip, take) =>
      pg.adminNotification.findMany({ skip, take, orderBy: { id: "asc" } }),
    transform: mapDocWithId,
  },
];

async function createBackup(): Promise<string> {
  const backupsDir = path.join(process.cwd(), "backups");
  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(backupsDir, `neon-pg-backup-${stamp}.json`);

  const tables: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  const checksums: Record<string, string> = {};

  for (const spec of COLLECTIONS) {
    const total = await spec.count();
    const rows: unknown[] = [];
    for (let skip = 0; skip < total; skip += BATCH_SIZE) {
      const batch = await spec.fetchBatch(skip, BATCH_SIZE);
      rows.push(...batch.map((r) => spec.transform(r)));
    }
    tables[spec.name] = rows;
    counts[spec.name] = rows.length;
    checksums[spec.name] = crypto
      .createHash("sha256")
      .update(JSON.stringify(rows))
      .digest("hex");
  }

  const payload = {
    createdAt: new Date().toISOString(),
    source: "neon-postgresql",
    counts,
    checksums,
    tables,
  };

  fs.writeFileSync(backupPath, JSON.stringify(payload, null, 2), "utf8");

  // Verify backup file is readable and valid JSON with matching counts & checksums
  const parsed = JSON.parse(fs.readFileSync(backupPath, "utf8")) as typeof payload;
  for (const spec of COLLECTIONS) {
    const actualRows = parsed.tables[spec.name] ?? [];
    const actualHash = crypto
      .createHash("sha256")
      .update(JSON.stringify(actualRows))
      .digest("hex");
    if (
      actualRows.length !== parsed.counts[spec.name] ||
      actualHash !== parsed.checksums[spec.name]
    ) {
      throw new Error(`Backup verification failed for table ${spec.name}`);
    }
  }

  console.log(`BACKUP_VERIFIED: ${backupPath}`);
  console.log("BACKUP_COUNTS:", JSON.stringify(counts));
  return backupPath;
}

async function ensureMongoIndexes(db: Db): Promise<void> {
  const nullableStringUnique = (field: string) => ({
    unique: true,
    partialFilterExpression: { [field]: { $type: "string" } },
  });

  await db.collection("RegistrationCycle").createIndexes([
    { key: { cycle_number: 1 }, unique: true },
    { key: { is_open: 1 } },
  ]);

  await db.collection("Student").createIndexes([
    { key: { registration_id: 1 }, ...nullableStringUnique("registration_id") },
    { key: { mobile: 1 }, unique: true },
    { key: { email: 1 }, unique: true },
    { key: { linkedin_url: 1 }, ...nullableStringUnique("linkedin_url") },
    { key: { github_url: 1 }, ...nullableStringUnique("github_url") },
    { key: { cycle_id: 1 } },
    { key: { cycle_id: 1, registration_status: 1, seat_reserved_until: 1 } },
  ]);

  await db.collection("PendingRegistrationCheckout").createIndexes([
    {
      key: { materialized_student_id: 1 },
      ...nullableStringUnique("materialized_student_id"),
    },
    { key: { email: 1 } },
    { key: { mobile: 1 } },
    { key: { status: 1, expires_at: 1 } },
    { key: { cycle_id: 1, seat_reserved_until: 1 } },
  ]);

  await db.collection("PendingCashfreeOrder").createIndexes([
    { key: { cashfree_order_id: 1 }, unique: true },
    {
      key: { cashfree_payment_id: 1 },
      ...nullableStringUnique("cashfree_payment_id"),
    },
    { key: { checkout_id: 1 } },
    { key: { status: 1 } },
  ]);

  await db.collection("Payment").createIndexes([
    {
      key: { cashfree_order_id: 1 },
      ...nullableStringUnique("cashfree_order_id"),
    },
    {
      key: { cashfree_payment_id: 1 },
      ...nullableStringUnique("cashfree_payment_id"),
    },
    { key: { upi_utr: 1 }, ...nullableStringUnique("upi_utr") },
    { key: { status: 1 } },
    { key: { verification_status: 1 } },
    { key: { payment_channel: 1 } },
    { key: { reconciliation_required: 1 } },
    { key: { student_id: 1 } },
    { key: { created_at: 1 } },
    { key: { uploaded_at: 1 } },
  ]);

  await db.collection("StudentSession").createIndexes([
    { key: { token_hash: 1 }, unique: true },
    { key: { student_id: 1 } },
    { key: { expires_at: 1 } },
  ]);

  await db.collection("PaymentVerificationLog").createIndexes([
    { key: { payment_id: 1, created_at: 1 } },
    { key: { student_id: 1, created_at: 1 } },
  ]);

  await db.collection("TrainingModule").createIndexes([
    { key: { name: 1 }, unique: true },
    { key: { sort_order: 1 } },
  ]);

  await db.collection("Assignment").createIndexes([
    {
      key: { client_request_id: 1 },
      ...nullableStringUnique("client_request_id"),
    },
    { key: { cycle_id: 1, is_published: 1 } },
    { key: { is_archived: 1, is_published: 1, published_at: 1 } },
    { key: { module_id: 1 } },
    { key: { deadline: 1 } },
  ]);

  await db.collection("AssignmentAttachment").createIndexes([
    { key: { assignment_id: 1, sort_order: 1 } },
    { key: { assignment_id: 1, created_at: 1 } },
  ]);

  await db.collection("AssignmentSubmission").createIndexes([
    { key: { assignment_id: 1, student_id: 1 }, unique: true },
    { key: { student_id: 1 } },
    { key: { status: 1 } },
    { key: { submitted_at: 1 } },
  ]);

  await db.collection("MentorDoubt").createIndexes([
    { key: { student_id: 1, status: 1 } },
    { key: { cycle_id: 1, status: 1 } },
    { key: { created_at: 1 } },
  ]);

  await db.collection("DoubtReply").createIndexes([
    { key: { doubt_id: 1, created_at: 1 } },
  ]);

  await db.collection("TrainingMeeting").createIndexes([
    {
      key: { client_request_id: 1 },
      ...nullableStringUnique("client_request_id"),
    },
    { key: { cycle_id: 1, starts_at: 1 } },
    { key: { module_id: 1 } },
    { key: { is_active: 1, starts_at: 1 } },
  ]);

  await db.collection("NotificationEvent").createIndexes([
    { key: { student_id: 1, created_at: 1 } },
    { key: { event_type: 1, status: 1 } },
  ]);

  await db.collection("Admin").createIndexes([{ key: { email: 1 }, unique: true }]);

  await db.collection("StudentNotification").createIndexes([
    { key: { idempotency_key: 1 }, unique: true },
    { key: { student_id: 1, is_read: 1, created_at: 1 } },
    { key: { student_id: 1, created_at: 1 } },
    { key: { assignment_id: 1 } },
    { key: { meeting_id: 1 } },
    { key: { doubt_id: 1 } },
  ]);

  await db.collection("StudentRegistrationIdMapping").createIndexes([
    { key: { student_id: 1 }, unique: true },
    { key: { new_registration_id: 1 }, unique: true },
    { key: { old_registration_id: 1 } },
  ]);

  await db.collection("StudentContactVerification").createIndexes([
    { key: { student_id: 1, target_type: 1, created_at: 1 } },
  ]);

  await db.collection("AdminNotification").createIndexes([
    { key: { idempotency_key: 1 }, unique: true },
    { key: { is_read: 1, created_at: 1 } },
    { key: { created_at: 1 } },
    { key: { submission_id: 1 } },
  ]);
}

async function runDryRunOrMigrate(db: Db, executeWrite: boolean) {
  let totalPg = 0;
  let totalMigrated = 0;
  let totalFailed = 0;
  const summary: Array<{
    collection: string;
    pgCount: number;
    processed: number;
    failed: number;
  }> = [];

  if (executeWrite) {
    await ensureMongoIndexes(db);
  }

  for (const spec of COLLECTIONS) {
    const pgCount = await spec.count();
    totalPg += pgCount;
    let processed = 0;
    let failed = 0;

    for (let skip = 0; skip < pgCount; skip += BATCH_SIZE) {
      const batch = await spec.fetchBatch(skip, BATCH_SIZE);
      const docs = batch.map((row) => spec.transform(row));

      if (executeWrite && docs.length > 0) {
        const ops: AnyBulkWriteOperation<Record<string, unknown>>[] = docs.map(
          (doc) => ({
            replaceOne: {
              filter: { _id: doc._id } as never,
              replacement: doc,
              upsert: true,
            },
          })
        );
        try {
          await db.collection(spec.name).bulkWrite(ops, { ordered: false });
          processed += docs.length;
        } catch (err) {
          failed += docs.length;
          console.error(`Batch error in ${spec.name}:`, err);
        }
      } else {
        processed += docs.length;
      }
    }

    totalMigrated += processed;
    totalFailed += failed;
    summary.push({ collection: spec.name, pgCount, processed, failed });
  }

  console.log(
    executeWrite ? "MIGRATION_SUMMARY:" : "DRY_RUN_SUMMARY:",
    JSON.stringify(summary)
  );
  console.log(
    `TOTALS: pg=${totalPg} processed=${totalMigrated} failed=${totalFailed}`
  );
  if (totalFailed > 0) {
    process.exitCode = 1;
  }
}

async function verifyMigration(db: Db) {
  const comparison: Array<{
    collection: string;
    pgCount: number;
    mongoCount: number;
    match: boolean;
  }> = [];
  let allMatch = true;

  for (const spec of COLLECTIONS) {
    const pgCount = await spec.count();
    const mongoCount = await db.collection(spec.name).countDocuments();
    const match = pgCount === mongoCount;
    if (!match) allMatch = false;
    comparison.push({
      collection: spec.name,
      pgCount,
      mongoCount,
      match,
    });
  }

  // Verify collected revenue (Success / Verified / SUCCESS / VERIFIED)
  const successStatuses = ["Success", "Verified", "SUCCESS", "VERIFIED"];
  const pgRevenueAgg = await pg.payment.aggregate({
    where: {
      status: { in: successStatuses as never[] },
    },
    _sum: { amount: true },
  });
  const pgRevenue = toFixedNumber(pgRevenueAgg._sum.amount ?? 0);

  const mongoRevenueDocs = await db
    .collection("Payment")
    .aggregate<{ total: number }>([
      { $match: { status: { $in: successStatuses } } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ])
    .toArray();
  const mongoRevenue = toFixedNumber(mongoRevenueDocs[0]?.total ?? 0);

  // Verify confirmed student count & admins
  const pgConfirmedStudents = await pg.student.count({
    where: { registration_status: "Confirmed" },
  });
  const mongoConfirmedStudents = await db
    .collection("Student")
    .countDocuments({ registration_status: "Confirmed" });

  console.log("VERIFICATION_COUNTS:", JSON.stringify(comparison));
  console.log(
    JSON.stringify({
      allCountsMatch: allMatch,
      pgRevenue,
      mongoRevenue,
      revenueMatch: pgRevenue === mongoRevenue,
      pgConfirmedStudents,
      mongoConfirmedStudents,
      confirmedStudentsMatch: pgConfirmedStudents === mongoConfirmedStudents,
    })
  );

  if (!allMatch || pgRevenue !== mongoRevenue || pgConfirmedStudents !== mongoConfirmedStudents) {
    process.exitCode = 1;
  }
}

async function main() {
  await pg.$connect();
  if (mode === "backup") {
    await createBackup();
    return;
  }

  const mongo = new MongoClient(TARGET_MONGO_URL);
  await mongo.connect();
  try {
    const db = mongo.db(TARGET_MONGO_DB);
    await db.command({ ping: 1 });
    console.log(`CONNECTED: pg=ok mongo=${TARGET_MONGO_DB}`);

    if (mode === "dry-run") {
      await runDryRunOrMigrate(db, false);
    } else if (mode === "migrate") {
      await runDryRunOrMigrate(db, true);
    } else if (mode === "verify") {
      await verifyMigration(db);
    }
  } finally {
    await mongo.close();
  }
}

main()
  .catch((err) => {
    console.error("MIGRATION_ERROR:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pg.$disconnect();
  });
