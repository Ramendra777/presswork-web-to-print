import { PricingBreakdown, Product, ProductConfig, VolumeTier } from "@/types";

export const DEFAULT_VAT_RATE = 0.2; // 20% UK/EU VAT
export const DEFAULT_CURRENCY = "GBP";

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Resolves physical width and height in millimetres based on chosen orientation.
 * Keeps parameter-driven products free from per-orientation SKU bloat.
 */
export function resolveOrientedDimensions(
  widthMm: number,
  heightMm: number,
  orientation: ProductConfig["orientation"]
): { widthMm: number; heightMm: number } {
  if (orientation === "square") {
    const side = Math.max(widthMm, heightMm);
    return { widthMm: side, heightMm: side };
  }
  if (orientation === "portrait" && widthMm > heightMm) {
    return { widthMm: heightMm, heightMm: widthMm };
  }
  if (orientation === "landscape" && heightMm > widthMm) {
    return { widthMm: heightMm, heightMm: widthMm };
  }
  return { widthMm, heightMm };
}

/**
 * Clamps requested dimensions within the product's producible physical bounds.
 */
export function clampProductDimensions(
  product: Product,
  widthMm: number,
  heightMm: number
): { widthMm: number; heightMm: number } {
  const clampedW = Math.min(
    Math.max(Number.isFinite(widthMm) ? widthMm : product.defaultWidthMm, product.minWidthMm),
    product.maxWidthMm
  );
  const clampedH = Math.min(
    Math.max(Number.isFinite(heightMm) ? heightMm : product.defaultHeightMm, product.minHeightMm),
    product.maxHeightMm
  );
  return { widthMm: Math.round(clampedW), heightMm: Math.round(clampedH) };
}

/**
 * Finds the active automatic volume discount tier and the next tier threshold.
 */
export function resolveVolumeTier(
  tiers: VolumeTier[],
  quantity: number
): {
  active: VolumeTier;
  next: { minQty: number; discountPercent: number; unitsNeeded: number } | null;
} {
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  let active: VolumeTier = { minQty: 1, discountPercent: 0, label: "Standard run" };

  for (const tier of sorted) {
    if (quantity >= tier.minQty) {
      active = tier;
    }
  }

  const nextTier = sorted.find((t) => t.minQty > quantity) ?? null;
  return {
    active,
    next: nextTier
      ? {
          minQty: nextTier.minQty,
          discountPercent: nextTier.discountPercent,
          unitsNeeded: nextTier.minQty - quantity,
        }
      : null,
  };
}

/**
 * Deterministic pricing engine shared between client live calculator and server order creation.
 * Never trusts client-submitted prices; the backend recomputes from product rules.
 */
export function calculatePricing(
  product: Product,
  config: ProductConfig,
  vatRate: number = DEFAULT_VAT_RATE
): PricingBreakdown {
  const quantity = Math.max(
    product.specs.minOrderQty || 1,
    Math.min(100000, Math.floor(Number(config.quantity) || 1))
  );

  const clamped = clampProductDimensions(product, config.widthMm, config.heightMm);
  const areaCm2 = round2((clamped.widthMm * clamped.heightMm) / 100);

  const material =
    product.materials.find((m) => m.id === config.materialId) ?? product.materials[0];

  const setupFeeExVat = round2(product.baseSetupFee);
  // Per-unit manufacturing cost before volume discount: base handling + area * material multiplier
  const baseUnitExVat = round2(
    product.unitBaseCost + areaCm2 * product.ratePerCm2 * material.multiplier
  );

  const { active, next } = resolveVolumeTier(product.volumeTiers, quantity);
  const discountFactor = 1 - active.discountPercent / 100;
  const discountedUnitExVat = round2(baseUnitExVat * discountFactor);

  const undiscountedTotalExVat = round2(setupFeeExVat + baseUnitExVat * quantity);
  const subtotalExVat = round2(setupFeeExVat + discountedUnitExVat * quantity);
  const discountSavingsExVat = round2(Math.max(0, undiscountedTotalExVat - subtotalExVat));

  const vatAmount = round2(subtotalExVat * vatRate);
  const totalIncVat = round2(subtotalExVat + vatAmount);
  const unitIncVat = round2(totalIncVat / quantity);

  return {
    currency: DEFAULT_CURRENCY,
    vatRate,
    quantity,
    areaCm2,
    materialName: material.name,
    materialMultiplier: material.multiplier,
    setupFeeExVat,
    baseUnitExVat,
    discountPercent: active.discountPercent,
    discountLabel: active.label,
    discountedUnitExVat,
    subtotalExVat,
    discountSavingsExVat,
    vatAmount,
    totalIncVat,
    unitIncVat,
    nextTierHint: next,
  };
}

export function formatMoney(amount: number, currency: string = DEFAULT_CURRENCY): string {
  const symbol = currency === "GBP" ? "£" : currency === "EUR" ? "€" : "$";
  return `${symbol}${amount.toFixed(2)}`;
}
