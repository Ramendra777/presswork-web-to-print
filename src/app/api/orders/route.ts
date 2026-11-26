import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import Stripe from "stripe";
import { z } from "zod";
import { getDb, getProductByIdOrSlug } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";
import { computeDesignReadinessScore, clampElementToPrintArea, getPrintArea } from "@/lib/fitting";
import { calculatePricing, clampProductDimensions, resolveOrientedDimensions } from "@/lib/pricing";
import { buildProductionSvg } from "@/lib/print-engine";
import { sendNotificationEmail } from "@/lib/email";
import { buildXeroInvoicePayload } from "@/lib/xero";
import { DesignPayload, ProductConfig } from "@/types";

export async function GET(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const scope = req.nextUrl.searchParams.get("scope");
  const isAdminView = user.role === "admin" && scope === "admin";

  const statusFilter = req.nextUrl.searchParams.get("status") || "";
  const divisionFilter = req.nextUrl.searchParams.get("division") || "";
  const searchFilter = req.nextUrl.searchParams.get("q") || "";
  const dateFrom = req.nextUrl.searchParams.get("dateFrom") || "";
  const dateTo = req.nextUrl.searchParams.get("dateTo") || "";
  const archivedParam = req.nextUrl.searchParams.get("archived");

  let sql = `
    SELECT o.*, u.full_name AS customer_name, u.email AS customer_email, u.company_name AS customer_company
    FROM orders o
    JOIN users u ON u.id = o.user_id
    WHERE 1=1
  `;
  const params: (string | number)[] = [];

  if (!isAdminView) {
    // Strict customer isolation: never expose other customers' orders
    sql += " AND o.user_id = ?";
    params.push(user.id);
  } else {
    if (statusFilter) {
      sql += " AND o.pipeline_stage = ?";
      params.push(statusFilter);
    }
    if (divisionFilter) {
      sql += " AND o.division_slug = ?";
      params.push(divisionFilter);
    }
    if (archivedParam === "0" || archivedParam === "1") {
      sql += " AND o.archived = ?";
      params.push(Number(archivedParam));
    }
    if (dateFrom) {
      sql += " AND date(o.created_at) >= date(?)";
      params.push(dateFrom);
    }
    if (dateTo) {
      sql += " AND date(o.created_at) <= date(?)";
      params.push(dateTo);
    }
    if (searchFilter.trim()) {
      const like = `%${searchFilter.trim()}%`;
      sql +=
        " AND (o.order_number LIKE ? OR o.product_name LIKE ? OR u.full_name LIKE ? OR u.email LIKE ? OR u.company_name LIKE ?)";
      params.push(like, like, like, like, like);
    }
  }

  sql += " ORDER BY o.created_at DESC";
  const orderRows = await db.all<Record<string, unknown>>(sql, ...params);

  const enriched = await Promise.all(
    orderRows.map(async (o) => {
      const orderId = String(o.id);
      const proofs = (
        await db.all<Record<string, unknown>>(
          "SELECT * FROM proofs WHERE order_id = ? ORDER BY version_number DESC",
          orderId
        )
      ).map((p) => ({
        id: String(p.id),
        versionNumber: Number(p.version_number),
        status: String(p.status),
        previewSvg: String(p.preview_svg),
        customerFeedback: String(p.customer_feedback),
        adminNote: String(p.admin_note),
        createdAt: String(p.created_at),
      }));

      const approvalLogs = (
        await db.all<Record<string, unknown>>(
          "SELECT * FROM approval_logs WHERE order_id = ? ORDER BY created_at DESC",
          orderId
        )
      ).map((l) => ({
        id: String(l.id),
        versionNumber: Number(l.version_number),
        action: String(l.action),
        actorName: String(l.actor_name),
        actorEmail: String(l.actor_email),
        comment: String(l.comment),
        createdAt: String(l.created_at),
      }));

      const latestProof = proofs[0] ?? null;
      const isProductionUnlocked = latestProof?.status === "APPROVED";

      // Customers NEVER see production print_files records; only admin receives file metadata
      let printFiles: Array<Record<string, unknown>> = [];
      if (isAdminView) {
        printFiles = (
          await db.all<Record<string, unknown>>(
            "SELECT id, file_type, row_index, row_label, file_name, file_size_bytes, dpi, bleed_mm, created_at FROM print_files WHERE order_id = ? ORDER BY file_type ASC, row_index ASC",
            orderId
          )
        ).map((f) => ({
          id: String(f.id),
          fileType: String(f.file_type),
          rowIndex: f.row_index !== null ? Number(f.row_index) : null,
          rowLabel: String(f.row_label ?? ""),
          fileName: String(f.file_name),
          fileSizeBytes: Number(f.file_size_bytes),
          dpi: Number(f.dpi),
          bleedMm: Number(f.bleed_mm),
          createdAt: String(f.created_at),
        }));
      }

      return {
        id: orderId,
        orderNumber: String(o.order_number),
        productId: String(o.product_id),
        divisionSlug: String(o.division_slug),
        productName: String(o.product_name),
        pipelineStage: String(o.pipeline_stage),
        config: JSON.parse(String(o.config_json)),
        pricing: JSON.parse(String(o.pricing_json)),
        design: JSON.parse(String(o.design_json)),
        paymentStatus: String(o.payment_status),
        paymentProvider: String(o.payment_provider),
        paymentIntentId: String(o.payment_intent_id),
        xeroInvoiceId: String(o.xero_invoice_id),
        ...(isAdminView ? { xeroPayload: JSON.parse(String(o.xero_payload_json)) } : {}),
        notes: String(o.notes),
        archived: Boolean(o.archived),
        createdAt: String(o.created_at),
        updatedAt: String(o.updated_at),
        customerName: String(o.customer_name),
        customerEmail: String(o.customer_email),
        customerCompany: String(o.customer_company),
        latestProof,
        proofs,
        approvalLogs,
        isProductionUnlocked,
        ...(isAdminView ? { printFiles } : {}),
      };
    })
  );

  return NextResponse.json({ orders: enriched });
}

const createOrderSchema = z.object({
  productId: z.string().min(1),
  config: z.object({
    productId: z.string(),
    widthMm: z.number().positive(),
    heightMm: z.number().positive(),
    orientation: z.enum(["landscape", "portrait", "square"]),
    materialId: z.string().min(1),
    quantity: z.number().int().min(1).max(100000),
  }),
  design: z.any(),
  designName: z.string().optional(),
  saveDesign: z.boolean().optional().default(true),
  isQuoteOnly: z.boolean().optional().default(false),
  notes: z.string().max(1000).optional().default(""),
  paymentMethodToken: z.string().optional().default("pm_card_visa"),
});

export async function POST(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return NextResponse.json(
      { error: "Please sign in or register to place an order." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid order payload." },
        { status: 400 }
      );
    }

    const product = await getProductByIdOrSlug(parsed.data.productId);
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    // Server-side dimension clamping & pricing recomputation
    const oriented = resolveOrientedDimensions(
      parsed.data.config.widthMm,
      parsed.data.config.heightMm,
      parsed.data.config.orientation
    );
    const clamped = clampProductDimensions(product, oriented.widthMm, oriented.heightMm);
    const config: ProductConfig = {
      ...parsed.data.config,
      productId: product.id,
      widthMm: clamped.widthMm,
      heightMm: clamped.heightMm,
    };

    const pricing = calculatePricing(product, config);

    // Enforce print-area constraints on every canvas element server-side
    const rawDesign = parsed.data.design as DesignPayload;
    const printArea = getPrintArea(config.widthMm, config.heightMm, product.safeMarginMm);
    const sanitizedDesign: DesignPayload = {
      mode: rawDesign?.mode === "upload" ? "upload" : "designer",
      backgroundColor: rawDesign?.backgroundColor || "#FAF9F6",
      elements: Array.isArray(rawDesign?.elements)
        ? rawDesign.elements.map((el) => clampElementToPrintArea(el, printArea))
        : [],
      uploadedFile: rawDesign?.uploadedFile,
      csvData: rawDesign?.csvData,
      readinessScore: 100,
    };
    sanitizedDesign.readinessScore = computeDesignReadinessScore(
      product,
      config.widthMm,
      config.heightMm,
      sanitizedDesign
    );

    // Per-order transactional payment processing (Stripe SDK when key provided, else PCI test gateway)
    let paymentProvider = "stripe_test";
    let paymentIntentId = `pi_test_${crypto.randomBytes(8).toString("hex")}`;
    let paymentStatus = parsed.data.isQuoteOnly ? "QUOTE_PENDING" : "PAID";

    if (!parsed.data.isQuoteOnly && process.env.STRIPE_SECRET_KEY) {
      try {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
        const intent = await stripe.paymentIntents.create({
          amount: Math.round(pricing.totalIncVat * 100),
          currency: pricing.currency.toLowerCase(),
          payment_method: parsed.data.paymentMethodToken || "pm_card_visa",
          confirm: true,
          automatic_payment_methods: { enabled: true, allow_redirects: "never" },
          metadata: {
            customerId: user.id,
            productSlug: product.slug,
            quantity: String(config.quantity),
          },
        });
        paymentProvider = "stripe";
        paymentIntentId = intent.id;
        paymentStatus = intent.status === "succeeded" ? "PAID" : "PENDING";
      } catch (stripeErr) {
        console.error("[Stripe PaymentIntent Error]", stripeErr);
        return NextResponse.json(
          { error: "Payment gateway declined or failed. Please retry." },
          { status: 402 }
        );
      }
    }

    const db = await getDb();
    const orderId = `ord-${crypto.randomUUID().slice(0, 10)}`;
    const randomNum = 10050 + Math.floor(Math.random() * 89000);
    const orderNumber = `ORD-${randomNum}`;
    const pipelineStage = parsed.data.isQuoteOnly ? "QUOTE" : "PROOF";

    const xeroPayload = buildXeroInvoicePayload({
      orderNumber,
      customerName: user.fullName,
      customerEmail: user.email,
      vatNumber: user.vatNumber,
      product,
      config,
      pricing,
    });

    const proofSvg = buildProductionSvg({
      product,
      config,
      design: sanitizedDesign,
      rowOverride: sanitizedDesign.csvData?.rows?.[0],
      includeProofGuides: true,
    });

    await db.run(
      `INSERT INTO orders (
        id, order_number, user_id, organization_id, product_id, division_slug, product_name,
        pipeline_stage, config_json, pricing_json, design_json,
        payment_status, payment_provider, payment_intent_id, xero_invoice_id, xero_payload_json, notes, archived
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      orderId,
      orderNumber,
      user.id,
      user.organizationId,
      product.id,
      product.divisionSlug,
      product.name,
      pipelineStage,
      JSON.stringify(config),
      JSON.stringify(pricing),
      JSON.stringify(sanitizedDesign),
      paymentStatus,
      paymentProvider,
      paymentIntentId,
      xeroPayload.InvoiceNumber,
      JSON.stringify(xeroPayload),
      parsed.data.notes || ""
    );

    const proofId = `prf-${crypto.randomUUID().slice(0, 10)}`;
    await db.run(
      `INSERT INTO proofs (id, order_id, version_number, status, preview_svg, design_snapshot_json, admin_note, created_by_user_id)
       VALUES (?, ?, 1, 'PENDING_REVIEW', ?, ?, ?, ?)`,
      proofId,
      orderId,
      proofSvg,
      JSON.stringify(sanitizedDesign),
      `Auto-generated v1 pre-press proof (${config.widthMm}x${config.heightMm}mm, ${product.bleedMm}mm bleed, ${product.dpi} DPI).`,
      user.id
    );

    if (parsed.data.saveDesign) {
      const cleanSvg = buildProductionSvg({
        product,
        config,
        design: sanitizedDesign,
        includeProofGuides: false,
      });
      await db.run(
        `INSERT INTO saved_designs (id, user_id, product_id, name, config_json, design_json, readiness_score, thumbnail_svg)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        `dsn-${crypto.randomUUID().slice(0, 10)}`,
        user.id,
        product.id,
        parsed.data.designName?.trim() || `${product.name} (${orderNumber})`,
        JSON.stringify(config),
        JSON.stringify(sanitizedDesign),
        sanitizedDesign.readinessScore,
        cleanSvg
      );
    }

    await sendNotificationEmail({
      recipientEmail: user.email,
      recipientName: user.fullName,
      subject: `[PRESSWORK] Order ${orderNumber} Confirmed — Proof v1 Ready`,
      bodyText: `Hi ${user.fullName},\n\nYour order ${orderNumber} (${product.name}, Qty ${config.quantity}, Total £${pricing.totalIncVat.toFixed(2)} inc VAT) has been received.\nProof v1 is ready for review in your Customer Dashboard.\n\nRegards,\nPRESSWORK Production`,
      eventType: "ORDER_CREATED",
      orderId,
    });

    return NextResponse.json(
      {
        order: {
          id: orderId,
          orderNumber,
          pipelineStage,
          pricing,
          xeroInvoiceId: xeroPayload.InvoiceNumber,
          proofId,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[Orders POST]", err);
    return NextResponse.json({ error: "Failed to create order." }, { status: 500 });
  }
}
