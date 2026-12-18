import fs from "node:fs";
import path from "node:path";
import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import { Prisma, PrismaClient } from "@prisma/client";
import ws from "ws";

neonConfig.webSocketConstructor = ws;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaSchemaKey: string | undefined;
  prismaGeneratedMtime: number | undefined;
};

function computeSchemaKey(prismaNamespace: typeof Prisma): string {
  const ns = prismaNamespace as unknown as Record<
    string,
    Record<string, string> | undefined
  >;
  return [
    Object.keys(ns.StudentScalarFieldEnum ?? {}).join(","),
    Object.keys(ns.TrainingMeetingScalarFieldEnum ?? {}).join(","),
    Object.keys(ns.MentorDoubtScalarFieldEnum ?? {}).join(","),
    Object.keys(ns.StudentNotificationScalarFieldEnum ?? {}).join(","),
    Object.keys(ns.AssignmentScalarFieldEnum ?? {}).join(","),
    Object.keys(ns.StudentContactVerificationScalarFieldEnum ?? {}).join(","),
    Object.keys(ns.RegistrationIdSequenceScalarFieldEnum ?? {}).join(","),
    Object.keys(ns.AdminNotificationScalarFieldEnum ?? {}).join(","),
  ].join("|");
}

function getGeneratedClientMtime(): number {
  if (process.env.NODE_ENV === "production") return 0;
  try {
    const generatedIndexPath = path.join(
      process.cwd(),
      "node_modules",
      ".prisma",
      "client",
      "index.js"
    );
    return fs.existsSync(generatedIndexPath)
      ? fs.statSync(generatedIndexPath).mtimeMs
      : 0;
  } catch {
    return 0;
  }
}

function loadFreshPrismaClientConstructor(): {
  Ctor: typeof PrismaClient;
  schemaKey: string;
} {
  if (process.env.NODE_ENV === "production") {
    return {
      Ctor: PrismaClient,
      schemaKey: computeSchemaKey(Prisma),
    };
  }

  try {
    const getBuiltin = (
      process as unknown as {
        getBuiltinModule?: (id: string) => {
          createRequire?: (filename: string) => NodeRequire;
        };
      }
    ).getBuiltinModule;
    const nodeModule = getBuiltin ? getBuiltin("module") : null;
    if (!nodeModule?.createRequire) {
      return {
        Ctor: PrismaClient,
        schemaKey: computeSchemaKey(Prisma),
      };
    }

    const nodeRequire = nodeModule.createRequire(
      path.join(process.cwd(), "package.json")
    );
    const cache = nodeRequire.cache ?? {};
    for (const key of Object.keys(cache)) {
      if (
        /[\\/]\.prisma[\\/]client(?:[\\/]|$)/.test(key) ||
        /[\\/]@prisma[\\/]client(?:[\\/]|$)/.test(key)
      ) {
        delete cache[key];
      }
    }
    const freshPkg = nodeRequire("@prisma/client") as {
      PrismaClient: typeof PrismaClient;
      Prisma: typeof Prisma;
    };
    return {
      Ctor: freshPkg.PrismaClient,
      schemaKey: computeSchemaKey(freshPkg.Prisma),
    };
  } catch {
    return {
      Ctor: PrismaClient,
      schemaKey: computeSchemaKey(Prisma),
    };
  }
}

const DISK_GENERATED_MTIME = getGeneratedClientMtime();
const IMPORTED_SCHEMA_KEY = computeSchemaKey(Prisma);
const IMPORTED_HAS_LATEST_FIELDS = Boolean(
  (
    Prisma as unknown as Record<string, Record<string, string> | undefined>
  ).StudentScalarFieldEnum?.registration_id &&
    (
      Prisma as unknown as Record<string, Record<string, string> | undefined>
    ).AdminNotificationScalarFieldEnum?.id
);

const isCachedClientFresh =
  Boolean(globalForPrisma.prisma) &&
  (process.env.NODE_ENV === "production" ||
    (globalForPrisma.prismaGeneratedMtime === DISK_GENERATED_MTIME &&
      Boolean(globalForPrisma.prismaSchemaKey?.includes("registration_id")) &&
      Boolean(globalForPrisma.prismaSchemaKey?.includes("submission_id"))));

function createPrismaClient(): { client: PrismaClient; schemaKey: string } {
  const { Ctor, schemaKey } =
    process.env.NODE_ENV !== "production" && !IMPORTED_HAS_LATEST_FIELDS
      ? loadFreshPrismaClientConstructor()
      : { Ctor: PrismaClient, schemaKey: IMPORTED_SCHEMA_KEY };

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return {
      client: new Ctor({
        log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
      }),
      schemaKey,
    };
  }

  const adapter = new PrismaNeon({ connectionString });
  return {
    client: new Ctor({
      adapter,
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    }),
    schemaKey,
  };
}

const initialized = isCachedClientFresh
  ? {
      client: globalForPrisma.prisma as PrismaClient,
      schemaKey: globalForPrisma.prismaSchemaKey as string,
    }
  : createPrismaClient();

export const prisma = initialized.client;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaSchemaKey = initialized.schemaKey;
  globalForPrisma.prismaGeneratedMtime = DISK_GENERATED_MTIME;
}
