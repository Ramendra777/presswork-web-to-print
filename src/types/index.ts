export type UserRole = "customer" | "admin";

export type PipelineStage =
  | "QUOTE"
  | "ORDER"
  | "ARTWORK"
  | "PROOF"
  | "PRODUCTION"
  | "COMPLETED";

export const PIPELINE_STAGES: PipelineStage[] = [
  "QUOTE",
  "ORDER",
  "ARTWORK",
  "PROOF",
  "PRODUCTION",
  "COMPLETED",
];

export type ProofStatus =
  | "PENDING_REVIEW"
  | "CHANGES_REQUESTED"
  | "APPROVED"
  | "SUPERSEDED";

export type Orientation = "landscape" | "portrait" | "square";

export interface MaterialSpec {
  id: string;
  code: string;
  name: string;
  multiplier: number;
  thicknessMm: number;
  finish: string;
  outdoorRated: boolean;
  notes: string;
}

export interface VolumeTier {
  minQty: number;
  discountPercent: number;
  label: string;
}

export interface PresetSize {
  label: string;
  widthMm: number;
  heightMm: number;
}

export interface PlaceholderRule {
  id: string;
  label: string;
  fieldKey: string;
  defaultText: string;
  /** Normalized coordinates (0..1) inside the safe print area so rules scale to any dynamic size */
  relX: number;
  relY: number;
  relW: number;
  relH: number;
  minFontSizePt: number;
  maxFontSizePt: number;
  letterSpacingEm: number;
  shrinkToFit: boolean;
  align: "left" | "center" | "right";
  color: string;
  fontFamily: string;
  fontWeight: number;
}

export interface ProductSpecMeta {
  turnaroundDays: string;
  cuttingMethod: string;
  colorProfile: string;
  minOrderQty: number;
}

export interface Division {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  sortOrder: number;
  accentBadge: string;
  active: boolean;
}

export interface Product {
  id: string;
  divisionId: string;
  divisionSlug: string;
  divisionName: string;
  slug: string;
  name: string;
  summary: string;
  baseSetupFee: number;
  ratePerCm2: number;
  unitBaseCost: number;
  minWidthMm: number;
  maxWidthMm: number;
  minHeightMm: number;
  maxHeightMm: number;
  defaultWidthMm: number;
  defaultHeightMm: number;
  safeMarginMm: number;
  bleedMm: number;
  dpi: number;
  supportsCsvMerge: boolean;
  materials: MaterialSpec[];
  orientations: Orientation[];
  volumeTiers: VolumeTier[];
  placeholders: PlaceholderRule[];
  presetSizes: PresetSize[];
  specs: ProductSpecMeta;
  active: boolean;
}

export interface ProductConfig {
  productId: string;
  widthMm: number;
  heightMm: number;
  orientation: Orientation;
  materialId: string;
  quantity: number;
}

export interface PricingBreakdown {
  currency: string;
  vatRate: number;
  quantity: number;
  areaCm2: number;
  materialName: string;
  materialMultiplier: number;
  setupFeeExVat: number;
  baseUnitExVat: number;
  discountPercent: number;
  discountLabel: string;
  discountedUnitExVat: number;
  subtotalExVat: number;
  discountSavingsExVat: number;
  vatAmount: number;
  totalIncVat: number;
  unitIncVat: number;
  nextTierHint: { minQty: number; discountPercent: number; unitsNeeded: number } | null;
}

export interface CanvasElement {
  id: string;
  type: "text" | "image";
  label?: string;
  fieldKey?: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  text?: string;
  fontFamily?: string;
  fontSizePt?: number;
  minFontSizePt?: number;
  maxFontSizePt?: number;
  letterSpacingEm?: number;
  shrinkToFit?: boolean;
  color?: string;
  align?: "left" | "center" | "right";
  fontWeight?: number;
  srcDataUrl?: string;
  fileName?: string;
  opacity?: number;
}

export interface UploadedArtworkInfo {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Data URL for PNG/SVG previews or base64 payload for PDF/AI validation */
  previewDataUrl?: string;
  storedFileKey?: string;
}

export interface CsvMergeData {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
}

export interface DesignPayload {
  mode: "designer" | "upload";
  backgroundColor: string;
  elements: CanvasElement[];
  uploadedFile?: UploadedArtworkInfo;
  csvData?: CsvMergeData;
  readinessScore: number;
}

export interface XeroLineItem {
  ItemCode: string;
  Description: string;
  Quantity: number;
  UnitAmount: number;
  AccountCode: string;
  TaxType: string;
  LineAmount: number;
  TaxAmount: number;
}

export interface XeroInvoicePayload {
  Type: "ACCREC";
  Status: "AUTHORISED" | "DRAFT";
  InvoiceNumber: string;
  Reference: string;
  Date: string;
  DueDate: string;
  CurrencyCode: string;
  LineAmountTypes: "Exclusive";
  Contact: {
    ContactID?: string;
    Name: string;
    EmailAddress: string;
    TaxNumber?: string;
  };
  LineItems: XeroLineItem[];
  SubTotal: number;
  TotalTax: number;
  Total: number;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  companyName: string;
  vatNumber: string;
  phone: string;
  role: UserRole;
  organizationId: string | null;
  status: string;
  createdAt: string;
}
