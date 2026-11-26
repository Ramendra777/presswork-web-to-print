import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Resvg } from "@resvg/resvg-js";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import JSZip from "jszip";
import { getDb } from "@/db";
import { computeFittedFontSizePt, getPrintArea } from "@/lib/fitting";
import { CanvasElement, DesignPayload, Product, ProductConfig } from "@/types";

const MM_TO_PT = 72 / 25.4;

function escapeXml(str: string): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeFilenameToken(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 28) || "Item";
}

function resolveCsvRowElements(
  elements: CanvasElement[],
  row?: Record<string, string>
): CanvasElement[] {
  if (!row) return elements;
  return elements.map((el) => {
    if (el.type !== "text") return el;
    let nextText = el.text ?? "";
    if (el.fieldKey && row[el.fieldKey] !== undefined && row[el.fieldKey] !== "") {
      nextText = String(row[el.fieldKey]);
    } else {
      for (const [k, v] of Object.entries(row)) {
        nextText = nextText.replaceAll(`{{${k}}}`, v ?? "");
      }
    }
    return { ...el, text: nextText };
  });
}

/**
 * Renders an accurate, print-geometry SVG at exact bleed + trim dimensions in millimetres.
 * Used both for real-time proof previews (`v1`, `v2`) and server-side PNG/PDF rasterisation.
 */
export function buildProductionSvg(params: {
  product: Product;
  config: ProductConfig;
  design: DesignPayload;
  rowOverride?: Record<string, string>;
  includeProofGuides?: boolean;
}): string {
  const { product, config, design, rowOverride, includeProofGuides = false } = params;
  const trimW = config.widthMm;
  const trimH = config.heightMm;
  const bleed = product.bleedMm;
  const totalW = trimW + bleed * 2;
  const totalH = trimH + bleed * 2;
  const printArea = getPrintArea(trimW, trimH, product.safeMarginMm);

  const bgColor = design.backgroundColor || "#FAF9F6";

  let innerSvg = "";

  if (design.mode === "upload" && design.uploadedFile?.previewDataUrl) {
    const dataUrl = design.uploadedFile.previewDataUrl;
    if (dataUrl.startsWith("data:image/")) {
      innerSvg = `<image href="${escapeXml(dataUrl)}" x="${bleed + printArea.xMm}" y="${bleed + printArea.yMm}" width="${printArea.widthMm}" height="${printArea.heightMm}" preserveAspectRatio="xMidYMid meet" />`;
    } else {
      innerSvg = `
        <rect x="${bleed + printArea.xMm}" y="${bleed + printArea.yMm}" width="${printArea.widthMm}" height="${printArea.heightMm}" fill="#F3F1EC" stroke="#141517" stroke-width="0.4" />
        <text x="${totalW / 2}" y="${totalH / 2 - 4}" fill="#141517" font-family="sans-serif" font-size="6" font-weight="700" text-anchor="middle">UPLOADED ARTWORK FILE</text>
        <text x="${totalW / 2}" y="${totalH / 2 + 5}" fill="#E05220" font-family="monospace" font-size="4.5" text-anchor="middle">${escapeXml(design.uploadedFile.fileName)}</text>
      `;
    }
  } else {
    const elements = resolveCsvRowElements(design.elements || [], rowOverride);
    innerSvg = elements
      .map((el) => {
        const x = bleed + el.xMm;
        const y = bleed + el.yMm;
        const cx = x + el.widthMm / 2;
        const cy = y + el.heightMm / 2;
        const transform = el.rotationDeg
          ? ` transform="rotate(${el.rotationDeg} ${cx.toFixed(2)} ${cy.toFixed(2)})"`
          : "";

        if (el.type === "image" && el.srcDataUrl) {
          return `<image href="${escapeXml(el.srcDataUrl)}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${el.widthMm.toFixed(2)}" height="${el.heightMm.toFixed(2)}" opacity="${el.opacity ?? 1}" preserveAspectRatio="xMidYMid meet"${transform} />`;
        }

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

        // 1pt = 0.352778 mm in SVG coordinate space (1 userUnit = 1mm)
        const fontSizeMm = fitted.fittedFontSizePt * 0.352778;
        const lineHeightMm = fontSizeMm * 1.18;
        const totalTextH = fitted.lines.length * lineHeightMm;
        const startY = cy - totalTextH / 2 + lineHeightMm * 0.55;

        const anchor =
          el.align === "left" ? "start" : el.align === "right" ? "end" : "middle";
        const textX =
          el.align === "left"
            ? x + 1
            : el.align === "right"
            ? x + el.widthMm - 1
            : cx;

        const letterSpacingMm = fontSizeMm * (el.letterSpacingEm ?? 0);

        const tspans = fitted.lines
          .map(
            (line, idx) =>
              `<tspan x="${textX.toFixed(2)}" y="${(startY + idx * lineHeightMm).toFixed(2)}">${escapeXml(line)}</tspan>`
          )
          .join("");

        return `<text fill="${escapeXml(el.color || "#141517")}" font-family="Helvetica, Arial, sans-serif" font-weight="${el.fontWeight ?? 700}" font-size="${fontSizeMm.toFixed(2)}" letter-spacing="${letterSpacingMm.toFixed(3)}" text-anchor="${anchor}"${transform}>${tspans}</text>`;
      })
      .join("\n");
  }

  const guidesSvg = includeProofGuides
    ? `
      <rect x="${bleed}" y="${bleed}" width="${trimW}" height="${trimH}" fill="none" stroke="#E05220" stroke-width="0.35" stroke-dasharray="1.6 1.2" />
      <rect x="${bleed + printArea.xMm}" y="${bleed + printArea.yMm}" width="${printArea.widthMm}" height="${printArea.heightMm}" fill="none" stroke="#1D6B52" stroke-width="0.28" stroke-dasharray="1 1" />
    `
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}mm" height="${totalH}mm">
  <rect x="0" y="0" width="${totalW}" height="${totalH}" fill="${escapeXml(bgColor)}" />
  ${innerSvg}
  ${guidesSvg}
</svg>`;
}

/**
 * Renders SVG to a high-resolution PNG buffer using Resvg at the product's exact DPI
 * (capped at 4200px longest side to guarantee fast server execution across large banners).
 */
export function renderSvgToHighResPng(
  svgString: string,
  totalWidthMm: number,
  totalHeightMm: number,
  dpi: number
): Buffer {
  const idealPxW = Math.round((totalWidthMm / 25.4) * dpi);
  const idealPxH = Math.round((totalHeightMm / 25.4) * dpi);
  const maxDim = Math.max(idealPxW, idealPxH);
  const scale = maxDim > 4200 ? 4200 / maxDim : 1;
  const targetWidthPx = Math.max(300, Math.round(idealPxW * scale));

  const resvg = new Resvg(svgString, {
    fitTo: {
      mode: "width",
      value: targetWidthPx,
    },
    font: {
      loadSystemFonts: true,
    },
  });
  const rendered = resvg.render();
  return Buffer.from(rendered.asPng());
}

/**
 * Generates a print-ready PDF with exact bleed box, trim box, corner crop marks,
 * production slug header, and embedded high-resolution artwork.
 */
export async function buildPrintReadyPdf(params: {
  pngBuffer: Buffer;
  orderNumber: string;
  productType: string;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  dpi: number;
  rowLabel?: string;
}): Promise<Buffer> {
  const { pngBuffer, orderNumber, productType, widthMm, heightMm, bleedMm, dpi, rowLabel } =
    params;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${orderNumber} - ${productType}`);
  pdfDoc.setCreator("PRESSWORK Server Print Engine");
  pdfDoc.setProducer("PRESSWORK Web-to-Print Platform");

  const cropPadMm = Math.max(6, bleedMm + 4);
  const pageWidthMm = widthMm + cropPadMm * 2;
  const pageHeightMm = heightMm + cropPadMm * 2;

  const pageW = pageWidthMm * MM_TO_PT;
  const pageH = pageHeightMm * MM_TO_PT;
  const page = pdfDoc.addPage([pageW, pageH]);

  const bleedOriginX = (cropPadMm - bleedMm) * MM_TO_PT;
  const bleedOriginY = (cropPadMm - bleedMm) * MM_TO_PT;
  const bleedW = (widthMm + bleedMm * 2) * MM_TO_PT;
  const bleedH = (heightMm + bleedMm * 2) * MM_TO_PT;

  const trimOriginX = cropPadMm * MM_TO_PT;
  const trimOriginY = cropPadMm * MM_TO_PT;
  const trimW = widthMm * MM_TO_PT;
  const trimH = heightMm * MM_TO_PT;

  page.setBleedBox(bleedOriginX, bleedOriginY, bleedW, bleedH);
  page.setTrimBox(trimOriginX, trimOriginY, trimW, trimH);

  const embeddedPng = await pdfDoc.embedPng(pngBuffer);
  page.drawImage(embeddedPng, {
    x: bleedOriginX,
    y: bleedOriginY,
    width: bleedW,
    height: bleedH,
  });

  // Draw crisp 4-corner trim crop marks outside the bleed area
  const markLen = 4.5 * MM_TO_PT;
  const markGap = (bleedMm + 0.8) * MM_TO_PT;
  const black = rgb(0.08, 0.08, 0.09);

  const corners = [
    { x: trimOriginX, y: trimOriginY, dx: -1, dy: -1 },
    { x: trimOriginX + trimW, y: trimOriginY, dx: 1, dy: -1 },
    { x: trimOriginX, y: trimOriginY + trimH, dx: -1, dy: 1 },
    { x: trimOriginX + trimW, y: trimOriginY + trimH, dx: 1, dy: 1 },
  ];

  for (const c of corners) {
    // Horizontal mark
    page.drawLine({
      start: { x: c.x + c.dx * markGap, y: c.y },
      end: { x: c.x + c.dx * (markGap + markLen), y: c.y },
      thickness: 0.5,
      color: black,
    });
    // Vertical mark
    page.drawLine({
      start: { x: c.x, y: c.y + c.dy * markGap },
      end: { x: c.x, y: c.y + c.dy * (markGap + markLen) },
      thickness: 0.5,
      color: black,
    });
  }

  // Technical production slug line below trim box
  const monoFont = await pdfDoc.embedFont(StandardFonts.Courier);
  const slugText = `${orderNumber} | ${productType} | ${widthMm}x${heightMm}mm | BLEED ${bleedMm}mm | ${dpi}DPI${
    rowLabel ? ` | VAR: ${rowLabel}` : ""
  }`;
  page.drawText(slugText, {
    x: trimOriginX,
    y: Math.max(4, trimOriginY - (bleedMm + 3.8) * MM_TO_PT),
    size: 6.5,
    font: monoFont,
    color: rgb(0.32, 0.34, 0.37),
  });

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}

/**
 * Checks the Approval Gate and generates all production print files (Master PDF & PNG,
 * plus per-row CSV variable-data PDFs/PNGs and a combined ZIP bundle) inside
 * `storage/orders/<OrderID>/` following `OrderID_ProductType_Date_Output`.
 */
export async function generateApprovedOrderPrintFiles(orderId: string): Promise<{
  generatedCount: number;
  files: Array<{
    id: string;
    fileType: string;
    fileName: string;
    relativePath: string;
    fileSizeBytes: number;
    rowIndex: number | null;
    rowLabel: string;
  }>;
}> {
  const db = getDb();

  const orderRow = db
    .prepare("SELECT * FROM orders WHERE id = ? LIMIT 1")
    .get(orderId) as Record<string, unknown> | undefined;
  if (!orderRow) {
    throw new Error("Order not found");
  }

  // Enforce Approval Gate: latest proof MUST be APPROVED
  const latestProof = db
    .prepare(
      "SELECT * FROM proofs WHERE order_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get(orderId) as Record<string, unknown> | undefined;

  if (!latestProof || latestProof.status !== "APPROVED") {
    throw new Error(
      "APPROVAL_GATE_LOCKED: Print-ready files unlock only after the latest proof is approved."
    );
  }

  const productRow = db
    .prepare(
      `SELECT p.*, d.slug AS division_slug, d.name AS division_name
       FROM products p JOIN divisions d ON d.id = p.division_id
       WHERE p.id = ? LIMIT 1`
    )
    .get(String(orderRow.product_id)) as Record<string, unknown> | undefined;
  if (!productRow) {
    throw new Error("Product definition not found");
  }

  const product: Product = {
    id: String(productRow.id),
    divisionId: String(productRow.division_id),
    divisionSlug: String(productRow.division_slug),
    divisionName: String(productRow.division_name),
    slug: String(productRow.slug),
    name: String(productRow.name),
    summary: String(productRow.summary),
    baseSetupFee: Number(productRow.base_setup_fee),
    ratePerCm2: Number(productRow.rate_per_cm2),
    unitBaseCost: Number(productRow.unit_base_cost),
    minWidthMm: Number(productRow.min_width_mm),
    maxWidthMm: Number(productRow.max_width_mm),
    minHeightMm: Number(productRow.min_height_mm),
    maxHeightMm: Number(productRow.max_height_mm),
    defaultWidthMm: Number(productRow.default_width_mm),
    defaultHeightMm: Number(productRow.default_height_mm),
    safeMarginMm: Number(productRow.safe_margin_mm),
    bleedMm: Number(productRow.bleed_mm),
    dpi: Number(productRow.dpi),
    supportsCsvMerge: Boolean(productRow.supports_csv_merge),
    materials: JSON.parse(String(productRow.materials_json)),
    orientations: JSON.parse(String(productRow.orientations_json)),
    volumeTiers: JSON.parse(String(productRow.volume_tiers_json)),
    placeholders: JSON.parse(String(productRow.placeholders_json)),
    presetSizes: JSON.parse(String(productRow.preset_sizes_json)),
    specs: JSON.parse(String(productRow.specs_json)),
    active: Boolean(productRow.active),
  };

  const config: ProductConfig = JSON.parse(String(orderRow.config_json));
  const design: DesignPayload = JSON.parse(
    String(latestProof.design_snapshot_json || orderRow.design_json)
  );

  const orderNumber = String(orderRow.order_number);
  const productTypeToken = sanitizeFilenameToken(String(orderRow.division_slug));
  const dateToken = new Date(String(orderRow.created_at))
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, "");
  const basePrefix = `${orderNumber}_${productTypeToken}_${dateToken}`;

  const orderStorageDir = path.join(process.cwd(), "storage", "orders", orderNumber);
  fs.mkdirSync(orderStorageDir, { recursive: true });

  // Clean previous print_files for this order before regenerating for the newly approved proof
  db.prepare("DELETE FROM print_files WHERE order_id = ?").run(orderId);

  const totalW = config.widthMm + product.bleedMm * 2;
  const totalH = config.heightMm + product.bleedMm * 2;

  const zip = new JSZip();
  const createdFiles: Array<{
    id: string;
    fileType: "PDF" | "PNG" | "CSV_ROW_PDF" | "CSV_ROW_PNG" | "BUNDLE_ZIP";
    fileName: string;
    relativePath: string;
    fileSizeBytes: number;
    rowIndex: number | null;
    rowLabel: string;
  }> = [];

  const persistFile = (
    fileName: string,
    buf: Buffer,
    fileType: "PDF" | "PNG" | "CSV_ROW_PDF" | "CSV_ROW_PNG" | "BUNDLE_ZIP",
    rowIndex: number | null = null,
    rowLabel = ""
  ) => {
    const absPath = path.join(orderStorageDir, fileName);
    fs.writeFileSync(absPath, buf);
    const relativePath = path.join("storage", "orders", orderNumber, fileName);
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO print_files (id, order_id, proof_id, file_type, row_index, row_label, file_name, relative_path, file_size_bytes, dpi, bleed_mm)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      orderId,
      String(latestProof.id),
      fileType,
      rowIndex,
      rowLabel,
      fileName,
      relativePath,
      buf.byteLength,
      product.dpi,
      product.bleedMm
    );
    createdFiles.push({
      id,
      fileType,
      fileName,
      relativePath,
      fileSizeBytes: buf.byteLength,
      rowIndex,
      rowLabel,
    });
    if (fileType !== "BUNDLE_ZIP") {
      zip.file(fileName, buf);
    }
  };

  // 1. Master Print-Ready PNG & PDF
  const masterSvg = buildProductionSvg({
    product,
    config,
    design,
    includeProofGuides: false,
  });
  const masterPng = renderSvgToHighResPng(masterSvg, totalW, totalH, product.dpi);
  const masterPdf = await buildPrintReadyPdf({
    pngBuffer: masterPng,
    orderNumber,
    productType: productTypeToken,
    widthMm: config.widthMm,
    heightMm: config.heightMm,
    bleedMm: product.bleedMm,
    dpi: product.dpi,
  });

  persistFile(`${basePrefix}_Master.png`, masterPng, "PNG");
  persistFile(`${basePrefix}_Master.pdf`, masterPdf, "PDF");

  // 2. CSV Variable-Data Merge (one artwork file per row for race numbers & bulk jobs)
  const csvRows = design.csvData?.rows ?? [];
  for (let i = 0; i < csvRows.length; i++) {
    const row = csvRows[i];
    const primaryVal =
      row.bib_number ||
      row.number ||
      Object.values(row)[0] ||
      `Row${i + 1}`;
    const rowToken = sanitizeFilenameToken(String(primaryVal));
    const rowPadded = String(i + 1).padStart(3, "0");

    const rowSvg = buildProductionSvg({
      product,
      config,
      design,
      rowOverride: row,
      includeProofGuides: false,
    });
    const rowPng = renderSvgToHighResPng(rowSvg, totalW, totalH, product.dpi);
    const rowPdf = await buildPrintReadyPdf({
      pngBuffer: rowPng,
      orderNumber,
      productType: productTypeToken,
      widthMm: config.widthMm,
      heightMm: config.heightMm,
      bleedMm: product.bleedMm,
      dpi: product.dpi,
      rowLabel: `${rowPadded}-${rowToken}`,
    });

    persistFile(
      `${basePrefix}_Row${rowPadded}_${rowToken}.png`,
      rowPng,
      "CSV_ROW_PNG",
      i + 1,
      String(primaryVal)
    );
    persistFile(
      `${basePrefix}_Row${rowPadded}_${rowToken}.pdf`,
      rowPdf,
      "CSV_ROW_PDF",
      i + 1,
      String(primaryVal)
    );
  }

  // 3. Combined Production ZIP Bundle
  const zipBuffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  persistFile(`${basePrefix}_ProductionBundle.zip`, zipBuffer, "BUNDLE_ZIP");

  return {
    generatedCount: createdFiles.length,
    files: createdFiles,
  };
}
