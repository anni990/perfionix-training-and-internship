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

async function ensureDefaultGatewaySettings(): Promise<PaymentGatewaySettings> {
  const existing = await prisma.paymentGatewaySettings.findUnique({
    where: { id: PAYMENT_GATEWAY_SETTINGS_ID },
  });
  if (existing) {
    return existing;
  }

  return prisma.paymentGatewaySettings.upsert({
    where: { id: PAYMENT_GATEWAY_SETTINGS_ID },
    update: {},
    create: {
      id: PAYMENT_GATEWAY_SETTINGS_ID,
      activePaymentGateway: "CASHFREE",
      tasksComingSoonMode: false,
      configVersion: 1,
      updatedBy: "system-default",
    },
  });
}

export async function getPaymentGatewaySettings(): Promise<AdminPaymentGatewayConfig> {
  const row = await ensureDefaultGatewaySettings();
  return {
    id: row.id,
    activePaymentGateway: row.activePaymentGateway,
    cashfreeEnabled: row.activePaymentGateway === "CASHFREE",
    tasksComingSoonMode: Boolean(row.tasksComingSoonMode),
    configVersion: Number(row.configVersion),
    updatedAt: row.updatedAt.toISOString(),
    updatedBy: row.updatedBy,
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
    const existing = await tx.paymentGatewaySettings.findUnique({
      where: { id: PAYMENT_GATEWAY_SETTINGS_ID },
    });

    const saved = existing
      ? await tx.paymentGatewaySettings.update({
          where: { id: PAYMENT_GATEWAY_SETTINGS_ID },
          data: {
            activePaymentGateway: input.activePaymentGateway,
            configVersion: { increment: 1 },
            updatedBy: input.updatedBy,
          },
        })
      : await tx.paymentGatewaySettings.create({
          data: {
            id: PAYMENT_GATEWAY_SETTINGS_ID,
            activePaymentGateway: input.activePaymentGateway,
            tasksComingSoonMode: false,
            configVersion: 1,
            updatedBy: input.updatedBy,
          },
        });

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
    const existing = await tx.paymentGatewaySettings.findUnique({
      where: { id: PAYMENT_GATEWAY_SETTINGS_ID },
    });

    if (!existing) {
      return tx.paymentGatewaySettings.create({
        data: {
          id: PAYMENT_GATEWAY_SETTINGS_ID,
          activePaymentGateway: "CASHFREE",
          tasksComingSoonMode: input.enabled,
          configVersion: 1,
          updatedBy: input.updatedBy,
        },
      });
    }

    return tx.paymentGatewaySettings.update({
      where: { id: PAYMENT_GATEWAY_SETTINGS_ID },
      data: {
        tasksComingSoonMode: input.enabled,
        configVersion: { increment: 1 },
        updatedBy: input.updatedBy,
      },
    });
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
    tasksComingSoonMode: Boolean(updated.tasksComingSoonMode),
    configVersion: Number(updated.configVersion),
    updatedAt: updated.updatedAt.toISOString(),
    updatedBy: updated.updatedBy,
  };
}
