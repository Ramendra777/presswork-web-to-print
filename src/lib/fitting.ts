import { CanvasElement, DesignPayload, PlaceholderRule, Product } from "@/types";

export interface PrintAreaRect {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

/**
 * Computes the locked printable area inside the trim dimensions based on product safeMarginMm.
 */
export function getPrintArea(
  trimWidthMm: number,
  trimHeightMm: number,
  safeMarginMm: number
): PrintAreaRect {
  const margin = Math.max(1, Math.min(safeMarginMm, Math.min(trimWidthMm, trimHeightMm) * 0.2));
  return {
    xMm: margin,
    yMm: margin,
    widthMm: Math.max(4, trimWidthMm - margin * 2),
    heightMm: Math.max(4, trimHeightMm - margin * 2),
  };
}

/**
 * Clamps any canvas element strictly inside the producible print area so unprintable artwork
 * cannot be positioned outside safe bounds.
 */
export function clampElementToPrintArea(
  el: CanvasElement,
  printArea: PrintAreaRect
): CanvasElement {
  const widthMm = Math.max(4, Math.min(el.widthMm, printArea.widthMm));
  const heightMm = Math.max(4, Math.min(el.heightMm, printArea.heightMm));

  const maxX = printArea.xMm + printArea.widthMm - widthMm;
  const maxY = printArea.yMm + printArea.heightMm - heightMm;

  const xMm = Math.max(printArea.xMm, Math.min(el.xMm, maxX));
  const yMm = Math.max(printArea.yMm, Math.min(el.yMm, maxY));

  return {
    ...el,
    xMm: Number(xMm.toFixed(2)),
    yMm: Number(yMm.toFixed(2)),
    widthMm: Number(widthMm.toFixed(2)),
    heightMm: Number(heightMm.toFixed(2)),
    rotationDeg: ((el.rotationDeg % 360) + 360) % 360,
  };
}

/**
 * Estimates character width factor in mm per pt for geometric/sans typography and applies
 * shrink-to-fit, horizontal tracking, and min/max font size rules deterministically
 * (works identically in browser preview AND server-side PDF/PNG engine).
 */
export function computeFittedFontSizePt(params: {
  text: string;
  boxWidthMm: number;
  boxHeightMm: number;
  requestedFontSizePt: number;
  minFontSizePt: number;
  maxFontSizePt: number;
  letterSpacingEm: number;
  shrinkToFit: boolean;
}): { fittedFontSizePt: number; lines: string[]; truncated: boolean } {
  const {
    text,
    boxWidthMm,
    boxHeightMm,
    requestedFontSizePt,
    minFontSizePt,
    maxFontSizePt,
    letterSpacingEm,
    shrinkToFit,
  } = params;

  const cleanText = (text || "").trim() || " ";
  const minPt = Math.max(4, minFontSizePt || 6);
  const maxPt = Math.max(minPt, maxFontSizePt || 180);
  const targetPt = Math.min(maxPt, Math.max(minPt, requestedFontSizePt || maxPt));

  // 1 pt = 0.352778 mm. Average glyph advance ~0.58em + tracking.
  const ptToMm = 0.352778;
  const charAdvanceFactor = 0.58 + Math.max(-0.08, letterSpacingEm || 0);

  const fitsAtSize = (pt: number): { fits: boolean; lines: string[] } => {
    const lineHeightMm = pt * ptToMm * 1.18;
    const maxLines = Math.max(1, Math.floor(boxHeightMm / lineHeightMm));
    const avgCharWidthMm = Math.max(0.5, pt * ptToMm * charAdvanceFactor);
    const maxCharsPerLine = Math.max(1, Math.floor((boxWidthMm * 0.96) / avgCharWidthMm));

    const explicitLines = cleanText.split(/\r?\n/);
    const wrappedLines: string[] = [];

    for (const rawLine of explicitLines) {
      if (rawLine.length <= maxCharsPerLine) {
        wrappedLines.push(rawLine);
        continue;
      }
      // Word wrap if spaces exist; otherwise cannot wrap single token cleanly
      const words = rawLine.split(/\s+/);
      let current = "";
      for (const word of words) {
        if (word.length > maxCharsPerLine) {
          return { fits: false, lines: wrappedLines };
        }
        const candidate = current ? `${current} ${word}` : word;
        if (candidate.length <= maxCharsPerLine) {
          current = candidate;
        } else {
          if (current) wrappedLines.push(current);
          current = word;
        }
      }
      if (current) wrappedLines.push(current);
    }

    return {
      fits: wrappedLines.length <= maxLines,
      lines: wrappedLines,
    };
  };

  if (!shrinkToFit) {
    const attempt = fitsAtSize(targetPt);
    return {
      fittedFontSizePt: targetPt,
      lines: attempt.lines.length > 0 ? attempt.lines : [cleanText],
      truncated: !attempt.fits,
    };
  }

  for (let pt = Math.floor(targetPt); pt >= Math.ceil(minPt); pt -= 1) {
    const attempt = fitsAtSize(pt);
    if (attempt.fits) {
      return {
        fittedFontSizePt: pt,
        lines: attempt.lines,
        truncated: false,
      };
    }
  }

  const fallback = fitsAtSize(minPt);
  return {
    fittedFontSizePt: minPt,
    lines: fallback.lines.length > 0 ? fallback.lines : [cleanText],
    truncated: !fallback.fits,
  };
}

/**
 * Generates initial CanvasElements from a product's parameter-driven placeholders
 * scaled to the customer's chosen trim dimensions.
 */
export function buildDefaultElementsFromProduct(
  product: Product,
  trimWidthMm: number,
  trimHeightMm: number
): CanvasElement[] {
  const printArea = getPrintArea(trimWidthMm, trimHeightMm, product.safeMarginMm);

  return product.placeholders.map((rule: PlaceholderRule) => {
    const el: CanvasElement = {
      id: rule.id,
      type: "text",
      label: rule.label,
      fieldKey: rule.fieldKey,
      xMm: printArea.xMm + rule.relX * printArea.widthMm,
      yMm: printArea.yMm + rule.relY * printArea.heightMm,
      widthMm: Math.max(8, rule.relW * printArea.widthMm),
      heightMm: Math.max(6, rule.relH * printArea.heightMm),
      rotationDeg: 0,
      text: rule.defaultText,
      fontFamily: rule.fontFamily,
      fontSizePt: rule.maxFontSizePt,
      minFontSizePt: rule.minFontSizePt,
      maxFontSizePt: rule.maxFontSizePt,
      letterSpacingEm: rule.letterSpacingEm,
      shrinkToFit: rule.shrinkToFit,
      color: rule.color,
      align: rule.align,
      fontWeight: rule.fontWeight,
    };
    return clampElementToPrintArea(el, printArea);
  });
}

/**
 * Computes a 0-100 readiness score for a saved or ordered design.
 */
export function computeDesignReadinessScore(
  product: Product,
  trimWidthMm: number,
  trimHeightMm: number,
  design: DesignPayload
): number {
  if (design.mode === "upload") {
    if (!design.uploadedFile?.fileName) return 20;
    const ext = design.uploadedFile.fileName.split(".").pop()?.toLowerCase() ?? "";
    const validExt = ["pdf", "svg", "ai", "png"].includes(ext);
    return validExt ? 98 : 50;
  }

  if (!design.elements || design.elements.length === 0) return 35;

  const printArea = getPrintArea(trimWidthMm, trimHeightMm, product.safeMarginMm);
  let score = 100;

  for (const el of design.elements) {
    const outOfBounds =
      el.xMm < printArea.xMm - 0.1 ||
      el.yMm < printArea.yMm - 0.1 ||
      el.xMm + el.widthMm > printArea.xMm + printArea.widthMm + 0.1 ||
      el.yMm + el.heightMm > printArea.yMm + printArea.heightMm + 0.1;
    if (outOfBounds) score -= 25;

    if (el.type === "text") {
      const fitted = computeFittedFontSizePt({
        text: el.text ?? "",
        boxWidthMm: el.widthMm,
        boxHeightMm: el.heightMm,
        requestedFontSizePt: el.fontSizePt ?? 24,
        minFontSizePt: el.minFontSizePt ?? 6,
        maxFontSizePt: el.maxFontSizePt ?? 160,
        letterSpacingEm: el.letterSpacingEm ?? 0,
        shrinkToFit: el.shrinkToFit ?? true,
      });
      if (fitted.truncated) score -= 10;
    }
  }

  return Math.max(0, Math.min(100, score));
}
