import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

// Run tests against an isolated temporary SQLite database so seeded dev DB stays clean
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "presswork-test-"));
process.env.SQLITE_DB_PATH = path.join(tmpDir, "test.db");

import { getDb, listDivisions, listProducts } from "@/db";
import { calculatePricing } from "@/lib/pricing";
import { clampElementToPrintArea, computeFittedFontSizePt, getPrintArea } from "@/lib/fitting";
import { generateApprovedOrderPrintFiles } from "@/lib/print-engine";
import { generateInvoicePdf } from "@/lib/invoice-pdf";
import { xeroPayloadsToCsv } from "@/lib/xero";

async function run() {
  console.log("1. Initializing DB & verifying seed...");
  const db = getDb();
  const divisions = listDivisions();
  const products = listProducts();
  assert.equal(divisions.length, 6, "Must have 6 product divisions");
  assert.equal(products.length, 6, "Must have 6 parameter-driven products");

  console.log("2. Verifying pricing engine & volume discounts...");
  const raceProd = products.find((p) => p.divisionSlug === "race-event-numbers")!;
  const p25 = calculatePricing(raceProd, {
    productId: raceProd.id,
    widthMm: 210,
    heightMm: 148,
    orientation: "landscape",
    materialId: raceProd.materials[0].id,
    quantity: 25,
  });
  const p150 = calculatePricing(raceProd, {
    productId: raceProd.id,
    widthMm: 210,
    heightMm: 148,
    orientation: "landscape",
    materialId: raceProd.materials[0].id,
    quantity: 150,
  });
  assert.equal(p25.discountPercent, 0);
  assert.equal(p150.discountPercent, 18, "150 units should qualify for 100+ (-18%) tier");
  assert.ok(p150.unitIncVat < p25.unitIncVat, "Per-unit price must drop with volume");
  assert.equal(
    Number((p150.subtotalExVat + p150.vatAmount).toFixed(2)),
    p150.totalIncVat
  );

  console.log("3. Verifying print-area clamping & shrink-to-fit rules...");
  const area = getPrintArea(210, 148, 7);
  const clamped = clampElementToPrintArea(
    {
      id: "test-el",
      type: "text",
      xMm: -40,
      yMm: 500,
      widthMm: 90,
      heightMm: 40,
      rotationDeg: 0,
      text: "OUT OF BOUNDS",
    },
    area
  );
  assert.ok(clamped.xMm >= area.xMm, "Element X must be clamped inside print area");
  assert.ok(
    clamped.yMm + clamped.heightMm <= area.yMm + area.heightMm + 0.01,
    "Element bottom must be clamped inside print area"
  );

  const fittedLong = computeFittedFontSizePt({
    text: "MAXIMILIAN VON HOHENZOLLERN · ULTRA MARATHON",
    boxWidthMm: 140,
    boxHeightMm: 18,
    requestedFontSizePt: 36,
    minFontSizePt: 8,
    maxFontSizePt: 36,
    letterSpacingEm: 0.05,
    shrinkToFit: true,
  });
  assert.ok(
    fittedLong.fittedFontSizePt < 36 && fittedLong.fittedFontSizePt >= 8,
    `Long text should shrink below 36pt (got ${fittedLong.fittedFontSizePt}pt)`
  );

  console.log("4. Verifying Approval Gate blocks unapproved order (ORD-10041)...");
  await assert.rejects(
    () => generateApprovedOrderPrintFiles("ord-10041"),
    /APPROVAL_GATE_LOCKED/,
    "Unapproved proof must block print-file generation"
  );

  console.log("5. Verifying server-side PDF/PNG output on approved order (ORD-10038)...");
  const mtbResult = await generateApprovedOrderPrintFiles("ord-10038");
  assert.equal(mtbResult.generatedCount, 3, "Master PNG + Master PDF + ZIP bundle");
  const masterPdf = mtbResult.files.find((f) => f.fileType === "PDF")!;
  assert.match(masterPdf.fileName, /^ORD-10038_mtb-boards_\d{8}_Master\.pdf$/);
  const pdfBytes = fs.readFileSync(path.join(process.cwd(), masterPdf.relativePath));
  assert.equal(pdfBytes.subarray(0, 4).toString("utf8"), "%PDF");

  console.log("6. Approving ORD-10041 & verifying 4-row CSV merge output...");
  db.prepare("UPDATE proofs SET status = 'APPROVED' WHERE order_id = 'ord-10041'").run();
  const csvResult = await generateApprovedOrderPrintFiles("ord-10041");
  // Master PNG + Master PDF + (4 rows * 2 files) + 1 ZIP = 11 files
  assert.equal(csvResult.generatedCount, 11, "Expected 11 files for 4-row CSV merge");

  console.log("7. Verifying invoice PDF & Xero CSV export...");
  const ordRow = db
    .prepare(
      `SELECT o.*, u.full_name, u.email, u.company_name, u.vat_number
       FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = 'ord-10038'`
    )
    .get() as Record<string, unknown>;
  const xeroPayload = JSON.parse(String(ordRow.xero_payload_json));
  const invPdf = await generateInvoicePdf({
    orderNumber: String(ordRow.order_number),
    createdAt: String(ordRow.created_at),
    customerName: String(ordRow.full_name),
    customerEmail: String(ordRow.email),
    companyName: String(ordRow.company_name),
    vatNumber: String(ordRow.vat_number),
    productName: String(ordRow.product_name),
    divisionSlug: String(ordRow.division_slug),
    config: JSON.parse(String(ordRow.config_json)),
    pricing: JSON.parse(String(ordRow.pricing_json)),
    xeroPayload,
    paymentIntentId: String(ordRow.payment_intent_id),
  });
  assert.equal(invPdf.subarray(0, 4).toString("utf8"), "%PDF");

  const xeroCsv = xeroPayloadsToCsv([xeroPayload]);
  assert.ok(xeroCsv.includes("*InvoiceNumber") && xeroCsv.includes("INV-ORD-10038"));

  console.log("ALL ENGINE & GATE CHECKS PASSED!");
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

run().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
