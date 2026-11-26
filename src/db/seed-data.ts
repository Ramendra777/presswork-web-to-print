import { DatabaseSync } from "node:sqlite";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import {
  CanvasElement,
  DesignPayload,
  MaterialSpec,
  PlaceholderRule,
  Product,
  ProductConfig,
  VolumeTier,
} from "@/types";
import { calculatePricing } from "@/lib/pricing";
import { buildXeroInvoicePayload } from "@/lib/xero";
import { getPrintArea } from "@/lib/fitting";

const STANDARD_VOLUME_TIERS: VolumeTier[] = [
  { minQty: 1, discountPercent: 0, label: "Standard run" },
  { minQty: 50, discountPercent: 10, label: "Batch 50+ (-10%)" },
  { minQty: 100, discountPercent: 18, label: "Production 100+ (-18%)" },
  { minQty: 250, discountPercent: 28, label: "Trade 250+ (-28%)" },
  { minQty: 500, discountPercent: 36, label: "Fleet 500+ (-36%)" },
  { minQty: 1000, discountPercent: 44, label: "Factory 1000+ (-44%)" },
];

function renderSimpleProofSvg(
  widthMm: number,
  heightMm: number,
  bleedMm: number,
  bgColor: string,
  elements: CanvasElement[]
): string {
  const totalW = widthMm + bleedMm * 2;
  const totalH = heightMm + bleedMm * 2;
  const textEls = elements
    .map((el) => {
      if (el.type !== "text") return "";
      const cx = bleedMm + el.xMm + el.widthMm / 2;
      const cy = bleedMm + el.yMm + el.heightMm / 2;
      const fontSizeMm = Math.min(el.heightMm * 0.65, (el.fontSizePt || 24) * 0.3528);
      return `<text x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" fill="${el.color || "#141517"}" font-family="sans-serif" font-weight="${el.fontWeight || 700}" font-size="${fontSizeMm.toFixed(2)}" text-anchor="middle" dominant-baseline="central">${escapeXml(el.text || "")}</text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="600" height="${Math.round((600 * totalH) / totalW)}">
    <rect x="0" y="0" width="${totalW}" height="${totalH}" fill="${bgColor}" />
    <rect x="${bleedMm}" y="${bleedMm}" width="${widthMm}" height="${heightMm}" fill="none" stroke="#E05220" stroke-width="0.35" stroke-dasharray="1.5 1.5" />
    ${textEls}
  </svg>`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function seedDatabaseIfEmpty(db: DatabaseSync): void {
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM users").get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const orgId = "org-trailcraft-01";
  const customer1Id = "usr-customer-maya";
  const customer2Id = "usr-customer-alex";
  const adminId = "usr-admin-presswork";

  const customerHash = bcrypt.hashSync("CustomerPass2026!", 10);
  const adminHash = bcrypt.hashSync("AdminPress2026!", 10);

  db.prepare(
    `INSERT INTO organizations (id, name, billing_email, vat_number, xero_contact_id, credit_terms_days)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(orgId, "TrailCraft Enduro Events Ltd", "accounts@trailcraft.co.uk", "GB384910244", "XERO-CNT-104", 14);

  const insertUser = db.prepare(
    `INSERT INTO users (id, email, password_hash, full_name, company_name, vat_number, phone, role, organization_id, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertUser.run(
    customer1Id,
    "maya.lin@trailcraft.co.uk",
    customerHash,
    "Maya Lin",
    "TrailCraft Enduro Events Ltd",
    "GB384910244",
    "+44 7700 900412",
    "customer",
    orgId,
    "ACTIVE"
  );
  insertUser.run(
    customer2Id,
    "alex.reed@northshorelabels.co.uk",
    customerHash,
    "Alex Reed",
    "NorthShore Craft Roasters",
    "GB912044811",
    "+44 7700 900881",
    "customer",
    null,
    "ACTIVE"
  );
  insertUser.run(
    adminId,
    "admin@presswork.io",
    adminHash,
    "Kieran Vance",
    "PRESSWORK Production House",
    "GB100293844",
    "+44 20 7946 0192",
    "admin",
    null,
    "ACTIVE"
  );

  // 1. Six Divisions
  const divisions = [
    {
      id: "div-labels",
      slug: "labels-stickers",
      name: "Labels & Stickers",
      tagline: "Die-cut vinyl, roll labels & waterproof industrial decals",
      description:
        "Precision kiss-cut and die-cut adhesives engineered for packaging, machinery rating plates, and outdoor gear.",
      sortOrder: 1,
      accentBadge: "DIV-01",
    },
    {
      id: "div-race",
      slug: "race-event-numbers",
      name: "Race & Event Numbers",
      tagline: "Tear-proof Tyvek bibs with automated CSV variable merge",
      description:
        "High-contrast marathon, trail, and gravel event bibs with server-side row-by-row variable numbering and rider naming.",
      sortOrder: 2,
      accentBadge: "DIV-02",
    },
    {
      id: "div-mtb",
      slug: "mtb-boards",
      name: "MTB Boards",
      tagline: "Rigid 0.8mm polypropylene handlebar race plates",
      description:
        "Mud-shedding, zip-tie-slotted mountain bike and enduro number boards printed with UV-cured inks at 300 DPI.",
      sortOrder: 3,
      accentBadge: "DIV-03",
    },
    {
      id: "div-stamps",
      slug: "stamps",
      name: "Stamps",
      tagline: "Laser-engraved rubber & heavy-duty self-inking mounts",
      description:
        "High-density 600 DPI vulcanised rubber dies mounted on precision self-inking trodat frames or oiled beech blocks.",
      sortOrder: 4,
      accentBadge: "DIV-04",
    },
    {
      id: "div-trophies",
      slug: "trophies",
      name: "Trophies",
      tagline: "Anodised aluminium, optical acrylic & walnut awards",
      description:
        "Custom-proportioned podium plaques and brushed metal plates with micro-fitted engraved winner citations.",
      sortOrder: 5,
      accentBadge: "DIV-05",
    },
    {
      id: "div-laser",
      slug: "laser-cut-work",
      name: "Laser-Cut Work",
      tagline: "CNC laser-profiled acrylic, birch ply & anodised stencils",
      description:
        "Tight-tolerance vector cutting and surface marking for architectural signage, control panels, and tooling stencils.",
      sortOrder: 6,
      accentBadge: "DIV-06",
    },
  ];

  const insertDiv = db.prepare(
    `INSERT INTO divisions (id, slug, name, tagline, description, sort_order, accent_badge, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  );
  for (const d of divisions) {
    insertDiv.run(d.id, d.slug, d.name, d.tagline, d.description, d.sortOrder, d.accentBadge);
  }

  // 2. Parameter-Driven Products (one flexible model per product family — zero SKU bloat)
  const productSeeds: Array<{
    id: string;
    divisionId: string;
    slug: string;
    name: string;
    summary: string;
    baseSetupFee: number;
    ratePerCm2: number;
    unitBaseCost: number;
    minW: number;
    maxW: number;
    minH: number;
    maxH: number;
    defW: number;
    defH: number;
    safeMargin: number;
    bleed: number;
    dpi: number;
    csvMerge: boolean;
    materials: MaterialSpec[];
    orientations: string[];
    presets: { label: string; widthMm: number; heightMm: number }[];
    placeholders: PlaceholderRule[];
    specs: { turnaroundDays: string; cuttingMethod: string; colorProfile: string; minOrderQty: number };
  }> = [
    {
      id: "prod-vinyl-label",
      divisionId: "div-labels",
      slug: "industrial-vinyl-labels",
      name: "Parametric Die-Cut Vinyl Labels",
      summary:
        "Custom-dimension waterproof polymeric vinyl stickers & product labels with UV overlaminate.",
      baseSetupFee: 14,
      ratePerCm2: 0.0085,
      unitBaseCost: 0.14,
      minW: 25,
      maxW: 400,
      minH: 25,
      maxH: 400,
      defW: 90,
      defH: 55,
      safeMargin: 4,
      bleed: 3,
      dpi: 300,
      csvMerge: true,
      materials: [
        {
          id: "mat-matte-vinyl",
          code: "PV-M100",
          name: "Matte Polymeric Vinyl (100µm)",
          multiplier: 1.0,
          thicknessMm: 0.1,
          finish: "Anti-glare Matte",
          outdoorRated: true,
          notes: "5-year UV & water resistant",
        },
        {
          id: "mat-gloss-vinyl",
          code: "PV-G100",
          name: "High-Gloss Cast Vinyl",
          multiplier: 1.15,
          thicknessMm: 0.1,
          finish: "Mirror Gloss",
          outdoorRated: true,
          notes: "Conforms to curved surfaces",
        },
        {
          id: "mat-brushed-silver",
          code: "MET-PET",
          name: "Brushed Silver Polyester",
          multiplier: 1.38,
          thicknessMm: 0.08,
          finish: "Metallic Industrial",
          outdoorRated: true,
          notes: "High-temp asset & chassis rating film",
        },
      ],
      orientations: ["landscape", "portrait", "square"],
      presets: [
        { label: "90 × 55 mm (Batch Tag)", widthMm: 90, heightMm: 55 },
        { label: "75 × 75 mm (Square Seal)", widthMm: 75, heightMm: 75 },
        { label: "140 × 60 mm (Bottle Wrap)", widthMm: 140, heightMm: 60 },
      ],
      placeholders: [
        {
          id: "ph-lbl-brand",
          label: "Brand / Title",
          fieldKey: "brand_name",
          defaultText: "NORTHSHORE ROAST",
          relX: 0.06,
          relY: 0.12,
          relW: 0.88,
          relH: 0.36,
          minFontSizePt: 10,
          maxFontSizePt: 42,
          letterSpacingEm: 0.04,
          shrinkToFit: true,
          align: "center",
          color: "#141517",
          fontFamily: "Space Grotesk",
          fontWeight: 700,
        },
        {
          id: "ph-lbl-spec",
          label: "Batch / Spec Line",
          fieldKey: "batch_code",
          defaultText: "LOT 2026-B · SINGLE ORIGIN · 250G",
          relX: 0.08,
          relY: 0.58,
          relW: 0.84,
          relH: 0.28,
          minFontSizePt: 7,
          maxFontSizePt: 16,
          letterSpacingEm: 0.08,
          shrinkToFit: true,
          align: "center",
          color: "#E05220",
          fontFamily: "JetBrains Mono",
          fontWeight: 600,
        },
      ],
      specs: {
        turnaroundDays: "2–3 business days",
        cuttingMethod: "Optical registration plotter kiss/die-cut",
        colorProfile: "CMYK ISO Coated v2 (300 DPI + 3mm bleed)",
        minOrderQty: 10,
      },
    },
    {
      id: "prod-tyvek-bib",
      divisionId: "div-race",
      slug: "tyvek-race-bibs",
      name: "Tyvek Race & Event Bibs (CSV Merge)",
      summary:
        "Waterproof tear-resistant DuPont Tyvek bibs with automated per-runner CSV numbering & shrink-to-fit names.",
      baseSetupFee: 22,
      ratePerCm2: 0.0042,
      unitBaseCost: 0.38,
      minW: 140,
      maxW: 260,
      minH: 100,
      maxH: 220,
      defW: 210,
      defH: 148,
      safeMargin: 7,
      bleed: 3,
      dpi: 300,
      csvMerge: true,
      materials: [
        {
          id: "mat-tyvek-105",
          code: "TYV-105",
          name: "DuPont Tyvek 105gsm",
          multiplier: 1.0,
          thicknessMm: 0.16,
          finish: "Matte Tear-Proof",
          outdoorRated: true,
          notes: "Sweat & rain proof, pin-ready corners",
        },
        {
          id: "mat-tyvek-rfid",
          code: "TYV-120-HD",
          name: "Heavy Tyvek 120gsm (Chip-Ready)",
          multiplier: 1.24,
          thicknessMm: 0.2,
          finish: "Reinforced Matte",
          outdoorRated: true,
          notes: "Extra rigidity for timing strips",
        },
      ],
      orientations: ["landscape", "portrait"],
      presets: [
        { label: "210 × 148 mm (A5 Standard)", widthMm: 210, heightMm: 148 },
        { label: "200 × 180 mm (Ultra Marathon)", widthMm: 200, heightMm: 180 },
        { label: "180 × 125 mm (Junior / 5K)", widthMm: 180, heightMm: 125 },
      ],
      placeholders: [
        {
          id: "ph-bib-event",
          label: "Event Header",
          fieldKey: "event_name",
          defaultText: "HIGHLAND GRAVEL 100 · 2026",
          relX: 0.05,
          relY: 0.06,
          relW: 0.9,
          relH: 0.16,
          minFontSizePt: 8,
          maxFontSizePt: 22,
          letterSpacingEm: 0.1,
          shrinkToFit: true,
          align: "center",
          color: "#E05220",
          fontFamily: "Space Grotesk",
          fontWeight: 700,
        },
        {
          id: "ph-bib-num",
          label: "Bib Number",
          fieldKey: "bib_number",
          defaultText: "408",
          relX: 0.08,
          relY: 0.25,
          relW: 0.84,
          relH: 0.45,
          minFontSizePt: 28,
          maxFontSizePt: 140,
          letterSpacingEm: -0.02,
          shrinkToFit: true,
          align: "center",
          color: "#141517",
          fontFamily: "Space Grotesk",
          fontWeight: 800,
        },
        {
          id: "ph-bib-rider",
          label: "Athlete / Category",
          fieldKey: "rider_name",
          defaultText: "MAYA LIN · ELITE OPEN",
          relX: 0.08,
          relY: 0.76,
          relW: 0.84,
          relH: 0.18,
          minFontSizePt: 9,
          maxFontSizePt: 26,
          letterSpacingEm: 0.06,
          shrinkToFit: true,
          align: "center",
          color: "#263238",
          fontFamily: "JetBrains Mono",
          fontWeight: 700,
        },
      ],
      specs: {
        turnaroundDays: "3–4 business days",
        cuttingMethod: "Guillotine + 4-corner 3mm safety punch",
        colorProfile: "CMYK + Variable Data PDF/PNG per CSV row",
        minOrderQty: 25,
      },
    },
    {
      id: "prod-mtb-plate",
      divisionId: "div-mtb",
      slug: "mtb-handlebar-boards",
      name: "Enduro & DH Handlebar Number Boards",
      summary:
        "Rigid 0.8mm semi-flexible polypropylene MTB plates with zip-tie slots and CSV rider number merge.",
      baseSetupFee: 26,
      ratePerCm2: 0.0068,
      unitBaseCost: 0.95,
      minW: 150,
      maxW: 240,
      minH: 130,
      maxH: 220,
      defW: 195,
      defH: 175,
      safeMargin: 8,
      bleed: 3,
      dpi: 300,
      csvMerge: true,
      materials: [
        {
          id: "mat-pp-08",
          code: "PP-800",
          name: "0.8mm Polypropylene (Mud-Shed)",
          multiplier: 1.0,
          thicknessMm: 0.8,
          finish: "Satin Flexible",
          outdoorRated: true,
          notes: "Won't crack on fork impact",
        },
        {
          id: "mat-pvc-10",
          code: "PVC-1000",
          name: "1.0mm Rigid Matte PVC",
          multiplier: 1.28,
          thicknessMm: 1.0,
          finish: "Ultra-Matte Race",
          outdoorRated: true,
          notes: "Maximum stiffness for DH runs",
        },
      ],
      orientations: ["landscape", "square"],
      presets: [
        { label: "195 × 175 mm (Enduro Shield)", widthMm: 195, heightMm: 175 },
        { label: "210 × 165 mm (Wide DH Plate)", widthMm: 210, heightMm: 165 },
        { label: "170 × 170 mm (XC Compact)", widthMm: 170, heightMm: 170 },
      ],
      placeholders: [
        {
          id: "ph-mtb-series",
          label: "Series Banner",
          fieldKey: "series_name",
          defaultText: "TWEED VALLEY ENDURO",
          relX: 0.08,
          relY: 0.08,
          relW: 0.84,
          relH: 0.15,
          minFontSizePt: 8,
          maxFontSizePt: 20,
          letterSpacingEm: 0.08,
          shrinkToFit: true,
          align: "center",
          color: "#E05220",
          fontFamily: "Space Grotesk",
          fontWeight: 700,
        },
        {
          id: "ph-mtb-num",
          label: "Plate Number",
          fieldKey: "bib_number",
          defaultText: "17",
          relX: 0.1,
          relY: 0.25,
          relW: 0.8,
          relH: 0.48,
          minFontSizePt: 36,
          maxFontSizePt: 150,
          letterSpacingEm: -0.03,
          shrinkToFit: true,
          align: "center",
          color: "#141517",
          fontFamily: "Space Grotesk",
          fontWeight: 800,
        },
        {
          id: "ph-mtb-cat",
          label: "Class / Rider",
          fieldKey: "rider_name",
          defaultText: "PRO MEN · S. FRASER",
          relX: 0.1,
          relY: 0.77,
          relW: 0.8,
          relH: 0.16,
          minFontSizePt: 8,
          maxFontSizePt: 22,
          letterSpacingEm: 0.06,
          shrinkToFit: true,
          align: "center",
          color: "#141517",
          fontFamily: "JetBrains Mono",
          fontWeight: 700,
        },
      ],
      specs: {
        turnaroundDays: "3–5 business days",
        cuttingMethod: "Flatbed CNC router + zip-tie slots",
        colorProfile: "UV Curable CMYK (300 DPI + 3mm bleed)",
        minOrderQty: 15,
      },
    },
    {
      id: "prod-stamp-selfink",
      divisionId: "div-stamps",
      slug: "laser-rubber-stamps",
      name: "Precision Laser-Engraved Stamps",
      summary:
        "600 DPI vulcanised rubber dies for packaging, warehouse QA marks, and workshop studio branding.",
      baseSetupFee: 12,
      ratePerCm2: 0.18,
      unitBaseCost: 6.5,
      minW: 20,
      maxW: 120,
      minH: 15,
      maxH: 90,
      defW: 65,
      defH: 30,
      safeMargin: 2.5,
      bleed: 0,
      dpi: 600,
      csvMerge: false,
      materials: [
        {
          id: "mat-trodat-ink",
          code: "STP-SELF",
          name: "Self-Inking Heavy Duty Frame",
          multiplier: 1.0,
          thicknessMm: 2.3,
          finish: "Integrated Black Ink Pad",
          outdoorRated: false,
          notes: "Up to 10,000 crisp impressions",
        },
        {
          id: "mat-beech-block",
          code: "STP-WOOD",
          name: "Oiled European Beech Rocker",
          multiplier: 0.88,
          thicknessMm: 2.3,
          finish: "Natural Hardwood + Foam Cushion",
          outdoorRated: false,
          notes: "Requires external ink pad",
        },
      ],
      orientations: ["landscape", "square"],
      presets: [
        { label: "65 × 30 mm (Address / QA)", widthMm: 65, heightMm: 30 },
        { label: "50 × 50 mm (Studio Seal)", widthMm: 50, heightMm: 50 },
        { label: "90 × 45 mm (Crate Mark)", widthMm: 90, heightMm: 45 },
      ],
      placeholders: [
        {
          id: "ph-stp-main",
          label: "Primary Stamp Mark",
          fieldKey: "stamp_title",
          defaultText: "INSPECTED · PASSED",
          relX: 0.05,
          relY: 0.14,
          relW: 0.9,
          relH: 0.42,
          minFontSizePt: 8,
          maxFontSizePt: 34,
          letterSpacingEm: 0.06,
          shrinkToFit: true,
          align: "center",
          color: "#141517",
          fontFamily: "Space Grotesk",
          fontWeight: 700,
        },
        {
          id: "ph-stp-sub",
          label: "Secondary Line",
          fieldKey: "stamp_sub",
          defaultText: "PRESSWORK QA LAB · UNIT 04",
          relX: 0.08,
          relY: 0.62,
          relW: 0.84,
          relH: 0.26,
          minFontSizePt: 6,
          maxFontSizePt: 16,
          letterSpacingEm: 0.08,
          shrinkToFit: true,
          align: "center",
          color: "#141517",
          fontFamily: "JetBrains Mono",
          fontWeight: 600,
        },
      ],
      specs: {
        turnaroundDays: "2 business days",
        cuttingMethod: "CO2 laser raster engraving (600 DPI)",
        colorProfile: "1-bit Monochrome Vector Mask (0mm bleed)",
        minOrderQty: 1,
      },
    },
    {
      id: "prod-trophy-plaque",
      divisionId: "div-trophies",
      slug: "architectural-trophies",
      name: "Anodised & Timber Podium Trophies",
      summary:
        "Custom-proportioned event trophies & engraved plaques with CSV winner/category merge.",
      baseSetupFee: 28,
      ratePerCm2: 0.14,
      unitBaseCost: 11.5,
      minW: 80,
      maxW: 240,
      minH: 100,
      maxH: 300,
      defW: 120,
      defH: 180,
      safeMargin: 8,
      bleed: 1,
      dpi: 300,
      csvMerge: true,
      materials: [
        {
          id: "mat-anodised-alu",
          code: "ALU-3MM",
          name: "3mm Brushed Black Anodised Aluminium",
          multiplier: 1.22,
          thicknessMm: 3.0,
          finish: "Laser-Etched Silver Reveal",
          outdoorRated: true,
          notes: "Includes weighted walnut plinth",
        },
        {
          id: "mat-cast-acrylic",
          code: "ACR-10MM",
          name: "10mm Smoked Optical Acrylic",
          multiplier: 1.0,
          thicknessMm: 10.0,
          finish: "Diamond-Polished Edge",
          outdoorRated: false,
          notes: "UV reverse print + frosted etch",
        },
      ],
      orientations: ["portrait", "landscape"],
      presets: [
        { label: "120 × 180 mm (Podium Pillar)", widthMm: 120, heightMm: 180 },
        { label: "150 × 210 mm (Overall Winner)", widthMm: 150, heightMm: 210 },
        { label: "180 × 130 mm (Wall Plaque)", widthMm: 180, heightMm: 130 },
      ],
      placeholders: [
        {
          id: "ph-trp-place",
          label: "Placement / Award",
          fieldKey: "placement",
          defaultText: "1ST OVERALL",
          relX: 0.08,
          relY: 0.14,
          relW: 0.84,
          relH: 0.22,
          minFontSizePt: 14,
          maxFontSizePt: 44,
          letterSpacingEm: 0.05,
          shrinkToFit: true,
          align: "center",
          color: "#E05220",
          fontFamily: "Space Grotesk",
          fontWeight: 800,
        },
        {
          id: "ph-trp-event",
          label: "Event / Division",
          fieldKey: "event_name",
          defaultText: "CALEDONIA TRAIL SERIES",
          relX: 0.08,
          relY: 0.42,
          relW: 0.84,
          relH: 0.18,
          minFontSizePt: 9,
          maxFontSizePt: 22,
          letterSpacingEm: 0.08,
          shrinkToFit: true,
          align: "center",
          color: "#141517",
          fontFamily: "Space Grotesk",
          fontWeight: 600,
        },
        {
          id: "ph-trp-winner",
          label: "Recipient Citation",
          fieldKey: "rider_name",
          defaultText: "WINNER · ELITE WOMEN",
          relX: 0.08,
          relY: 0.68,
          relW: 0.84,
          relH: 0.16,
          minFontSizePt: 8,
          maxFontSizePt: 18,
          letterSpacingEm: 0.1,
          shrinkToFit: true,
          align: "center",
          color: "#5C5F66",
          fontFamily: "JetBrains Mono",
          fontWeight: 600,
        },
      ],
      specs: {
        turnaroundDays: "4–6 business days",
        cuttingMethod: "Fibre/CO2 laser + chamfer milling",
        colorProfile: "Engrave Vector + CMYK UV Spot (300 DPI)",
        minOrderQty: 1,
      },
    },
    {
      id: "prod-laser-panel",
      divisionId: "div-laser",
      slug: "laser-cut-panels-stencils",
      name: "Custom Laser-Cut Panels & Stencils",
      summary:
        "Precision-cut acrylic fascia plates, timber workshop tags, and reusable Mylar/metal spray stencils.",
      baseSetupFee: 24,
      ratePerCm2: 0.048,
      unitBaseCost: 2.1,
      minW: 40,
      maxW: 600,
      minH: 40,
      maxH: 450,
      defW: 200,
      defH: 120,
      safeMargin: 6,
      bleed: 0,
      dpi: 300,
      csvMerge: false,
      materials: [
        {
          id: "mat-matte-acrylic-3",
          code: "PMMA-3B",
          name: "3mm Matte Black Cast Acrylic",
          multiplier: 1.0,
          thicknessMm: 3.0,
          finish: "Satin Architectural",
          outdoorRated: true,
          notes: "Clean flame-free matte kerf",
        },
        {
          id: "mat-birch-ply-4",
          code: "PLY-4B",
          name: "4mm Finnish Birch Laser Ply",
          multiplier: 0.82,
          thicknessMm: 4.0,
          finish: "Raw Natural Grain",
          outdoorRated: false,
          notes: "Lightly sanded post-cut",
        },
        {
          id: "mat-mylar-stencil",
          code: "MYL-035",
          name: "0.35mm Reusable Mylar Stencil",
          multiplier: 0.74,
          thicknessMm: 0.35,
          finish: "Solvent-Resistant Film",
          outdoorRated: true,
          notes: "Flexible crate & tarmac stencil",
        },
      ],
      orientations: ["landscape", "portrait", "square"],
      presets: [
        { label: "200 × 120 mm (Control Fascia)", widthMm: 200, heightMm: 120 },
        { label: "300 × 200 mm (Crate Stencil)", widthMm: 300, heightMm: 200 },
        { label: "100 × 100 mm (Machine Tag)", widthMm: 100, heightMm: 100 },
      ],
      placeholders: [
        {
          id: "ph-lsr-head",
          label: "Primary Cut / Etch Title",
          fieldKey: "panel_title",
          defaultText: "BAY 04 · HIGH VOLTAGE",
          relX: 0.08,
          relY: 0.2,
          relW: 0.84,
          relH: 0.35,
          minFontSizePt: 10,
          maxFontSizePt: 48,
          letterSpacingEm: 0.08,
          shrinkToFit: true,
          align: "center",
          color: "#141517",
          fontFamily: "Space Grotesk",
          fontWeight: 700,
        },
        {
          id: "ph-lsr-code",
          label: "Technical Spec Line",
          fieldKey: "panel_code",
          defaultText: "ISOLATE BEFORE OPENING · 415V",
          relX: 0.08,
          relY: 0.62,
          relW: 0.84,
          relH: 0.22,
          minFontSizePt: 7,
          maxFontSizePt: 20,
          letterSpacingEm: 0.1,
          shrinkToFit: true,
          align: "center",
          color: "#E05220",
          fontFamily: "JetBrains Mono",
          fontWeight: 600,
        },
      ],
      specs: {
        turnaroundDays: "2–4 business days",
        cuttingMethod: "0.12mm kerf CO2 CNC laser profile",
        colorProfile: "Cut/Engrave Layer Separation (0mm bleed)",
        minOrderQty: 1,
      },
    },
  ];

  const insertProd = db.prepare(
    `INSERT INTO products (
      id, division_id, slug, name, summary, base_setup_fee, rate_per_cm2, unit_base_cost,
      min_width_mm, max_width_mm, min_height_mm, max_height_mm, default_width_mm, default_height_mm,
      safe_margin_mm, bleed_mm, dpi, supports_csv_merge,
      materials_json, orientations_json, volume_tiers_json, placeholders_json, preset_sizes_json, specs_json, active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );

  for (const p of productSeeds) {
    insertProd.run(
      p.id,
      p.divisionId,
      p.slug,
      p.name,
      p.summary,
      p.baseSetupFee,
      p.ratePerCm2,
      p.unitBaseCost,
      p.minW,
      p.maxW,
      p.minH,
      p.maxH,
      p.defW,
      p.defH,
      p.safeMargin,
      p.bleed,
      p.dpi,
      p.csvMerge ? 1 : 0,
      JSON.stringify(p.materials),
      JSON.stringify(p.orientations),
      JSON.stringify(STANDARD_VOLUME_TIERS),
      JSON.stringify(p.placeholders),
      JSON.stringify(p.presets),
      JSON.stringify(p.specs)
    );
  }

  // 3. Work Gallery Items (one+ showcase per product family)
  const galleryItems = [
    {
      id: "gal-01",
      divisionSlug: "labels-stickers",
      title: "Roastery Batch & Origin Seal",
      clientLabel: "NorthShore Craft Roasters",
      dimensionsLabel: "90 × 55 mm",
      materialLabel: "Matte Polymeric Vinyl",
      finishLabel: "UV Matte Overlaminate",
      dpiBleedLabel: "300 DPI · 3mm Bleed",
      svgArtwork: `<svg viewBox="0 0 320 200" xmlns="http://www.w3.org/2000/svg"><rect width="320" height="200" rx="12" fill="#18191B"/><rect x="14" y="14" width="292" height="172" rx="8" fill="none" stroke="#E05220" stroke-width="2"/><text x="160" y="76" fill="#FAF9F6" font-family="sans-serif" font-size="22" font-weight="800" text-anchor="middle" letter-spacing="2">NORTHSHORE</text><text x="160" y="106" fill="#E05220" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle" letter-spacing="3">BATCH 042 · ETHIOPIA</text><rect x="64" y="128" width="192" height="26" rx="4" fill="#2A2C30"/><text x="160" y="145" fill="#DFDBD2" font-family="monospace" font-size="10" text-anchor="middle">ROASTED 24 NOV · 250G</text></svg>`,
    },
    {
      id: "gal-02",
      divisionSlug: "race-event-numbers",
      title: "Highland Gravel 100 — CSV Bib Run",
      clientLabel: "TrailCraft Enduro Events",
      dimensionsLabel: "210 × 148 mm",
      materialLabel: "DuPont Tyvek 105gsm",
      finishLabel: "4-Corner Punch · Tear-Proof",
      dpiBleedLabel: "300 DPI · 3mm Bleed",
      svgArtwork: `<svg viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg"><rect width="320" height="220" rx="6" fill="#FAF9F6" stroke="#141517" stroke-width="2"/><rect x="0" y="0" width="320" height="38" fill="#E05220"/><text x="160" y="24" fill="#FAF9F6" font-family="sans-serif" font-size="13" font-weight="800" text-anchor="middle" letter-spacing="2">HIGHLAND GRAVEL 100</text><text x="160" y="132" fill="#141517" font-family="sans-serif" font-size="82" font-weight="900" text-anchor="middle">408</text><line x1="28" y1="164" x2="292" y2="164" stroke="#DFDBD2" stroke-width="1.5"/><text x="160" y="190" fill="#263238" font-family="monospace" font-size="13" font-weight="700" text-anchor="middle">MAYA LIN · ELITE OPEN</text><circle cx="16" cy="52" r="4" fill="#DFDBD2"/><circle cx="304" cy="52" r="4" fill="#DFDBD2"/><circle cx="16" cy="204" r="4" fill="#DFDBD2"/><circle cx="304" cy="204" r="4" fill="#DFDBD2"/></svg>`,
    },
    {
      id: "gal-03",
      divisionSlug: "mtb-boards",
      title: "Tweed Valley DH Handlebar Plate",
      clientLabel: "Borderline MTB Collective",
      dimensionsLabel: "195 × 175 mm",
      materialLabel: "0.8mm Polypropylene",
      finishLabel: "UV Matte · CNC Zip Slots",
      dpiBleedLabel: "300 DPI · 3mm Bleed",
      svgArtwork: `<svg viewBox="0 0 320 260" xmlns="http://www.w3.org/2000/svg"><path d="M24 22 L296 22 L276 236 L160 250 L44 236 Z" fill="#141517" stroke="#E05220" stroke-width="3"/><rect x="52" y="34" width="216" height="28" rx="4" fill="#E05220"/><text x="160" y="53" fill="#FAF9F6" font-family="sans-serif" font-size="12" font-weight="800" text-anchor="middle" letter-spacing="1.5">TWEED VALLEY DH</text><text x="160" y="166" fill="#FAF9F6" font-family="sans-serif" font-size="92" font-weight="900" text-anchor="middle">17</text><text x="160" y="216" fill="#DFDBD2" font-family="monospace" font-size="12" font-weight="700" text-anchor="middle">PRO MEN · S. FRASER</text></svg>`,
    },
    {
      id: "gal-04",
      divisionSlug: "stamps",
      title: "Workshop QA Inspection Stamp",
      clientLabel: "Clydebank Framebuilders",
      dimensionsLabel: "65 × 30 mm",
      materialLabel: "Vulcanised Rubber + Self-Ink",
      finishLabel: "600 DPI Laser-Engraved Die",
      dpiBleedLabel: "600 DPI · 0mm Bleed",
      svgArtwork: `<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg"><rect width="320" height="180" fill="#F3F1EC"/><rect x="30" y="34" width="260" height="112" rx="6" fill="none" stroke="#1D6B52" stroke-width="4"/><rect x="40" y="44" width="240" height="92" rx="2" fill="none" stroke="#1D6B52" stroke-width="1.5" stroke-dasharray="4 3"/><text x="160" y="88" fill="#1D6B52" font-family="sans-serif" font-size="22" font-weight="900" text-anchor="middle" letter-spacing="2">QA PASSED</text><text x="160" y="116" fill="#1D6B52" font-family="monospace" font-size="12" font-weight="700" text-anchor="middle">TORQUE SPEC VERIFIED</text></svg>`,
    },
    {
      id: "gal-05",
      divisionSlug: "trophies",
      title: "Anodised Podium Monolith",
      clientLabel: "Caledonia Trail Series",
      dimensionsLabel: "120 × 180 mm",
      materialLabel: "3mm Brushed Aluminium + Walnut",
      finishLabel: "Fibre-Laser Silver Reveal",
      dpiBleedLabel: "300 DPI · 1mm Bleed",
      svgArtwork: `<svg viewBox="0 0 260 280" xmlns="http://www.w3.org/2000/svg"><rect x="65" y="20" width="130" height="200" rx="4" fill="#1D1F22"/><rect x="45" y="220" width="170" height="36" rx="3" fill="#6E472B"/><text x="130" y="84" fill="#E05220" font-family="sans-serif" font-size="28" font-weight="900" text-anchor="middle">1ST</text><text x="130" y="112" fill="#FAF9F6" font-family="sans-serif" font-size="12" font-weight="700" text-anchor="middle" letter-spacing="2">OVERALL</text><line x1="90" y1="134" x2="170" y2="134" stroke="#5C5F66" stroke-width="1.5"/><text x="130" y="164" fill="#DFDBD2" font-family="monospace" font-size="10" text-anchor="middle">CALEDONIA SERIES</text><text x="130" y="184" fill="#DFDBD2" font-family="monospace" font-size="9" text-anchor="middle">ELITE WOMEN · 2026</text></svg>`,
    },
    {
      id: "gal-06",
      divisionSlug: "laser-cut-work",
      title: "Industrial Switchgear Fascia Plate",
      clientLabel: "Lothian Automation Ltd",
      dimensionsLabel: "200 × 120 mm",
      materialLabel: "3mm Matte Cast Acrylic",
      finishLabel: "0.12mm Kerf + Etched Legend",
      dpiBleedLabel: "Vector · 0mm Bleed",
      svgArtwork: `<svg viewBox="0 0 320 200" xmlns="http://www.w3.org/2000/svg"><rect x="20" y="20" width="280" height="160" rx="8" fill="#141517"/><circle cx="38" cy="38" r="5" fill="#F3F1EC"/><circle cx="282" cy="38" r="5" fill="#F3F1EC"/><circle cx="38" cy="162" r="5" fill="#F3F1EC"/><circle cx="282" cy="162" r="5" fill="#F3F1EC"/><rect x="64" y="48" width="192" height="38" rx="3" fill="none" stroke="#FAF9F6" stroke-width="1.5"/><text x="160" y="72" fill="#FAF9F6" font-family="monospace" font-size="14" font-weight="700" text-anchor="middle">BAY 04 · 415V</text><circle cx="110" cy="128" r="18" fill="#F3F1EC"/><circle cx="210" cy="128" r="18" fill="#E05220"/></svg>`,
    },
  ];

  const insertGal = db.prepare(
    `INSERT INTO gallery_items (id, division_slug, title, client_label, dimensions_label, material_label, finish_label, dpi_bleed_label, svg_artwork, featured)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  for (const g of galleryItems) {
    insertGal.run(
      g.id,
      g.divisionSlug,
      g.title,
      g.clientLabel,
      g.dimensionsLabel,
      g.materialLabel,
      g.finishLabel,
      g.dpiBleedLabel,
      g.svgArtwork
    );
  }

  // 4. Saved Designs + Sample Orders across Pipeline Stages
  const raceProductRow = db
    .prepare(
      `SELECT p.*, d.slug AS division_slug, d.name AS division_name
       FROM products p JOIN divisions d ON d.id = p.division_id
       WHERE p.id = 'prod-tyvek-bib'`
    )
    .get() as Record<string, unknown>;

  const mtbProductRow = db
    .prepare(
      `SELECT p.*, d.slug AS division_slug, d.name AS division_name
       FROM products p JOIN divisions d ON d.id = p.division_id
       WHERE p.id = 'prod-mtb-plate'`
    )
    .get() as Record<string, unknown>;

  const labelProductRow = db
    .prepare(
      `SELECT p.*, d.slug AS division_slug, d.name AS division_name
       FROM products p JOIN divisions d ON d.id = p.division_id
       WHERE p.id = 'prod-vinyl-label'`
    )
    .get() as Record<string, unknown>;

  const toProduct = (r: Record<string, unknown>): Product => ({
    id: String(r.id),
    divisionId: String(r.division_id),
    divisionSlug: String(r.division_slug),
    divisionName: String(r.division_name),
    slug: String(r.slug),
    name: String(r.name),
    summary: String(r.summary),
    baseSetupFee: Number(r.base_setup_fee),
    ratePerCm2: Number(r.rate_per_cm2),
    unitBaseCost: Number(r.unit_base_cost),
    minWidthMm: Number(r.min_width_mm),
    maxWidthMm: Number(r.max_width_mm),
    minHeightMm: Number(r.min_height_mm),
    maxHeightMm: Number(r.max_height_mm),
    defaultWidthMm: Number(r.default_width_mm),
    defaultHeightMm: Number(r.default_height_mm),
    safeMarginMm: Number(r.safe_margin_mm),
    bleedMm: Number(r.bleed_mm),
    dpi: Number(r.dpi),
    supportsCsvMerge: Boolean(r.supports_csv_merge),
    materials: JSON.parse(String(r.materials_json)),
    orientations: JSON.parse(String(r.orientations_json)),
    volumeTiers: JSON.parse(String(r.volume_tiers_json)),
    placeholders: JSON.parse(String(r.placeholders_json)),
    presetSizes: JSON.parse(String(r.preset_sizes_json)),
    specs: JSON.parse(String(r.specs_json)),
    active: Boolean(r.active),
  });

  const raceProd = toProduct(raceProductRow);
  const mtbProd = toProduct(mtbProductRow);
  const labelProd = toProduct(labelProductRow);

  const buildElements = (p: Product, w: number, h: number): CanvasElement[] => {
    const area = getPrintArea(w, h, p.safeMarginMm);
    return p.placeholders.map((ph) => ({
      id: ph.id,
      type: "text",
      label: ph.label,
      fieldKey: ph.fieldKey,
      xMm: Number((area.xMm + ph.relX * area.widthMm).toFixed(2)),
      yMm: Number((area.yMm + ph.relY * area.heightMm).toFixed(2)),
      widthMm: Number((ph.relW * area.widthMm).toFixed(2)),
      heightMm: Number((ph.relH * area.heightMm).toFixed(2)),
      rotationDeg: 0,
      text: ph.defaultText,
      fontFamily: ph.fontFamily,
      fontSizePt: ph.maxFontSizePt,
      minFontSizePt: ph.minFontSizePt,
      maxFontSizePt: ph.maxFontSizePt,
      letterSpacingEm: ph.letterSpacingEm,
      shrinkToFit: ph.shrinkToFit,
      color: ph.color,
      align: ph.align,
      fontWeight: ph.fontWeight,
    }));
  };

  // Seed Order 1 (Maya — Active Proof PENDING_REVIEW v1 with CSV merge ready)
  const ord1Config: ProductConfig = {
    productId: raceProd.id,
    widthMm: 210,
    heightMm: 148,
    orientation: "landscape",
    materialId: "mat-tyvek-105",
    quantity: 150,
  };
  const ord1Pricing = calculatePricing(raceProd, ord1Config);
  const ord1Design: DesignPayload = {
    mode: "designer",
    backgroundColor: "#FAF9F6",
    elements: buildElements(raceProd, 210, 148),
    csvData: {
      fileName: "highland-gravel-runners.csv",
      headers: ["bib_number", "rider_name", "event_name"],
      rows: [
        { bib_number: "101", rider_name: "MAYA LIN · ELITE WOMEN", event_name: "HIGHLAND GRAVEL 100" },
        { bib_number: "102", rider_name: "CALLUM ROSS · VET 40", event_name: "HIGHLAND GRAVEL 100" },
        { bib_number: "103", rider_name: "ELENA VANCE · OPEN", event_name: "HIGHLAND GRAVEL 100" },
        { bib_number: "104", rider_name: "MARCUS CHEN · GRAVEL PRO", event_name: "HIGHLAND GRAVEL 100" },
      ],
    },
    readinessScore: 100,
  };
  const ord1Xero = buildXeroInvoicePayload({
    orderNumber: "ORD-10041",
    customerName: "Maya Lin",
    customerEmail: "maya.lin@trailcraft.co.uk",
    vatNumber: "GB384910244",
    xeroContactId: "XERO-CNT-104",
    product: raceProd,
    config: ord1Config,
    pricing: ord1Pricing,
  });
  const ord1Svg = renderSimpleProofSvg(210, 148, 3, "#FAF9F6", ord1Design.elements);

  db.prepare(
    `INSERT INTO saved_designs (id, user_id, product_id, name, config_json, design_json, readiness_score, thumbnail_svg)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    "dsn-maya-gravel",
    customer1Id,
    raceProd.id,
    "Highland Gravel 100 — Master Bib",
    JSON.stringify(ord1Config),
    JSON.stringify(ord1Design),
    100,
    ord1Svg
  );

  db.prepare(
    `INSERT INTO orders (id, order_number, user_id, organization_id, product_id, division_slug, product_name, pipeline_stage, config_json, pricing_json, design_json, payment_status, payment_provider, payment_intent_id, xero_invoice_id, xero_payload_json, notes, archived)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).run(
    "ord-10041",
    "ORD-10041",
    customer1Id,
    orgId,
    raceProd.id,
    raceProd.divisionSlug,
    raceProd.name,
    "PROOF",
    JSON.stringify(ord1Config),
    JSON.stringify(ord1Pricing),
    JSON.stringify(ord1Design),
    "PAID",
    "stripe_test",
    "pi_test_3QPresswork10041",
    ord1Xero.InvoiceNumber,
    JSON.stringify(ord1Xero),
    "CSV batch merge attached (4 preview rows, 150 total run). Awaiting customer proof v1 sign-off."
  );

  db.prepare(
    `INSERT INTO proofs (id, order_id, version_number, status, preview_svg, design_snapshot_json, admin_note, created_by_user_id)
     VALUES (?, ?, 1, 'PENDING_REVIEW', ?, ?, ?, ?)`
  ).run(
    "prf-10041-v1",
    "ord-10041",
    ord1Svg,
    JSON.stringify(ord1Design),
    "Initial pre-press proof v1 generated with 3mm bleed & Tyvek corner marks.",
    adminId
  );

  // Seed Order 2 (Maya — Approved v2 & in PRODUCTION stage)
  const ord2Config: ProductConfig = {
    productId: mtbProd.id,
    widthMm: 195,
    heightMm: 175,
    orientation: "landscape",
    materialId: "mat-pp-08",
    quantity: 120,
  };
  const ord2Pricing = calculatePricing(mtbProd, ord2Config);
  const ord2Design: DesignPayload = {
    mode: "designer",
    backgroundColor: "#FAF9F6",
    elements: buildElements(mtbProd, 195, 175),
    readinessScore: 100,
  };
  const ord2Xero = buildXeroInvoicePayload({
    orderNumber: "ORD-10038",
    customerName: "Maya Lin",
    customerEmail: "maya.lin@trailcraft.co.uk",
    vatNumber: "GB384910244",
    xeroContactId: "XERO-CNT-104",
    product: mtbProd,
    config: ord2Config,
    pricing: ord2Pricing,
  });
  const ord2Svg = renderSimpleProofSvg(195, 175, 3, "#FAF9F6", ord2Design.elements);

  db.prepare(
    `INSERT INTO saved_designs (id, user_id, product_id, name, config_json, design_json, readiness_score, thumbnail_svg)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    "dsn-maya-mtb",
    customer1Id,
    mtbProd.id,
    "Tweed Valley Enduro Plate",
    JSON.stringify(ord2Config),
    JSON.stringify(ord2Design),
    100,
    ord2Svg
  );

  db.prepare(
    `INSERT INTO orders (id, order_number, user_id, organization_id, product_id, division_slug, product_name, pipeline_stage, config_json, pricing_json, design_json, payment_status, payment_provider, payment_intent_id, xero_invoice_id, xero_payload_json, notes, archived)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).run(
    "ord-10038",
    "ORD-10038",
    customer1Id,
    orgId,
    mtbProd.id,
    mtbProd.divisionSlug,
    mtbProd.name,
    "PRODUCTION",
    JSON.stringify(ord2Config),
    JSON.stringify(ord2Pricing),
    JSON.stringify(ord2Design),
    "PAID",
    "stripe_test",
    "pi_test_3QPresswork10038",
    ord2Xero.InvoiceNumber,
    JSON.stringify(ord2Xero),
    "Proof v2 approved by customer. Print files unlocked on flatbed UV queue."
  );

  db.prepare(
    `INSERT INTO proofs (id, order_id, version_number, status, preview_svg, design_snapshot_json, customer_feedback, admin_note, created_by_user_id)
     VALUES (?, ?, 1, 'SUPERSEDED', ?, ?, ?, ?, ?)`
  ).run(
    "prf-10038-v1",
    "ord-10038",
    ord2Svg,
    JSON.stringify(ord2Design),
    "Increase plate number weight for muddy visibility.",
    "v1 superseded after typography adjustment.",
    adminId
  );

  db.prepare(
    `INSERT INTO proofs (id, order_id, version_number, status, preview_svg, design_snapshot_json, customer_feedback, admin_note, created_by_user_id)
     VALUES (?, ?, 2, 'APPROVED', ?, ?, ?, ?, ?)`
  ).run(
    "prf-10038-v2",
    "ord-10038",
    ord2Svg,
    JSON.stringify(ord2Design),
    "Looks razor sharp — approved for print.",
    "v2 bold number plate approved.",
    adminId
  );

  db.prepare(
    `INSERT INTO approval_logs (id, order_id, proof_id, version_number, action, actor_user_id, actor_name, actor_email, comment, ip_address)
     VALUES (?, ?, ?, 1, 'CHANGES_REQUESTED', ?, ?, ?, ?, '10.0.4.12')`
  ).run(
    crypto.randomUUID(),
    "ord-10038",
    "prf-10038-v1",
    customer1Id,
    "Maya Lin",
    "maya.lin@trailcraft.co.uk",
    "Increase plate number weight for muddy visibility."
  );

  db.prepare(
    `INSERT INTO approval_logs (id, order_id, proof_id, version_number, action, actor_user_id, actor_name, actor_email, comment, ip_address)
     VALUES (?, ?, ?, 2, 'APPROVED', ?, ?, ?, ?, '10.0.4.12')`
  ).run(
    crypto.randomUUID(),
    "ord-10038",
    "prf-10038-v2",
    customer1Id,
    "Maya Lin",
    "maya.lin@trailcraft.co.uk",
    "Looks razor sharp — approved for print."
  );

  // Seed Order 3 (Alex Reed — COMPLETED & Archived, ensures strict multi-customer isolation testing)
  const ord3Config: ProductConfig = {
    productId: labelProd.id,
    widthMm: 90,
    heightMm: 55,
    orientation: "landscape",
    materialId: "mat-matte-vinyl",
    quantity: 500,
  };
  const ord3Pricing = calculatePricing(labelProd, ord3Config);
  const ord3Design: DesignPayload = {
    mode: "designer",
    backgroundColor: "#FAF9F6",
    elements: buildElements(labelProd, 90, 55),
    readinessScore: 100,
  };
  const ord3Xero = buildXeroInvoicePayload({
    orderNumber: "ORD-10029",
    customerName: "Alex Reed",
    customerEmail: "alex.reed@northshorelabels.co.uk",
    vatNumber: "GB912044811",
    product: labelProd,
    config: ord3Config,
    pricing: ord3Pricing,
  });
  const ord3Svg = renderSimpleProofSvg(90, 55, 3, "#FAF9F6", ord3Design.elements);

  db.prepare(
    `INSERT INTO orders (id, order_number, user_id, organization_id, product_id, division_slug, product_name, pipeline_stage, config_json, pricing_json, design_json, payment_status, payment_provider, payment_intent_id, xero_invoice_id, xero_payload_json, notes, archived)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(
    "ord-10029",
    "ORD-10029",
    customer2Id,
    null,
    labelProd.id,
    labelProd.divisionSlug,
    labelProd.name,
    "COMPLETED",
    JSON.stringify(ord3Config),
    JSON.stringify(ord3Pricing),
    JSON.stringify(ord3Design),
    "PAID",
    "stripe_test",
    "pi_test_3QPresswork10029",
    ord3Xero.InvoiceNumber,
    JSON.stringify(ord3Xero),
    "Dispatched via DPD Next-Day. Archived for repeat roastery runs."
  );

  db.prepare(
    `INSERT INTO proofs (id, order_id, version_number, status, preview_svg, design_snapshot_json, customer_feedback, admin_note, created_by_user_id)
     VALUES (?, ?, 1, 'APPROVED', ?, ?, ?, ?, ?)`
  ).run(
    "prf-10029-v1",
    "ord-10029",
    ord3Svg,
    JSON.stringify(ord3Design),
    "Approved for roll print.",
    "Standard matte vinyl roll run.",
    adminId
  );

  db.prepare(
    `INSERT INTO approval_logs (id, order_id, proof_id, version_number, action, actor_user_id, actor_name, actor_email, comment, ip_address)
     VALUES (?, ?, ?, 1, 'APPROVED', ?, ?, ?, ?, '10.0.8.21')`
  ).run(
    crypto.randomUUID(),
    "ord-10029",
    "prf-10029-v1",
    customer2Id,
    "Alex Reed",
    "alex.reed@northshorelabels.co.uk",
    "Approved for roll print."
  );

  // Seed initial email notification records
  db.prepare(
    `INSERT INTO email_logs (id, recipient_email, recipient_name, subject, body_text, event_type, order_id, delivery_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    "maya.lin@trailcraft.co.uk",
    "Maya Lin",
    "[PRESSWORK] Proof v1 Ready for Review — ORD-10041",
    "Your order ORD-10041 (Tyvek Race & Event Bibs, Qty 150) has proof v1 ready in your Customer Dashboard. Please approve or request changes.",
    "PROOF_READY",
    "ord-10041",
    "LOGGED"
  );
}
