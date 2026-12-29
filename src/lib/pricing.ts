import { revalidatePath } from "next/cache";
import { getConfiguredProgramFeeInr } from "@/lib/cashfree";
import { db } from "@/lib/db";
import { PAYMENT_GATEWAY_SETTINGS_ID } from "@/lib/payment-gateway";

export interface PricingConfigSnapshot {
  originalPrice: number;
  discountedPrice: number;
  discountPercentage: number;
  savingsAmount: number;
  discountEnabled: boolean;
  marketingLabel: string;
  finalPayableAmount: number;
}

export function computeDiscountPercentage(
  originalPrice: number,
  discountedPrice: number
): number {
  if (!Number.isFinite(originalPrice) || originalPrice <= 0) return 0;
  if (!Number.isFinite(discountedPrice) || discountedPrice >= originalPrice) return 0;
  const pct = ((originalPrice - discountedPrice) / originalPrice) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function validatePricingInput(input: {
  originalPrice: unknown;
  discountedPrice: unknown;
  discountEnabled: unknown;
  marketingLabel?: unknown;
}):
  | {
      ok: true;
      data: {
        originalPrice: number;
        discountedPrice: number;
        discountEnabled: boolean;
        marketingLabel: string;
        discountPercentage: number;
      };
    }
  | { ok: false; error: string } {
  const originalPrice = Number(input.originalPrice);
  const discountedPrice = Number(input.discountedPrice);
  const discountEnabled = Boolean(input.discountEnabled);
  const marketingLabel = String(input.marketingLabel ?? "")
    .trim()
    .slice(0, 80);

  if (!Number.isFinite(originalPrice) || originalPrice <= 0) {
    return { ok: false, error: "Original Price must be greater than zero." };
  }
  if (!Number.isFinite(discountedPrice) || discountedPrice <= 0) {
    return { ok: false, error: "Discounted / Payable Price must be greater than zero." };
  }

  const roundedOriginal = Math.round(originalPrice * 100) / 100;
  const roundedDiscounted = Math.round(discountedPrice * 100) / 100;

  if (discountEnabled && roundedDiscounted > roundedOriginal) {
    return {
      ok: false,
      error: "Discounted Price cannot exceed Original Price when promotional pricing is enabled.",
    };
  }

  const discountPercentage = discountEnabled
    ? computeDiscountPercentage(roundedOriginal, roundedDiscounted)
    : 0;

  return {
    ok: true,
    data: {
      originalPrice: roundedOriginal,
      discountedPrice: roundedDiscounted,
      discountEnabled,
      marketingLabel: marketingLabel || "Limited Time Offer",
      discountPercentage,
    },
  };
}

export async function getEffectivePricingConfig(): Promise<PricingConfigSnapshot> {
  const fallbackPayable = getConfiguredProgramFeeInr();
  const row = await db.paymentGatewaySettings.findUnique({
    where: { id: PAYMENT_GATEWAY_SETTINGS_ID },
  });

  const rawOriginal =
    row && typeof row.originalPrice === "number" && row.originalPrice > 0
      ? row.originalPrice
      : Math.max(999, fallbackPayable);
  const rawDiscounted =
    row && typeof row.discountedPrice === "number" && row.discountedPrice > 0
      ? row.discountedPrice
      : fallbackPayable;
  const discountEnabled =
    row && typeof row.discountEnabled === "boolean" ? row.discountEnabled : true;
  const marketingLabel =
    row && typeof row.marketingLabel === "string" && row.marketingLabel.trim()
      ? row.marketingLabel.trim()
      : "Limited Time Offer";

  const finalPayableAmount = Math.round(rawDiscounted * 100) / 100;
  const discountPercentage = discountEnabled
    ? computeDiscountPercentage(rawOriginal, finalPayableAmount)
    : 0;
  const savingsAmount =
    discountEnabled && rawOriginal > finalPayableAmount
      ? Math.round((rawOriginal - finalPayableAmount) * 100) / 100
      : 0;

  return {
    originalPrice: Math.round(rawOriginal * 100) / 100,
    discountedPrice: finalPayableAmount,
    discountPercentage,
    savingsAmount,
    discountEnabled,
    marketingLabel,
    finalPayableAmount,
  };
}

export async function updatePricingConfig(input: {
  originalPrice: number;
  discountedPrice: number;
  discountEnabled: boolean;
  marketingLabel: string;
  updatedBy: string;
}): Promise<PricingConfigSnapshot> {
  const existing = await db.paymentGatewaySettings.findUnique({
    where: { id: PAYMENT_GATEWAY_SETTINGS_ID },
  });

  if (!existing) {
    await db.paymentGatewaySettings.create({
      data: {
        id: PAYMENT_GATEWAY_SETTINGS_ID,
        activePaymentGateway: "CASHFREE",
        tasksComingSoonMode: false,
        originalPrice: input.originalPrice,
        discountedPrice: input.discountedPrice,
        discountEnabled: input.discountEnabled,
        marketingLabel: input.marketingLabel,
        configVersion: 1,
        updatedBy: input.updatedBy,
      },
    });
  } else {
    await db.paymentGatewaySettings.update({
      where: { id: PAYMENT_GATEWAY_SETTINGS_ID },
      data: {
        originalPrice: input.originalPrice,
        discountedPrice: input.discountedPrice,
        discountEnabled: input.discountEnabled,
        marketingLabel: input.marketingLabel,
        configVersion: Number(existing.configVersion) + 1,
        updatedBy: input.updatedBy,
      },
    });
  }

  for (const p of ["/", "/register", "/admin/registration", "/admin/payments"]) {
    try {
      revalidatePath(p);
    } catch {
      // ignore outside request context
    }
  }

  return getEffectivePricingConfig();
}
