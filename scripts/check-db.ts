/**
 * Diagnoses the DATABASE_URL connection one layer at a time (read-only).
 *
 *   npm run db:check
 *
 * network -> login -> disk space -> indexes -> admin account
 */
import "dotenv/config";
import net from "node:net";
import { MongoClient } from "mongodb";
import { models } from "../src/lib/db/schema";

const TIMEOUT_MS = 5000;

function fail(message: string, hint: string): never {
  console.error(`FAIL  ${message}\n      Fix: ${hint}`);
  process.exit(1);
}

const ok = (message: string) => console.log(`OK    ${message}`);

/** Plain TCP probe, so a firewall problem is not mistaken for a login problem. */
function probe(host: string, port: number): Promise<string> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (result: string) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(TIMEOUT_MS, () => done("TIMEOUT"));
    socket.once("connect", () => done("OPEN"));
    socket.once("error", (error: NodeJS.ErrnoException) => done(error.code ?? error.message));
  });
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) fail("DATABASE_URL is not set.", "Add it to .env.");
  console.log(`Checking ${url.replace(/\/\/[^@/]*@/, "//***:***@")}\n`);

  // mongodb+srv:// resolves its hosts through DNS, so there is no fixed host to probe.
  const direct = url.match(/^mongodb:\/\/(?:[^@/]*@)?([^/?]+)/);
  if (direct) {
    for (const address of direct[1].split(",")) {
      const [host, port = "27017"] = address.split(":");
      const result = await probe(host, Number(port));
      if (result === "TIMEOUT") {
        fail(
          `${host}:${port} does not answer (packets are dropped).`,
          "A firewall is blocking the port (cloud security group, OS firewall or your network). Allow your IP, or use an SSH tunnel."
        );
      }
      if (result !== "OPEN") {
        fail(
          `${host}:${port} is not accepting connections (${result}).`,
          "Start MongoDB, and check that net.bindIp in mongod.conf includes the interface you connect to."
        );
      }
      ok(`${host}:${port} is reachable`);
    }
  }

  const client = new MongoClient(url, { serverSelectionTimeoutMS: TIMEOUT_MS });
  try {
    await client.connect();
    const db = client.db();
    await db.command({ ping: 1 });
    const hello = await db.admin().command({ hello: 1 });
    ok(
      `Connected and authenticated, database "${db.databaseName}" (${
        hello.setName ? `replica set "${hello.setName}"` : "standalone"
      })`
    );

    // MongoDB refuses to build indexes when its data drive has under 500 MB free.
    const stats = await db.command({ dbStats: 1 });
    if (stats.fsTotalSize) {
      const freeMb = Math.round((stats.fsTotalSize - stats.fsUsedSize) / 1024 / 1024);
      if (freeMb < 500) {
        fail(
          `Only ${freeMb} MB free on the MongoDB data drive.`,
          "Free up disk space on that drive (at least 500 MB, ideally several GB)."
        );
      }
      ok(`${freeMb} MB free on the data drive`);
    }

    const missing: string[] = [];
    for (const { collection, indexes } of Object.values(models)) {
      if (!indexes.some((index) => index.unique)) continue;
      const found = await db
        .collection(collection)
        .indexes()
        .catch(() => []);
      const uniqueCount = found.filter((index) => index.unique).length;
      if (uniqueCount < indexes.filter((index) => index.unique).length) missing.push(collection);
    }
    if (missing.length) {
      fail(
        `Unique indexes are missing on: ${missing.join(", ")}.`,
        "Run: npm run seed-admin (indexes are created on connect). If they stay missing, read the 'Could not create index' lines it prints."
      );
    }
    ok("Unique indexes are in place");

    const email = (process.env.ADMIN_EMAIL || "admin@perfionixai.com").trim().toLowerCase();
    if (!(await db.collection("Admin").findOne({ email }))) {
      fail(`No admin account for ${email}, so login returns 401.`, "Run: npm run seed-admin");
    }
    ok(`Admin account exists for ${email}`);
    console.log("\nDatabase is ready.");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/auth/i.test(message)) {
      fail(`Login rejected: ${message}`, "Check the username, password and authSource in DATABASE_URL.");
    }
    fail(
      message,
      "If the port is reachable, remove any replicaSet= from DATABASE_URL (only needed for a real replica set), or add directConnection=true when using a tunnel."
    );
  } finally {
    await client.close();
  }
}

main();
