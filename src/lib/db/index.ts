/**
 * MongoDB access for the whole app.
 *
 *   import { db } from "@/lib/db";
 *   const admin = await db.admin.findUnique({ where: { email } });
 *
 * Only DATABASE_URL is needed. A standalone server and a replica set both work.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { MongoClient, type Db as MongoDb, type Document } from "mongodb";
import { createDelegate, type Scope } from "./engine";
import { models, type ModelName } from "./schema";
import type { Delegates, Row, Where } from "./types";

export { RecordNotFoundError, UniqueConstraintError } from "./engine";

/* -------------------------------- Connection ------------------------------ */

interface Connection {
  client: MongoClient;
  mongo: MongoDb;
  /** True on a replica set or sharded cluster. */
  transactions: boolean;
}

// Kept on globalThis so hot reloading does not open a new pool on every change.
const cache = globalThis as unknown as {
  mongoConnection?: Promise<Connection>;
  mongoQueue?: Promise<unknown>;
};

/** Creates missing indexes. Names match the ones already present in existing databases. */
export async function ensureIndexes(mongo: MongoDb) {
  const tasks = Object.values(models).flatMap(({ collection, fields, indexes }) =>
    indexes.map(async (index) => {
      const columns = index.fields.map(
        (name) => (fields as Record<string, { column?: string }>)[name].column ?? name
      );
      const name = `${collection}_${columns.join("_")}_${index.unique ? "key" : "idx"}`;
      try {
        await mongo
          .collection(collection)
          .createIndex(Object.fromEntries(columns.map((c) => [c, 1])), {
            name,
            unique: Boolean(index.unique),
          });
      } catch (error) {
        const code = (error as { code?: number }).code;
        const message = error instanceof Error ? error.message : String(error);
        // Existing databases may already have the same key pattern under MongoDB's default index name
        if (
          code !== 85 &&
          code !== 86 &&
          !message.includes("Index already exists with a different name")
        ) {
          console.error(`Could not create index ${name}:`, message);
        }
      }
    })
  );
  await Promise.all(tasks);
}

async function open(): Promise<Connection> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");

  const client = new MongoClient(url, { serverSelectionTimeoutMS: 8000 });
  try {
    await client.connect();
    const mongo = client.db();
    const hello = await mongo.admin().command({ hello: 1 });
    await ensureIndexes(mongo);
    return {
      client,
      mongo,
      transactions: Boolean(hello.setName) || hello.msg === "isdbgrid",
    };
  } catch (error) {
    await client.close();
    throw error;
  }
}

function connect(): Promise<Connection> {
  cache.mongoConnection ??= open().catch((error) => {
    cache.mongoConnection = undefined; // Try again on the next request.
    throw error;
  });
  return cache.mongoConnection;
}

/* ------------------------------- Transactions ----------------------------- */

const current = new AsyncLocalStorage<{ scope: Scope; open: boolean }>();

/** Transactions run one at a time in this process, so seat and ID allocation cannot race. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = (cache.mongoQueue ?? Promise.resolve()).then(work, work);
  cache.mongoQueue = next.catch(() => {});
  return next;
}

/**
 * Runs `work` as a unit. On a replica set this is a real MongoDB transaction. On a
 * standalone server, writes made so far are reverted if `work` throws; a crash in the
 * middle can still leave them behind.
 */
async function atomic<T>(work: (scope: Scope) => Promise<T>): Promise<T> {
  const active = current.getStore();
  if (active?.open) return work(active.scope);

  return inTurn(async () => {
    const { client, transactions } = await connect();
    const run = async (scope: Scope) => {
      const context = { scope, open: true };
      try {
        return await current.run(context, () => work(scope));
      } finally {
        context.open = false;
      }
    };

    if (transactions) {
      const session = client.startSession();
      try {
        return await session.withTransaction(() => run({ ...root, session }));
      } finally {
        await session.endSession();
      }
    }

    const undo: NonNullable<Scope["undo"]> = [];
    try {
      return await run({ ...root, undo });
    } catch (error) {
      for (const revert of undo.reverse()) {
        await revert().catch((failure) => console.error("Could not revert a write:", failure));
      }
      throw error;
    }
  });
}

const root: Scope = {
  database: async () => (await connect()).mongo,
  atomic,
};

/* ---------------------------------- Client -------------------------------- */

export type Transaction = Delegates;

function delegatesFor(scope: Scope): Delegates {
  return Object.fromEntries(
    (Object.keys(models) as ModelName[]).map((name) => [name, createDelegate(scope, name)])
  ) as unknown as Delegates;
}

export const db = {
  ...delegatesFor(root),

  /** All writes made through `tx` succeed or fail together. */
  $transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return atomic((scope) => work(delegatesFor(scope)));
  },

  async $command(command: Document): Promise<Document> {
    return (await connect()).mongo.command(command);
  },

  async $disconnect() {
    const connection = cache.mongoConnection;
    cache.mongoConnection = undefined;
    if (connection) await (await connection).client.close();
  },
};

/* ---------------------------------- Types --------------------------------- */

export type RegistrationCycle = Row<"registrationCycle">;
export type Student = Row<"student">;
export type Payment = Row<"payment">;
export type PaymentGatewaySettings = Row<"paymentGatewaySettings">;

export type ActivePaymentGateway = PaymentGatewaySettings["activePaymentGateway"];
export type PaymentChannel = Payment["payment_channel"];
export type PaymentStatus = Payment["status"];
export type PaymentVerificationStatus = Payment["verification_status"];
export type NotificationEventType = Row<"notificationEvent">["event_type"];
export type NotificationDeliveryStatus = Row<"notificationEvent">["status"];
export type StudentNotificationType = Row<"studentNotification">["type"];

export type StudentWhere = Where<"student">;
export type PaymentWhere = Where<"payment">;
