import { PricingBreakdown, Product, ProductConfig, XeroInvoicePayload } from "@/types";

const DIVISION_ACCOUNT_CODES: Record<string, string> = {
  "labels-stickers": "201-LBL",
  "race-event-numbers": "202-RCE",
  "mtb-boards": "203-MTB",
  stamps: "204-STP",
  trophies: "205-TRP",
  "laser-cut-work": "206-LSR",
};

/**
 * Generates a Xero Accounting-ready ACCREC invoice payload per order.
 * Structured so a future full Xero OAuth2 API sync can POST this payload directly to
 * https://api.xero.com/api.xro/2.0/Invoices without schema conversion.
 */
export function buildXeroInvoicePayload(params: {
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  vatNumber?: string;
  xeroContactId?: string;
  product: Product;
  config: ProductConfig;
  pricing: PricingBreakdown;
  createdAtIso?: string;
}): XeroInvoicePayload {
  const {
    orderNumber,
    customerName,
    customerEmail,
    vatNumber,
    xeroContactId,
    product,
    config,
    pricing,
    createdAtIso,
  } = params;

  const issueDate = (createdAtIso ? new Date(createdAtIso) : new Date())
    .toISOString()
    .slice(0, 10);
  const dueDateObj = new Date(issueDate);
  dueDateObj.setDate(dueDateObj.getDate() + 14);
  const dueDate = dueDateObj.toISOString().slice(0, 10);

  const accountCode = DIVISION_ACCOUNT_CODES[product.divisionSlug] ?? "200-PRT";
  const unitAmountAvgExVat = Number(
    (pricing.subtotalExVat / Math.max(1, pricing.quantity)).toFixed(4)
  );

  return {
    Type: "ACCREC",
    Status: "AUTHORISED",
    InvoiceNumber: `INV-${orderNumber}`,
    Reference: `${orderNumber} (${product.divisionSlug})`,
    Date: issueDate,
    DueDate: dueDate,
    CurrencyCode: pricing.currency,
    LineAmountTypes: "Exclusive",
    Contact: {
      ...(xeroContactId ? { ContactID: xeroContactId } : {}),
      Name: customerName,
      EmailAddress: customerEmail,
      ...(vatNumber ? { TaxNumber: vatNumber } : {}),
    },
    LineItems: [
      {
        ItemCode: `${product.slug.toUpperCase()}-${config.widthMm}X${config.heightMm}`,
        Description: `${product.name} | ${config.widthMm}x${config.heightMm}mm (${config.orientation}) | ${pricing.materialName} | Qty ${pricing.quantity} (${pricing.discountPercent}% vol. disc.)`,
        Quantity: pricing.quantity,
        UnitAmount: unitAmountAvgExVat,
        AccountCode: accountCode,
        TaxType: "OUTPUT2", // Standard 20% VAT on Income in Xero UK
        LineAmount: pricing.subtotalExVat,
        TaxAmount: pricing.vatAmount,
      },
    ],
    SubTotal: pricing.subtotalExVat,
    TotalTax: pricing.vatAmount,
    Total: pricing.totalIncVat,
  };
}

/**
 * Converts an array of Xero invoice payloads into a Xero-importable CSV sheet.
 */
export function xeroPayloadsToCsv(payloads: XeroInvoicePayload[]): string {
  const headers = [
    "*ContactName",
    "EmailAddress",
    "*InvoiceNumber",
    "Reference",
    "*InvoiceDate",
    "*DueDate",
    "Currency",
    "*Description",
    "*Quantity",
    "*UnitAmount",
    "*AccountCode",
    "*TaxType",
    "TaxAmount",
    "Total",
  ];

  const escapeCsv = (val: string | number) => {
    const s = String(val ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const rows = payloads.flatMap((inv) =>
    inv.LineItems.map((line) =>
      [
        inv.Contact.Name,
        inv.Contact.EmailAddress,
        inv.InvoiceNumber,
        inv.Reference,
        inv.Date,
        inv.DueDate,
        inv.CurrencyCode,
        line.Description,
        line.Quantity,
        line.UnitAmount,
        line.AccountCode,
        line.TaxType,
        inv.TotalTax,
        inv.Total,
      ]
        .map(escapeCsv)
        .join(",")
    )
  );

  return [headers.join(","), ...rows].join("\n");
}
