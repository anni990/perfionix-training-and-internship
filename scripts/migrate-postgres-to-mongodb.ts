/**
 * One-time copy of the Neon PostgreSQL data into MongoDB.
 * PostgreSQL is only ever read (inside a read-only transaction).
 *
 * Needs SOURCE_POSTGRES_URL and TARGET_MONGO_URL in .env.
 *
 *   npx tsx scripts/migrate-postgres-to-mongodb.ts                      dry run (default), writes nothing
 *   npx tsx scripts/migrate-postgres-to-mongodb.ts --backup             save all rows to backups/*.json
 *   npx tsx scripts/migrate-postgres-to-mongodb.ts --migrate            copy into MongoDB
 *   npx tsx scripts/migrate-postgres-to-mongodb.ts --migrate --replace  copy, deleting what MongoDB holds first
 *   npx tsx scripts/migrate-postgres-to-mongodb.ts --verify             compare both, record by record
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { MongoClient, type Db, type Document } from "mongodb";
import pg from "pg";
import { ensureIndexes } from "../src/lib/db";
import { models, type Field } from "../src/lib/db/schema";

type Row = Record<string, unknown>;

interface Table {
  name: string;
  rows: Row[];
  docs: Document[];
}

// Prisma stored UTC in "timestamp without time zone"; pg would read it as local time.
pg.types.setTypeParser(1114, (value) => new Date(`${value.replace(" ", "T")}Z`));

function convert(field: Field, value: unknown): unknown {
  if (value === null || value === undefined) {
    return field.nullable ? null : (field.fallback?.() ?? null);
  }
  if (field.kind === "int" || field.kind === "float") return Number(value);
  return value;
}

/** Reads every table the app knows, shaped as the documents it expects. */
async function readSource(url: string, problems: string[]): Promise<Table[]> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows: columnRows } = await client.query<{ table_name: string; column_name: string }>(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()"
    );
    const columns = new Map<string, Set<string>>();
    for (const { table_name, column_name } of columnRows) {
      if (!columns.has(table_name)) columns.set(table_name, new Set());
      columns.get(table_name)!.add(column_name);
    }

    const tables: Table[] = [];
    for (const { collection, fields, indexes } of Object.values(models)) {
      const available = columns.get(collection);
      if (!available) {
        console.log(`note: table "${collection}" is not in PostgreSQL, skipped`);
        continue;
      }
      const mapped = Object.entries(fields as Record<string, Field>).map(([name, field]) => ({
        name,
        field,
        from: name === "id" ? "id" : (field.column ?? name),
        to: field.column ?? name,
      }));
      for (const column of available) {
        if (!mapped.some((m) => m.from === column)) {
          console.log(`note: column ${collection}.${column} is not used by the app, not copied`);
        }
      }

      const { rows } = await client.query<Row>(`SELECT * FROM "${collection}" ORDER BY "id"`);
      const docs = rows.map((row) => {
        const doc: Document = {};
        for (const { name, field, from, to } of mapped) {
          const value = convert(field, row[from]);
          if (value === null && !field.nullable) {
            problems.push(`${collection} ${String(row.id)}: "${name}" is empty but required`);
          } else if (field.values && value !== null && !field.values.includes(value as string)) {
            problems.push(`${collection} ${String(row.id)}: "${name}" has unknown value ${String(value)}`);
          }
          doc[to] = value;
        }
        return doc;
      });

      for (const index of indexes.filter((i) => i.unique)) {
        const seen = new Set<string>();
        for (const doc of docs) {
          const key = JSON.stringify(index.fields.map((f) => doc[f]));
          if (seen.has(key)) {
            problems.push(`${collection}: duplicate ${index.fields.join(" + ")} ${key}`);
          }
          seen.add(key);
        }
      }
      tables.push({ name: collection, rows, docs });
    }
    await client.query("ROLLBACK");
    return tables;
  } finally {
    await client.end();
  }
}

/** Documents in MongoDB that did not come from PostgreSQL. */
const countForeign = (db: Db, table: Table) =>
  db.collection(table.name).countDocuments({ _id: { $nin: table.docs.map((d) => d._id) } });

function backup(tables: Table[]) {
  const directory = path.join(process.cwd(), "backups");
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `neon-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(file, JSON.stringify(Object.fromEntries(tables.map((t) => [t.name, t.rows])), null, 2));
  console.log(`\nBackup written: ${file}`);
}

async function migrate(db: Db, tables: Table[], replace: boolean) {
  if (!replace) {
    const blocking: string[] = [];
    for (const table of tables) {
      const count = await countForeign(db, table);
      if (count) blocking.push(`${table.name} (${count})`);
    }
    if (blocking.length) {
      console.error(
        `\nStopped, nothing written. MongoDB already holds records that are not in PostgreSQL: ${blocking.join(", ")}.\n` +
          "They would clash with the copied data. To delete them and copy, add --replace."
      );
      process.exitCode = 1;
      return;
    }
  } else {
    for (const table of tables) {
      const { deletedCount } = await db.collection(table.name).deleteMany({});
      if (deletedCount) console.log(`deleted ${deletedCount} from ${table.name}`);
    }
  }

  await ensureIndexes(db);

  console.log("");
  for (const table of tables) {
    if (table.docs.length) {
      await db.collection(table.name).bulkWrite(
        table.docs.map((doc) => ({
          replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
        }))
      );
    }
    console.log(`copied ${String(table.docs.length).padStart(5)}  ${table.name}`);
  }
  console.log("\nDone. Now run the same command with --verify.");
}

async function verify(db: Db, tables: Table[]) {
  let failures = 0;
  for (const table of tables) {
    const stored = new Map(
      (await db.collection(table.name).find().toArray()).map((d) => [String(d._id), d])
    );
    const different = table.docs.filter((doc) => !isDeepStrictEqual(stored.get(String(doc._id)), doc));
    const extra = await countForeign(db, table);
    const good = !different.length && !extra;
    if (!good) failures++;
    console.log(
      `${good ? "OK  " : "FAIL"}  ${table.name}: PostgreSQL ${table.docs.length}, MongoDB ${stored.size}` +
        (different.length ? `, ${different.length} missing or different (e.g. ${String(different[0]._id)})` : "") +
        (extra ? `, ${extra} only in MongoDB` : "")
    );
  }
  console.log(failures ? `\n${failures} table(s) do not match.` : "\nAll records match.");
  if (failures) process.exitCode = 1;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const known = ["--backup", "--migrate", "--replace", "--verify"];
  const unknown = [...args].find((arg) => !known.includes(arg));
  if (unknown) throw new Error(`Unknown option ${unknown}. Use one of: ${known.join(", ")}`);

  const source = process.env.SOURCE_POSTGRES_URL;
  const target = process.env.TARGET_MONGO_URL;
  if (!source?.startsWith("postgres")) throw new Error("Set SOURCE_POSTGRES_URL in .env.");
  if (!target?.startsWith("mongodb")) throw new Error("Set TARGET_MONGO_URL in .env.");

  const hide = (url: string) => url.replace(/\/\/[^@/]*@/, "//***@").replace(/\?.*$/, "");
  console.log(`From: ${hide(source)}\nTo:   ${hide(target)}\n`);

  const problems: string[] = [];
  const tables = await readSource(source, problems);

  if (args.has("--backup")) return backup(tables);

  if (problems.length) {
    console.log(`\n${problems.length} problem(s) in the source data:`);
    problems.slice(0, 20).forEach((p) => console.log(`  ${p}`));
  }

  const mongo = new MongoClient(target);
  await mongo.connect();
  try {
    const db = mongo.db();
    if (args.has("--verify")) return await verify(db, tables);

    if (args.has("--migrate")) {
      if (problems.length) {
        console.error("\nStopped, nothing written. Fix the problems above first.");
        process.exitCode = 1;
        return;
      }
      return await migrate(db, tables, args.has("--replace"));
    }

    console.log("\nDry run, nothing written.\n  PostgreSQL   MongoDB now  table");
    for (const table of tables) {
      const existing = await db.collection(table.name).countDocuments();
      console.log(`  ${String(table.docs.length).padStart(10)}   ${String(existing).padStart(11)}  ${table.name}`);
    }
  } finally {
    await mongo.close();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
