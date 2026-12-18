import { revalidatePath } from "next/cache";
import type { ActivePaymentGateway, PaymentGatewaySettings } from "@prisma/client";
import { getServerAppVersion } from "@/lib/app-version";
import { prisma } from "@/lib/prisma";
import { reconcileCycleStateTx, runCycleTransaction } from "@/lib/registration-cycles";

export const PAYMENT_GATEWAY_SETTINGS_ID = "default";

export interface PublicPaymentGatewayConfig {
  activePaymentGateway: ActivePaymentGateway;
  cashfreeEnabled: boolean;
  tasksComingSoonMode?: boolean;
  configVersion: number;
  updatedAt: string;
  appVersion: string;
}

export interface AdminPaymentGatewayConfig extends PublicPaymentGatewayConfig {
  id: string;
  tasksComingSoonMode: boolean;
  updatedBy: string | null;
}

export interface TasksComingSoonConfig {
  id: string;
  tasksComingSoonMode: boolean;
  configVersion: number;
  updatedAt: string;
  updatedBy: string | null;
}

interface RawGatewaySettingsRow {
  id: string;
  active_payment_gateway: ActivePaymentGateway;
  tasks_coming_soon_mode: boolean;
  config_version: number;
  updated_by: string | null;
  updated_at: Date;
}

async function ensureDefaultGatewaySettings(): Promise<RawGatewaySettingsRow> {
  const existing = await prisma.$queryRaw<RawGatewaySettingsRow[]>`
    SELECT
      id,
      active_payment_gateway,
      COALESCE(tasks_coming_soon_mode, false) AS tasks_coming_soon_mode,
      config_version,
      updated_by,
      updated_at
    FROM "PaymentGatewaySettings"
    WHERE id = ${PAYMENT_GATEWAY_SETTINGS_ID}
    LIMIT 1
  `;
  if (existing[0]) {
    return existing[0];
  }

  const inserted = await prisma.$queryRaw<RawGatewaySettingsRow[]>`
    INSERT INTO "PaymentGatewaySettings" (
      id,
      active_payment_gateway,
      tasks_coming_soon_mode,
      config_version,
      updated_by,
      created_at,
      updated_at
    )
    VALUES (
      ${PAYMENT_GATEWAY_SETTINGS_ID},
      'CASHFREE'::"ActivePaymentGateway",
      false,
      1,
      'system-default',
      NOW(),
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET id = EXCLUDED.id
    RETURNING
      id,
      active_payment_gateway,
      COALESCE(tasks_coming_soon_mode, false) AS tasks_coming_soon_mode,
      config_version,
      updated_by,
      updated_at
  `;
  return inserted[0];
}

export async function getPaymentGatewaySettings(): Promise<AdminPaymentGatewayConfig> {
  const row = await ensureDefaultGatewaySettings();
  return {
    id: row.id,
    activePaymentGateway: row.active_payment_gateway,
    cashfreeEnabled: row.active_payment_gateway === "CASHFREE",
    tasksComingSoonMode: Boolean(row.tasks_coming_soon_mode),
    configVersion: Number(row.config_version),
    updatedAt: new Date(row.updated_at).toISOString(),
    updatedBy: row.updated_by,
    appVersion: getServerAppVersion(),
  };
}

export async function getPublicPaymentGatewayConfig(): Promise<PublicPaymentGatewayConfig> {
  const settings = await getPaymentGatewaySettings();
  return {
    activePaymentGateway: settings.activePaymentGateway,
    cashfreeEnabled: settings.cashfreeEnabled,
    tasksComingSoonMode: settings.tasksComingSoonMode,
    configVersion: settings.configVersion,
    updatedAt: settings.updatedAt,
    appVersion: settings.appVersion,
  };
}

export async function isCashfreeGatewayActive(): Promise<boolean> {
  const settings = await getPaymentGatewaySettings();
  return settings.activePaymentGateway === "CASHFREE";
}

export async function isTasksComingSoonMode(): Promise<boolean> {
  const settings = await getPaymentGatewaySettings();
  return settings.tasksComingSoonMode;
}

export async function getTasksComingSoonSettings(): Promise<TasksComingSoonConfig> {
  const settings = await getPaymentGatewaySettings();
  return {
    id: settings.id,
    tasksComingSoonMode: settings.tasksComingSoonMode,
    configVersion: settings.configVersion,
    updatedAt: settings.updatedAt,
    updatedBy: settings.updatedBy,
  };
}

export async function updatePaymentGatewaySettings(input: {
  activePaymentGateway: ActivePaymentGateway;
  updatedBy: string;
}): Promise<AdminPaymentGatewayConfig> {
  const updated = await runCycleTransaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "PaymentGatewaySettings"
      WHERE id = ${PAYMENT_GATEWAY_SETTINGS_ID}
      FOR UPDATE
    `;

    let saved: PaymentGatewaySettings;
    if (rows.length === 0) {
      saved = await tx.paymentGatewaySettings.create({
        data: {
          id: PAYMENT_GATEWAY_SETTINGS_ID,
          activePaymentGateway: input.activePaymentGateway,
          configVersion: 1,
          updatedBy: input.updatedBy,
        },
      });
    } else {
      saved = await tx.paymentGatewaySettings.update({
        where: { id: PAYMENT_GATEWAY_SETTINGS_ID },
        data: {
          activePaymentGateway: input.activePaymentGateway,
          configVersion: { increment: 1 },
          updatedBy: input.updatedBy,
        },
      });
    }

    if (input.activePaymentGateway === "CASHFREE") {
      await reconcileCycleStateTx(tx, new Date(), true);
    }

    return saved;
  });

  for (const route of [
    "/",
    "/register",
    "/admin",
    "/admin/payments",
    "/admin/registration",
  ]) {
    try {
      revalidatePath(route);
    } catch {
      // Ignore outside Next request context (e.g. standalone scripts)
    }
  }

  return {
    id: updated.id,
    activePaymentGateway: updated.activePaymentGateway,
    cashfreeEnabled: updated.activePaymentGateway === "CASHFREE",
    tasksComingSoonMode: Boolean(
      (updated as PaymentGatewaySettings & { tasksComingSoonMode?: boolean })
        .tasksComingSoonMode
    ),
    configVersion: updated.configVersion,
    updatedAt: updated.updatedAt.toISOString(),
    updatedBy: updated.updatedBy,
    appVersion: getServerAppVersion(),
  };
}

export async function updateTasksComingSoonMode(input: {
  enabled: boolean;
  updatedBy: string;
}): Promise<TasksComingSoonConfig> {
  const updated = await runCycleTransaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "PaymentGatewaySettings"
      WHERE id = ${PAYMENT_GATEWAY_SETTINGS_ID}
      FOR UPDATE
    `;

    if (rows.length === 0) {
      const created = await tx.$queryRaw<RawGatewaySettingsRow[]>`
        INSERT INTO "PaymentGatewaySettings" (
          id,
          active_payment_gateway,
          tasks_coming_soon_mode,
          config_version,
          updated_by,
          created_at,
          updated_at
        )
        VALUES (
          ${PAYMENT_GATEWAY_SETTINGS_ID},
          'CASHFREE'::"ActivePaymentGateway",
          ${input.enabled},
          1,
          ${input.updatedBy},
          NOW(),
          NOW()
        )
        RETURNING
          id,
          active_payment_gateway,
          COALESCE(tasks_coming_soon_mode, false) AS tasks_coming_soon_mode,
          config_version,
          updated_by,
          updated_at
      `;
      return created[0];
    }

    const saved = await tx.$queryRaw<RawGatewaySettingsRow[]>`
      UPDATE "PaymentGatewaySettings"
      SET
        tasks_coming_soon_mode = ${input.enabled},
        config_version = config_version + 1,
        updated_by = ${input.updatedBy},
        updated_at = NOW()
      WHERE id = ${PAYMENT_GATEWAY_SETTINGS_ID}
      RETURNING
        id,
        active_payment_gateway,
        COALESCE(tasks_coming_soon_mode, false) AS tasks_coming_soon_mode,
        config_version,
        updated_by,
        updated_at
    `;
    return saved[0];
  });

  for (const route of [
    "/student/dashboard",
    "/admin",
    "/admin/training",
  ]) {
    try {
      revalidatePath(route);
    } catch {
      // Ignore outside Next request context
    }
  }

  return {
    id: updated.id,
    tasksComingSoonMode: Boolean(updated.tasks_coming_soon_mode),
    configVersion: Number(updated.config_version),
    updatedAt: new Date(updated.updated_at).toISOString(),
    updatedBy: updated.updated_by,
  };
}
