import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { PricingBreakdown, ProductConfig, XeroInvoicePayload } from "@/types";

export async function generateInvoicePdf(params: {
  orderNumber: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  companyName: string;
  vatNumber: string;
  productName: string;
  divisionSlug: string;
  config: ProductConfig;
  pricing: PricingBreakdown;
  xeroPayload: XeroInvoicePayload;
  paymentIntentId: string;
}): Promise<Buffer> {
  const {
    orderNumber,
    createdAt,
    customerName,
    customerEmail,
    companyName,
    vatNumber,
    productName,
    divisionSlug,
    config,
    pricing,
    xeroPayload,
    paymentIntentId,
  } = params;

  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4 portrait
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);

  const ink = rgb(0.08, 0.08, 0.09);
  const muted = rgb(0.36, 0.37, 0.4);
  const accent = rgb(0.88, 0.32, 0.12);
  const border = rgb(0.87, 0.85, 0.82);

  // Header bar
  page.drawRectangle({ x: 42, y: 760, width: 511, height: 42, color: ink });
  page.drawText("PRESSWORK", { x: 56, y: 778, size: 16, font: bold, color: rgb(0.98, 0.98, 0.96) });
  page.drawText("TAX INVOICE & ORDER RECEIPT", {
    x: 345,
    y: 779,
    size: 10,
    font: mono,
    color: accent,
  });

  // Meta block
  page.drawText(`Invoice No: ${xeroPayload.InvoiceNumber}`, { x: 42, y: 725, size: 11, font: bold, color: ink });
  page.drawText(`Order Ref:  ${orderNumber}`, { x: 42, y: 709, size: 10, font: mono, color: muted });
  page.drawText(`Issue Date: ${new Date(createdAt).toISOString().slice(0, 10)}`, {
    x: 42,
    y: 693,
    size: 10,
    font: mono,
    color: muted,
  });
  page.drawText(`Payment Ref: ${paymentIntentId || "STRIPE_PAID"}`, {
    x: 42,
    y: 677,
    size: 9,
    font: mono,
    color: muted,
  });

  // Bill To
  page.drawText("BILL TO", { x: 350, y: 725, size: 9, font: bold, color: accent });
  page.drawText(companyName || customerName, { x: 350, y: 709, size: 11, font: bold, color: ink });
  page.drawText(customerName, { x: 350, y: 694, size: 10, font: sans, color: ink });
  page.drawText(customerEmail, { x: 350, y: 679, size: 9, font: sans, color: muted });
  if (vatNumber) {
    page.drawText(`VAT Reg: ${vatNumber}`, { x: 350, y: 664, size: 9, font: mono, color: muted });
  }

  // Divider
  page.drawLine({ start: { x: 42, y: 642 }, end: { x: 553, y: 642 }, thickness: 1, color: border });

  // Table Header
  page.drawRectangle({ x: 42, y: 608, width: 511, height: 24, color: rgb(0.95, 0.94, 0.92) });
  page.drawText("ITEM / SPECIFICATION", { x: 50, y: 616, size: 8.5, font: bold, color: ink });
  page.drawText("QTY", { x: 360, y: 616, size: 8.5, font: bold, color: ink });
  page.drawText("EX-VAT", { x: 420, y: 616, size: 8.5, font: bold, color: ink });
  page.drawText("INC-VAT", { x: 492, y: 616, size: 8.5, font: bold, color: ink });

  // Line Item
  page.drawText(productName, { x: 50, y: 582, size: 11, font: bold, color: ink });
  page.drawText(
    `Division: ${divisionSlug} | Size: ${config.widthMm} x ${config.heightMm} mm (${config.orientation})`,
    { x: 50, y: 566, size: 9, font: sans, color: muted }
  );
  page.drawText(
    `Material: ${pricing.materialName} | Volume Tier: ${pricing.discountLabel}`,
    { x: 50, y: 552, size: 9, font: sans, color: muted }
  );

  page.drawText(String(pricing.quantity), { x: 360, y: 582, size: 10, font: mono, color: ink });
  page.drawText(`£${pricing.subtotalExVat.toFixed(2)}`, { x: 420, y: 582, size: 10, font: mono, color: ink });
  page.drawText(`£${pricing.totalIncVat.toFixed(2)}`, { x: 492, y: 582, size: 10, font: bold, color: ink });

  page.drawLine({ start: { x: 42, y: 530 }, end: { x: 553, y: 530 }, thickness: 1, color: border });

  // Totals Summary
  const drawTotalRow = (label: string, value: string, yPos: number, isFinal = false) => {
    page.drawText(label, {
      x: 340,
      y: yPos,
      size: isFinal ? 12 : 10,
      font: isFinal ? bold : sans,
      color: isFinal ? ink : muted,
    });
    page.drawText(value, {
      x: 492,
      y: yPos,
      size: isFinal ? 12 : 10,
      font: isFinal ? bold : mono,
      color: isFinal ? accent : ink,
    });
  };

  drawTotalRow("Setup Fee (ex-VAT)", `£${pricing.setupFeeExVat.toFixed(2)}`, 502);
  drawTotalRow("Volume Savings", `-£${pricing.discountSavingsExVat.toFixed(2)}`, 484);
  drawTotalRow("Subtotal (ex-VAT)", `£${pricing.subtotalExVat.toFixed(2)}`, 466);
  drawTotalRow(`VAT (${Math.round(pricing.vatRate * 100)}%)`, `£${pricing.vatAmount.toFixed(2)}`, 448);

  page.drawLine({ start: { x: 340, y: 436 }, end: { x: 553, y: 436 }, thickness: 1.5, color: ink });
  drawTotalRow("TOTAL PAID (inc-VAT)", `£${pricing.totalIncVat.toFixed(2)}`, 416, true);

  // Xero Ready Footer
  page.drawRectangle({ x: 42, y: 64, width: 511, height: 52, color: rgb(0.95, 0.94, 0.92) });
  page.drawText(
    `Accounting Reference: Xero ${xeroPayload.Type} (${xeroPayload.InvoiceNumber}) · Account ${xeroPayload.LineItems[0]?.AccountCode || "200-PRT"} · TaxType ${xeroPayload.LineItems[0]?.TaxType || "OUTPUT2"}`,
    { x: 52, y: 94, size: 8, font: mono, color: muted }
  );
  page.drawText(
    "PRESSWORK Industrial Print House Ltd · Unit 4 Foundry Yard · VAT Reg GB100293844",
    { x: 52, y: 78, size: 8, font: sans, color: muted }
  );

  const bytes = await doc.save();
  return Buffer.from(bytes);
}
