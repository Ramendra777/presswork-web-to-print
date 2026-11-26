"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  CreditCard,
  Eye,
  FileSpreadsheet,
  FileUp,
  Lock,
  Plus,
  RotateCw,
  ShieldCheck,
  Trash2,
  Type,
  Upload,
} from "lucide-react";
import {
  CanvasElement,
  CsvMergeData,
  DesignPayload,
  Orientation,
  Product,
  ProductConfig,
} from "@/types";
import {
  calculatePricing,
  clampProductDimensions,
  formatMoney,
  resolveOrientedDimensions,
} from "@/lib/pricing";
import {
  buildDefaultElementsFromProduct,
  clampElementToPrintArea,
  computeDesignReadinessScore,
  computeFittedFontSizePt,
  getPrintArea,
} from "@/lib/fitting";
import { useAuth } from "@/context/AuthContext";

interface PrintDesignerProps {
  products: Product[];
  initialProductSlug?: string;
  initialWidth?: number;
  initialHeight?: number;
  initialOrientation?: Orientation;
  initialMaterialId?: string;
  initialQuantity?: number;
  initialDesign?: DesignPayload | null;
  initialDesignName?: string;
}

const SWATCHES = ["#141517", "#E05220", "#1D6B52", "#263238", "#FAF9F6", "#B46A16"];
const BG_SWATCHES = ["#FAF9F6", "#F3F1EC", "#141517", "#E05220", "#1D6B52", "#FFFFFF"];

function parseCsvText(csvText: string, fileName: string): CsvMergeData | null {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  const splitRow = (line: string): string[] => {
    const out: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitRow(lines[0]).map((h) => h.replace(/^"|"$/g, ""));
  const rows = lines.slice(1).map((line) => {
    const vals = splitRow(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (vals[idx] ?? "").replace(/^"|"$/g, "");
    });
    return obj;
  });

  return { fileName, headers, rows };
}

export function PrintDesigner({
  products,
  initialProductSlug,
  initialWidth,
  initialHeight,
  initialOrientation,
  initialMaterialId,
  initialQuantity,
  initialDesign,
  initialDesignName,
}: PrintDesignerProps) {
  const router = useRouter();
  const { user, openAuthModal } = useAuth();

  const startProduct =
    products.find((p) => p.slug === initialProductSlug || p.id === initialProductSlug) ??
    products[0];

  const [productId, setProductId] = useState<string>(startProduct.id);
  const product = useMemo(
    () => products.find((p) => p.id === productId) ?? products[0],
    [products, productId]
  );

  const [widthMm, setWidthMm] = useState<number>(
    initialWidth ?? startProduct.defaultWidthMm
  );
  const [heightMm, setHeightMm] = useState<number>(
    initialHeight ?? startProduct.defaultHeightMm
  );
  const [orientation, setOrientation] = useState<Orientation>(
    initialOrientation ?? startProduct.orientations[0] ?? "landscape"
  );
  const [materialId, setMaterialId] = useState<string>(
    initialMaterialId ?? startProduct.materials[0]?.id ?? ""
  );
  const [quantity, setQuantity] = useState<number>(
    initialQuantity ?? Math.max(startProduct.specs.minOrderQty, 100)
  );

  const [designMode, setDesignMode] = useState<"designer" | "upload">(
    initialDesign?.mode ?? "designer"
  );
  const [bgColor, setBgColor] = useState<string>(
    initialDesign?.backgroundColor ?? "#FAF9F6"
  );
  const [elements, setElements] = useState<CanvasElement[]>(() =>
    initialDesign?.elements?.length
      ? initialDesign.elements
      : buildDefaultElementsFromProduct(
          startProduct,
          initialWidth ?? startProduct.defaultWidthMm,
          initialHeight ?? startProduct.defaultHeightMm
        )
  );
  const [selectedElId, setSelectedElId] = useState<string | null>(
    elements[0]?.id ?? null
  );
  const [proofPreviewMode, setProofPreviewMode] = useState<boolean>(false);

  const [uploadedFile, setUploadedFile] = useState<DesignPayload["uploadedFile"]>(
    initialDesign?.uploadedFile
  );
  const [csvData, setCsvData] = useState<CsvMergeData | undefined>(
    initialDesign?.csvData
  );
  const [csvPreviewIdx, setCsvPreviewIdx] = useState<number>(0);

  const [designName, setDesignName] = useState<string>(
    initialDesignName || `${startProduct.name} Spec`
  );
  const [saveMessage, setSaveMessage] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  // Checkout Modal State
  const [checkoutOpen, setCheckoutOpen] = useState<boolean>(false);
  const [cardNumber, setCardNumber] = useState("4242 •••• •••• 4242");
  const [cardExpiry, setCardExpiry] = useState("09/29");
  const [cardCvc, setCardCvc] = useState("842");
  const [orderNotes, setOrderNotes] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);

  // Canvas drag/resize state
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    type: "move" | "resize";
    elId: string;
    startX: number;
    startY: number;
    origXMm: number;
    origYMm: number;
    origWMm: number;
    origHMm: number;
  } | null>(null);

  const printArea = useMemo(
    () => getPrintArea(widthMm, heightMm, product.safeMarginMm),
    [widthMm, heightMm, product.safeMarginMm]
  );

  // Re-clamp all elements whenever dynamic dimensions change
  useEffect(() => {
    setElements((prev) => prev.map((el) => clampElementToPrintArea(el, printArea)));
  }, [printArea]);

  const handleProductChange = (newProdId: string) => {
    const next = products.find((p) => p.id === newProdId);
    if (!next) return;
    setProductId(next.id);
    setWidthMm(next.defaultWidthMm);
    setHeightMm(next.defaultHeightMm);
    setOrientation(next.orientations[0] ?? "landscape");
    setMaterialId(next.materials[0]?.id ?? "");
    setQuantity(Math.max(next.specs.minOrderQty, 100));
    const defaults = buildDefaultElementsFromProduct(
      next,
      next.defaultWidthMm,
      next.defaultHeightMm
    );
    setElements(defaults);
    setSelectedElId(defaults[0]?.id ?? null);
    setDesignName(`${next.name} Spec`);
    setCsvData(undefined);
    setCsvPreviewIdx(0);
  };

  const applyDimensions = (nextW: number, nextH: number, nextOri: Orientation) => {
    const oriented = resolveOrientedDimensions(nextW, nextH, nextOri);
    const clamped = clampProductDimensions(product, oriented.widthMm, oriented.heightMm);
    setWidthMm(clamped.widthMm);
    setHeightMm(clamped.heightMm);
    setOrientation(nextOri);
  };

  const config: ProductConfig = useMemo(
    () => ({
      productId: product.id,
      widthMm,
      heightMm,
      orientation,
      materialId,
      quantity,
    }),
    [product.id, widthMm, heightMm, orientation, materialId, quantity]
  );

  const pricing = useMemo(() => calculatePricing(product, config), [product, config]);

  const designPayload: DesignPayload = useMemo(() => {
    const payload: DesignPayload = {
      mode: designMode,
      backgroundColor: bgColor,
      elements,
      uploadedFile,
      csvData,
      readinessScore: 100,
    };
    payload.readinessScore = computeDesignReadinessScore(
      product,
      widthMm,
      heightMm,
      payload
    );
    return payload;
  }, [designMode, bgColor, elements, uploadedFile, csvData, product, widthMm, heightMm]);

  const selectedElement = useMemo(
    () => elements.find((e) => e.id === selectedElId) ?? null,
    [elements, selectedElId]
  );

  const updateElement = useCallback(
    (elId: string, patch: Partial<CanvasElement>) => {
      setElements((prev) =>
        prev.map((el) =>
          el.id === elId ? clampElementToPrintArea({ ...el, ...patch }, printArea) : el
        )
      );
    },
    [printArea]
  );

  // Pointer drag & resize strictly locked to printArea
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      const box = canvasBoxRef.current;
      if (!drag || !box) return;

      const rect = box.getBoundingClientRect();
      const totalWidthMm = widthMm + product.bleedMm * 2;
      const pxPerMm = rect.width / totalWidthMm;
      const dxMm = (e.clientX - drag.startX) / pxPerMm;
      const dyMm = (e.clientY - drag.startY) / pxPerMm;

      if (drag.type === "move") {
        updateElement(drag.elId, {
          xMm: drag.origXMm + dxMm,
          yMm: drag.origYMm + dyMm,
        });
      } else {
        updateElement(drag.elId, {
          widthMm: Math.max(8, drag.origWMm + dxMm),
          heightMm: Math.max(6, drag.origHMm + dyMm),
        });
      }
    };

    const onPointerUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [widthMm, product.bleedMm, updateElement]);

  const addTextElement = () => {
    const newEl = clampElementToPrintArea(
      {
        id: `el-${Date.now()}`,
        type: "text",
        label: "Custom Text",
        xMm: printArea.xMm + printArea.widthMm * 0.15,
        yMm: printArea.yMm + printArea.heightMm * 0.4,
        widthMm: printArea.widthMm * 0.7,
        heightMm: Math.max(12, printArea.heightMm * 0.2),
        rotationDeg: 0,
        text: "CUSTOM SPEC LINE",
        fontFamily: "Space Grotesk",
        fontSizePt: 22,
        minFontSizePt: 8,
        maxFontSizePt: 64,
        letterSpacingEm: 0.04,
        shrinkToFit: true,
        color: "#141517",
        align: "center",
        fontWeight: 700,
      },
      printArea
    );
    setElements((prev) => [...prev, newEl]);
    setSelectedElId(newEl.id);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const sizeMm = Math.min(printArea.widthMm, printArea.heightMm) * 0.38;
      const imgEl = clampElementToPrintArea(
        {
          id: `img-${Date.now()}`,
          type: "image",
          label: file.name,
          xMm: printArea.xMm + 4,
          yMm: printArea.yMm + 4,
          widthMm: sizeMm,
          heightMm: sizeMm,
          rotationDeg: 0,
          srcDataUrl: dataUrl,
          fileName: file.name,
          opacity: 1,
        },
        printArea
      );
      setElements((prev) => [...prev, imgEl]);
      setSelectedElId(imgEl.id);
    };
    reader.readAsDataURL(file);
  };

  const handleFinishedArtworkUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["pdf", "svg", "ai", "png"].includes(ext)) {
      setErrorMsg("Supported finished artwork formats: PDF, SVG, AI, PNG.");
      return;
    }
    setErrorMsg("");
    const reader = new FileReader();
    reader.onload = () => {
      setUploadedFile({
        fileName: file.name,
        mimeType: file.type || `application/${ext}`,
        sizeBytes: file.size,
        previewDataUrl: String(reader.result || ""),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCsvText(String(reader.result || ""), file.name);
      if (!parsed) {
        setErrorMsg("CSV must include a header row and at least 1 data row.");
        return;
      }
      setErrorMsg("");
      setCsvData(parsed);
      setCsvPreviewIdx(0);
    };
    reader.readAsText(file);
  };

  const loadSampleCsv = () => {
    const sample = `bib_number,rider_name,event_name
101,"MAYA LIN · ELITE WOMEN","HIGHLAND GRAVEL 100"
102,"CALLUM ROSS · VET 40","HIGHLAND GRAVEL 100"
103,"MAXIMILIAN VON HOHENZOLLERN · ULTRA OPEN","HIGHLAND GRAVEL 100"
104,"ELENA VANCE · SINGLE SPEED","HIGHLAND GRAVEL 100"`;
    const parsed = parseCsvText(sample, "sample-event-roster.csv");
    if (parsed) {
      setCsvData(parsed);
      setCsvPreviewIdx(0);
    }
  };

  const handleSaveDesign = async () => {
    if (!user) {
      openAuthModal("register");
      return;
    }
    setErrorMsg("");
    setSaveMessage("");
    const res = await fetch("/api/designs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: designName,
        productId: product.id,
        config,
        design: designPayload,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || "Could not save design.");
      return;
    }
    setSaveMessage(`Saved to account (Readiness ${data.readinessScore}/100)`);
  };

  const handlePlaceOrder = async (isQuoteOnly: boolean) => {
    if (!user) {
      openAuthModal("login");
      return;
    }
    setPlacingOrder(true);
    setErrorMsg("");

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          config,
          design: designPayload,
          designName,
          saveDesign: true,
          isQuoteOnly,
          notes: orderNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Order failed.");
        return;
      }
      setCheckoutOpen(false);
      router.push(`/dashboard?newOrder=${data.order.orderNumber}`);
    } catch {
      setErrorMsg("Network error placing order.");
    } finally {
      setPlacingOrder(false);
    }
  };

  // Active CSV preview row if CSV merge is attached
  const activeCsvRow = csvData?.rows?.[csvPreviewIdx];

  const totalW = widthMm + product.bleedMm * 2;
  const totalH = heightMm + product.bleedMm * 2;
  const aspectRatio = totalW / totalH;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Top Studio Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
            <span>WEB-TO-PRINT STUDIO</span>
            <span>·</span>
            <span>{product.divisionName}</span>
          </div>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-ink">
            {product.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-industrial-sage/40 bg-industrial-sageSoft px-3 py-1.5 font-mono text-xs font-semibold text-industrial-sage">
            <Lock className="h-3.5 w-3.5" />
            Readiness {designPayload.readinessScore}/100
          </span>
          <button
            type="button"
            onClick={handleSaveDesign}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-canvas"
          >
            <Bookmark className="h-3.5 w-3.5" />
            Save Design
          </button>
          <button
            type="button"
            onClick={() => {
              if (!user) {
                openAuthModal("login");
              } else {
                setCheckoutOpen(true);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-surface transition hover:bg-accent-hover"
          >
            Checkout · {formatMoney(pricing.totalIncVat)}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {saveMessage && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-industrial-sage bg-industrial-sageSoft px-3 py-2 text-xs font-semibold text-industrial-sage">
          <CheckCircle2 className="h-4 w-4" />
          {saveMessage}
        </div>
      )}
      {errorMsg && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          <AlertCircle className="h-4 w-4" />
          {errorMsg}
        </div>
      )}

      {/* Main 3-Column Studio Workspace */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        {/* LEFT COLUMN: Parameter-Driven Product Configuration & Live Pricing */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-xl border border-border bg-surface p-4">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
              1. Parameter Configuration
            </h2>

            <div className="mt-3 space-y-3">
              <div>
                <label className="block font-mono text-[10px] uppercase text-muted">
                  Division / Product
                </label>
                <select
                  value={product.id}
                  onChange={(e) => handleProductChange(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs font-semibold outline-none focus:border-ink"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.divisionName} — {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Dynamic Sizing */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-mono text-[10px] uppercase text-muted">
                    Width ({product.minWidthMm}–{product.maxWidthMm} mm)
                  </label>
                  <input
                    type="number"
                    min={product.minWidthMm}
                    max={product.maxWidthMm}
                    value={widthMm}
                    onChange={(e) =>
                      applyDimensions(Number(e.target.value) || product.defaultWidthMm, heightMm, orientation)
                    }
                    className="mt-1 w-full rounded-lg border border-border bg-canvas px-2.5 py-1.5 font-mono text-xs font-semibold outline-none focus:border-ink"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-muted">
                    Height ({product.minHeightMm}–{product.maxHeightMm} mm)
                  </label>
                  <input
                    type="number"
                    min={product.minHeightMm}
                    max={product.maxHeightMm}
                    value={heightMm}
                    onChange={(e) =>
                      applyDimensions(widthMm, Number(e.target.value) || product.defaultHeightMm, orientation)
                    }
                    className="mt-1 w-full rounded-lg border border-border bg-canvas px-2.5 py-1.5 font-mono text-xs font-semibold outline-none focus:border-ink"
                  />
                </div>
              </div>

              {/* Presets */}
              <div className="flex flex-wrap gap-1.5">
                {product.presetSizes.map((ps) => (
                  <button
                    key={ps.label}
                    type="button"
                    onClick={() => applyDimensions(ps.widthMm, ps.heightMm, orientation)}
                    className="rounded border border-border bg-canvas px-2 py-1 font-mono text-[10px] font-medium text-ink hover:border-accent"
                  >
                    {ps.label}
                  </button>
                ))}
              </div>

              {/* Orientation */}
              <div>
                <label className="block font-mono text-[10px] uppercase text-muted">
                  Orientation
                </label>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {product.orientations.map((ori) => (
                    <button
                      key={ori}
                      type="button"
                      onClick={() => applyDimensions(widthMm, heightMm, ori)}
                      className={`rounded-lg border py-1.5 font-mono text-[11px] font-semibold capitalize ${
                        orientation === ori
                          ? "border-ink bg-ink text-surface"
                          : "border-border bg-canvas text-muted hover:text-ink"
                      }`}
                    >
                      {ori}
                    </button>
                  ))}
                </div>
              </div>

              {/* Material */}
              <div>
                <label className="block font-mono text-[10px] uppercase text-muted">
                  Material Stock
                </label>
                <select
                  value={materialId}
                  onChange={(e) => setMaterialId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs font-medium outline-none focus:border-ink"
                >
                  {product.materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.finish})
                    </option>
                  ))}
                </select>
              </div>

              {/* Quantity */}
              <div>
                <label className="block font-mono text-[10px] uppercase text-muted">
                  Quantity (Auto Volume Discount)
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="number"
                    min={product.specs.minOrderQty}
                    max={100000}
                    value={quantity}
                    onChange={(e) =>
                      setQuantity(
                        Math.max(product.specs.minOrderQty, Number(e.target.value) || 1)
                      )
                    }
                    className="w-24 rounded-lg border border-border bg-canvas px-2.5 py-1.5 font-mono text-xs font-bold outline-none focus:border-ink"
                  />
                  {[50, 100, 250, 500].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuantity(Math.max(product.specs.minOrderQty, q))}
                      className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold ${
                        quantity === q
                          ? "border-accent bg-accentSoft text-accent"
                          : "border-border bg-canvas text-muted"
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Pricing Summary */}
            <div className="mt-4 rounded-lg border border-ink bg-canvas p-3.5">
              <div className="flex items-baseline justify-between">
                <div>
                  <span className="block font-mono text-[10px] uppercase text-muted">
                    Total inc. VAT
                  </span>
                  <span className="font-display text-2xl font-bold text-ink">
                    {formatMoney(pricing.totalIncVat)}
                  </span>
                </div>
                <div className="text-right font-mono text-xs">
                  <span className="block font-bold text-accent">
                    {formatMoney(pricing.unitIncVat)} / unit
                  </span>
                  <span className="text-[10px] text-industrial-sage">
                    {pricing.discountLabel}
                  </span>
                </div>
              </div>
              <div className="mt-2 flex justify-between border-t border-border pt-2 font-mono text-[10px] text-muted">
                <span>Ex-VAT: {formatMoney(pricing.subtotalExVat)}</span>
                <span>VAT (20%): {formatMoney(pricing.vatAmount)}</span>
                <span>Saved: {formatMoney(pricing.discountSavingsExVat)}</span>
              </div>
            </div>
          </div>

          {/* CSV Variable-Data Merge Card */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
                <FileSpreadsheet className="h-3.5 w-3.5 text-accent" />
                CSV Variable-Data Merge
              </h2>
              {product.supportsCsvMerge ? (
                <span className="rounded bg-industrial-sageSoft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-industrial-sage">
                  ENABLED
                </span>
              ) : (
                <span className="font-mono text-[10px] text-muted">OPTIONAL</span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              Upload a CSV roster (e.g., <code className="font-mono">bib_number, rider_name</code>)
              to auto-generate one high-res PDF &amp; PNG per row on the server.
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink">
                <Upload className="h-3.5 w-3.5" />
                Upload CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={loadSampleCsv}
                className="rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-accent hover:border-accent"
              >
                Load Sample Race CSV
              </button>
              {csvData && (
                <button
                  type="button"
                  onClick={() => {
                    setCsvData(undefined);
                    setCsvPreviewIdx(0);
                  }}
                  className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted hover:text-red-600"
                >
                  Clear
                </button>
              )}
            </div>

            {csvData && (
              <div className="mt-3 rounded-lg border border-border bg-canvas p-2.5">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-semibold text-ink">{csvData.fileName}</span>
                  <span className="text-industrial-sage">
                    {csvData.rows.length} rows ready
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCsvPreviewIdx((i) =>
                        i > 0 ? i - 1 : csvData.rows.length - 1
                      )
                    }
                    className="rounded border border-border bg-surface px-2 py-1 font-mono text-[10px]"
                  >
                    Prev Row
                  </button>
                  <span className="truncate font-mono text-[11px] font-semibold">
                    Row {csvPreviewIdx + 1}/{csvData.rows.length}:{" "}
                    {Object.values(csvData.rows[csvPreviewIdx] || {})[0]}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCsvPreviewIdx((i) => (i + 1) % csvData.rows.length)
                    }
                    className="rounded border border-border bg-surface px-2 py-1 font-mono text-[10px]"
                  >
                    Next Row
                  </button>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* CENTER + RIGHT: Interactive Web-to-Print Designer Canvas + Element Inspector */}
        <section className="space-y-4 lg:col-span-8">
          {/* Mode Switcher & Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
            <div className="flex rounded-lg bg-canvas p-1">
              <button
                type="button"
                onClick={() => setDesignMode("designer")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  designMode === "designer"
                    ? "bg-ink text-surface"
                    : "text-muted hover:text-ink"
                }`}
              >
                In-Browser Designer
              </button>
              <button
                type="button"
                onClick={() => setDesignMode("upload")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  designMode === "upload"
                    ? "bg-ink text-surface"
                    : "text-muted hover:text-ink"
                }`}
              >
                Upload Artwork (PDF/SVG/AI/PNG)
              </button>
            </div>

            {designMode === "designer" && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addTextElement}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Text
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-ink">
                  <Upload className="h-3.5 w-3.5" />
                  Logo / Image
                  <input
                    type="file"
                    accept="image/png,image/svg+xml,image/jpeg"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setProofPreviewMode((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    proofPreviewMode
                      ? "border-industrial-sage bg-industrial-sage text-surface"
                      : "border-ink bg-surface text-ink hover:bg-canvas"
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  {proofPreviewMode ? "Real-Time Proof ON" : "Preview Proof"}
                </button>
              </div>
            )}
          </div>

          {designMode === "upload" ? (
            <div className="rounded-xl border border-dashed border-ink/40 bg-surface p-8 text-center">
              <FileUp className="mx-auto h-10 w-10 text-accent" />
              <h3 className="mt-3 font-display text-lg font-bold">
                Upload Print-Ready Artwork
              </h3>
              <p className="mt-1 text-xs text-muted">
                Accepted formats: <strong>PDF, SVG, AI, PNG</strong> · Target spec:{" "}
                <span className="font-mono">
                  {widthMm}×{heightMm}mm (+{product.bleedMm}mm bleed, {product.dpi} DPI)
                </span>
              </p>
              <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-xs font-semibold text-surface hover:bg-accent">
                <Upload className="h-4 w-4" />
                Choose Artwork File
                <input
                  type="file"
                  accept=".pdf,.svg,.ai,.png,application/pdf,image/svg+xml,image/png"
                  onChange={handleFinishedArtworkUpload}
                  className="hidden"
                />
              </label>

              {uploadedFile && (
                <div className="mx-auto mt-6 max-w-md rounded-xl border border-industrial-sage bg-industrial-sageSoft p-4 text-left">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-industrial-sage">
                      PRE-FLIGHT ATTACHED
                    </span>
                    <span className="font-mono text-[11px] text-muted">
                      {(uploadedFile.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-sm font-semibold text-ink">
                    {uploadedFile.fileName}
                  </p>
                  {uploadedFile.previewDataUrl?.startsWith("data:image/") && (
                    <img
                      src={uploadedFile.previewDataUrl}
                      alt="Uploaded artwork preview"
                      className="mt-3 max-h-48 w-full rounded border border-border bg-surface object-contain p-2"
                    />
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-4 xl:grid-cols-12">
              {/* Interactive Print Canvas */}
              <div className="rounded-xl border border-border bg-drafting-grid p-4 sm:p-6 xl:col-span-7">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted">
                  <span className="inline-flex items-center gap-1 text-industrial-sage font-semibold">
                    <Lock className="h-3 w-3" />
                    LOCKED PRINT ZONE: {printArea.widthMm.toFixed(0)}×
                    {printArea.heightMm.toFixed(0)}mm
                  </span>
                  <span>
                    TRIM: {widthMm}×{heightMm}mm · BLEED: {product.bleedMm}mm ·{" "}
                    {product.dpi} DPI
                  </span>
                </div>

                {/* Aspect-Accurate Sheet Container */}
                <div className="flex items-center justify-center py-2">
                  <div
                    ref={canvasBoxRef}
                    onClick={() => setSelectedElId(null)}
                    style={{
                      aspectRatio: `${aspectRatio}`,
                      backgroundColor: bgColor,
                    }}
                    className="relative w-full max-w-[560px] select-none overflow-hidden rounded border border-ink/30 shadow-plate"
                  >
                    {/* Bleed Overlay Zone (hidden in clean proof or shown lightly) */}
                    {!proofPreviewMode && product.bleedMm > 0 && (
                      <div
                        style={{
                          inset: 0,
                        }}
                        className="pointer-events-none absolute bg-bleed-hatch opacity-45"
                      />
                    )}

                    {/* Trim Box Guide */}
                    <div
                      style={{
                        left: `${(product.bleedMm / totalW) * 100}%`,
                        top: `${(product.bleedMm / totalH) * 100}%`,
                        width: `${(widthMm / totalW) * 100}%`,
                        height: `${(heightMm / totalH) * 100}%`,
                      }}
                      className={`pointer-events-none absolute ${
                        proofPreviewMode
                          ? "border border-ink/40"
                          : "border border-dashed border-accent"
                      }`}
                    />

                    {/* Safe Locked Print Area Guide */}
                    {!proofPreviewMode && (
                      <div
                        style={{
                          left: `${((product.bleedMm + printArea.xMm) / totalW) * 100}%`,
                          top: `${((product.bleedMm + printArea.yMm) / totalH) * 100}%`,
                          width: `${(printArea.widthMm / totalW) * 100}%`,
                          height: `${(printArea.heightMm / totalH) * 100}%`,
                        }}
                        className="pointer-events-none absolute border border-dashed border-industrial-sage/80"
                      />
                    )}

                    {/* Elements inside Print Area */}
                    {elements.map((el) => {
                      const isSelected = !proofPreviewMode && el.id === selectedElId;
                      const leftPct = ((product.bleedMm + el.xMm) / totalW) * 100;
                      const topPct = ((product.bleedMm + el.yMm) / totalH) * 100;
                      const widthPct = (el.widthMm / totalW) * 100;
                      const heightPct = (el.heightMm / totalH) * 100;

                      // Substitute active CSV row if present
                      let displayText = el.text ?? "";
                      if (
                        activeCsvRow &&
                        el.fieldKey &&
                        activeCsvRow[el.fieldKey] !== undefined
                      ) {
                        displayText = activeCsvRow[el.fieldKey];
                      }

                      const fitted =
                        el.type === "text"
                          ? computeFittedFontSizePt({
                              text: displayText,
                              boxWidthMm: el.widthMm,
                              boxHeightMm: el.heightMm,
                              requestedFontSizePt: el.fontSizePt ?? 24,
                              minFontSizePt: el.minFontSizePt ?? 6,
                              maxFontSizePt: el.maxFontSizePt ?? 160,
                              letterSpacingEm: el.letterSpacingEm ?? 0,
                              shrinkToFit: el.shrinkToFit ?? true,
                            })
                          : null;

                      // Scale pt to preview box proportionally (roughly 1mm ~ 2.4px at 540px width for 210mm sheet)
                      const approxCanvasWidthPx = 480;
                      const pxPerMm = approxCanvasWidthPx / totalW;
                      const fontSizePx = fitted
                        ? Math.max(8, fitted.fittedFontSizePt * 0.3528 * pxPerMm)
                        : 14;

                      return (
                        <div
                          key={el.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!proofPreviewMode) setSelectedElId(el.id);
                          }}
                          onPointerDown={(e) => {
                            if (proofPreviewMode) return;
                            e.stopPropagation();
                            setSelectedElId(el.id);
                            dragStateRef.current = {
                              type: "move",
                              elId: el.id,
                              startX: e.clientX,
                              startY: e.clientY,
                              origXMm: el.xMm,
                              origYMm: el.yMm,
                              origWMm: el.widthMm,
                              origHMm: el.heightMm,
                            };
                          }}
                          style={{
                            left: `${leftPct}%`,
                            top: `${topPct}%`,
                            width: `${widthPct}%`,
                            height: `${heightPct}%`,
                            transform: `rotate(${el.rotationDeg}deg)`,
                          }}
                          className={`absolute flex items-center justify-center ${
                            proofPreviewMode ? "cursor-default" : "cursor-move"
                          } ${
                            isSelected
                              ? "ring-2 ring-accent ring-offset-1"
                              : !proofPreviewMode
                              ? "hover:ring-1 hover:ring-ink/40"
                              : ""
                          }`}
                        >
                          {el.type === "image" && el.srcDataUrl ? (
                            <img
                              src={el.srcDataUrl}
                              alt={el.label || "Logo"}
                              draggable={false}
                              className="h-full w-full object-contain pointer-events-none"
                            />
                          ) : (
                            <div
                              style={{
                                color: el.color || "#141517",
                                fontFamily: el.fontFamily || "Space Grotesk",
                                fontWeight: el.fontWeight || 700,
                                fontSize: `${fontSizePx}px`,
                                letterSpacing: `${el.letterSpacingEm ?? 0}em`,
                                textAlign: el.align || "center",
                                lineHeight: 1.12,
                              }}
                              className="w-full overflow-hidden whitespace-pre-wrap break-words px-1 pointer-events-none"
                            >
                              {fitted ? fitted.lines.join("\n") : displayText}
                            </div>
                          )}

                          {/* Bottom-right Resize Handle */}
                          {isSelected && (
                            <div
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                dragStateRef.current = {
                                  type: "resize",
                                  elId: el.id,
                                  startX: e.clientX,
                                  startY: e.clientY,
                                  origXMm: el.xMm,
                                  origYMm: el.yMm,
                                  origWMm: el.widthMm,
                                  origHMm: el.heightMm,
                                };
                              }}
                              title="Drag to resize within print area"
                              className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-surface bg-accent shadow"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Legend */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 font-mono text-[10px] text-muted">
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-3 border border-dashed border-accent" />
                      Trim Line
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-3 border border-dashed border-industrial-sage" />
                      Locked Print Area
                    </span>
                  </div>
                  <span>Drag or resize — clamped automatically</span>
                </div>
              </div>

              {/* Right Element Inspector & Placeholder Fitting Rules */}
              <div className="space-y-4 rounded-xl border border-border bg-surface p-4 xl:col-span-5">
                <div className="border-b border-border pb-3">
                  <label className="block font-mono text-[10px] uppercase text-muted">
                    Design Name &amp; Substrate Fill
                  </label>
                  <input
                    type="text"
                    value={designName}
                    onChange={(e) => setDesignName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-ink"
                  />
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-muted">BG:</span>
                    {BG_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setBgColor(c)}
                        style={{ backgroundColor: c }}
                        className={`h-5 w-5 rounded border ${
                          bgColor === c ? "border-accent ring-1 ring-accent" : "border-ink/25"
                        }`}
                        aria-label={`Background ${c}`}
                      />
                    ))}
                    <input
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="h-5 w-7 cursor-pointer rounded border border-border bg-transparent"
                    />
                  </div>
                </div>

                {selectedElement ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-ink">
                        <Type className="h-3.5 w-3.5 text-accent" />
                        {selectedElement.label || "Selected Layer"}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setElements((prev) =>
                            prev.filter((el) => el.id !== selectedElement.id)
                          );
                          setSelectedElId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] text-muted hover:border-red-300 hover:text-red-600"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    </div>

                    {selectedElement.type === "text" && (
                      <>
                        <div>
                          <label className="block font-mono text-[10px] uppercase text-muted">
                            Content {selectedElement.fieldKey ? `(CSV key: ${selectedElement.fieldKey})` : ""}
                          </label>
                          <textarea
                            rows={2}
                            value={selectedElement.text ?? ""}
                            onChange={(e) =>
                              updateElement(selectedElement.id, { text: e.target.value })
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-xs font-medium outline-none focus:border-ink"
                          />
                        </div>

                        {/* Fitting Rules Readout */}
                        {(() => {
                          const fitted = computeFittedFontSizePt({
                            text: selectedElement.text ?? "",
                            boxWidthMm: selectedElement.widthMm,
                            boxHeightMm: selectedElement.heightMm,
                            requestedFontSizePt: selectedElement.fontSizePt ?? 24,
                            minFontSizePt: selectedElement.minFontSizePt ?? 6,
                            maxFontSizePt: selectedElement.maxFontSizePt ?? 160,
                            letterSpacingEm: selectedElement.letterSpacingEm ?? 0,
                            shrinkToFit: selectedElement.shrinkToFit ?? true,
                          });
                          return (
                            <div className="rounded-lg border border-border bg-canvas p-2.5 font-mono text-[10px]">
                              <div className="flex items-center justify-between">
                                <span className="text-muted">Fitting Engine</span>
                                <span className="font-bold text-industrial-sage">
                                  Req {selectedElement.fontSizePt}pt → Fit {fitted.fittedFontSizePt}pt
                                </span>
                              </div>
                              <div className="mt-1 flex items-center justify-between text-muted">
                                <span>
                                  Bounds: {selectedElement.minFontSizePt}–
                                  {selectedElement.maxFontSizePt}pt
                                </span>
                                <label className="flex items-center gap-1 text-ink">
                                  <input
                                    type="checkbox"
                                    checked={selectedElement.shrinkToFit ?? true}
                                    onChange={(e) =>
                                      updateElement(selectedElement.id, {
                                        shrinkToFit: e.target.checked,
                                      })
                                    }
                                  />
                                  Shrink-to-fit
                                </label>
                              </div>
                            </div>
                          );
                        })()}

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-mono text-[10px] uppercase text-muted">
                              Target Size ({selectedElement.fontSizePt}pt)
                            </label>
                            <input
                              type="range"
                              min={selectedElement.minFontSizePt ?? 6}
                              max={selectedElement.maxFontSizePt ?? 140}
                              value={selectedElement.fontSizePt ?? 24}
                              onChange={(e) =>
                                updateElement(selectedElement.id, {
                                  fontSizePt: Number(e.target.value),
                                })
                              }
                              className="mt-1 w-full accent-accent"
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] uppercase text-muted">
                              Tracking ({(selectedElement.letterSpacingEm ?? 0).toFixed(2)}em)
                            </label>
                            <input
                              type="range"
                              min={-0.05}
                              max={0.25}
                              step={0.01}
                              value={selectedElement.letterSpacingEm ?? 0}
                              onChange={(e) =>
                                updateElement(selectedElement.id, {
                                  letterSpacingEm: Number(e.target.value),
                                })
                              }
                              className="mt-1 w-full accent-accent"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-mono text-[10px] uppercase text-muted">
                              Typeface
                            </label>
                            <select
                              value={selectedElement.fontFamily || "Space Grotesk"}
                              onChange={(e) =>
                                updateElement(selectedElement.id, {
                                  fontFamily: e.target.value,
                                })
                              }
                              className="mt-1 w-full rounded border border-border bg-canvas px-2 py-1 text-xs"
                            >
                              <option value="Space Grotesk">Space Grotesk</option>
                              <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                              <option value="JetBrains Mono">JetBrains Mono</option>
                            </select>
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] uppercase text-muted">
                              Align
                            </label>
                            <div className="mt-1 grid grid-cols-3 gap-1">
                              {(["left", "center", "right"] as const).map((al) => (
                                <button
                                  key={al}
                                  type="button"
                                  onClick={() =>
                                    updateElement(selectedElement.id, { align: al })
                                  }
                                  className={`rounded border py-1 font-mono text-[10px] uppercase ${
                                    selectedElement.align === al
                                      ? "border-ink bg-ink text-surface"
                                      : "border-border bg-canvas text-muted"
                                  }`}
                                >
                                  {al[0]}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="block font-mono text-[10px] uppercase text-muted">
                            Ink Colour
                          </label>
                          <div className="mt-1 flex items-center gap-1.5">
                            {SWATCHES.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() =>
                                  updateElement(selectedElement.id, { color: c })
                                }
                                style={{ backgroundColor: c }}
                                className={`h-5 w-5 rounded border ${
                                  selectedElement.color === c
                                    ? "border-accent ring-1 ring-accent"
                                    : "border-ink/25"
                                }`}
                              />
                            ))}
                            <input
                              type="color"
                              value={selectedElement.color || "#141517"}
                              onChange={(e) =>
                                updateElement(selectedElement.id, {
                                  color: e.target.value,
                                })
                              }
                              className="h-5 w-7 cursor-pointer rounded border border-border"
                            />
                          </div>
                        </div>
                      </>
                    )}

                    {/* Rotation & Coordinates (clamped) */}
                    <div className="border-t border-border pt-2.5">
                      <label className="flex items-center justify-between font-mono text-[10px] uppercase text-muted">
                        <span className="inline-flex items-center gap-1">
                          <RotateCw className="h-3 w-3" />
                          Rotation ({selectedElement.rotationDeg}°)
                        </span>
                        <span>
                          X:{selectedElement.xMm.toFixed(1)} Y:
                          {selectedElement.yMm.toFixed(1)}mm
                        </span>
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={359}
                        value={selectedElement.rotationDeg}
                        onChange={(e) =>
                          updateElement(selectedElement.id, {
                            rotationDeg: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full accent-accent"
                      />
                    </div>
                  </div>
                ) : (
                  <p className="py-6 text-center text-xs text-muted">
                    Click any element on the print sheet to edit typography, fitting
                    rules, colour, size, or rotation.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* PER-ORDER CHECKOUT MODAL */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-ink bg-surface p-6 shadow-lifted">
            <div className="flex items-start justify-between border-b border-border pb-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-widest text-accent">
                  PER-ORDER TRANSACTIONAL CHECKOUT
                </p>
                <h2 className="mt-1 font-display text-xl font-bold">
                  Confirm Order &amp; Generate Proof v1
                </h2>
              </div>
              <button
                onClick={() => setCheckoutOpen(false)}
                className="rounded-lg border border-border px-2.5 py-1 text-xs text-muted hover:text-ink"
              >
                Close
              </button>
            </div>

            <div className="mt-4 rounded-lg border border-border bg-canvas p-3.5 text-xs">
              <div className="flex justify-between font-semibold text-ink">
                <span>
                  {product.name} ({widthMm}×{heightMm}mm)
                </span>
                <span className="font-mono">{quantity} units</span>
              </div>
              <div className="mt-1 flex justify-between text-muted">
                <span>Subtotal (ex-VAT)</span>
                <span className="font-mono">{formatMoney(pricing.subtotalExVat)}</span>
              </div>
              <div className="mt-0.5 flex justify-between text-muted">
                <span>VAT (20%)</span>
                <span className="font-mono">{formatMoney(pricing.vatAmount)}</span>
              </div>
              <div className="mt-2 flex justify-between border-t border-border pt-2 text-sm font-bold text-ink">
                <span>Total (VAT-Inclusive)</span>
                <span className="font-mono text-accent">
                  {formatMoney(pricing.totalIncVat)}
                </span>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-ink">
                  <CreditCard className="h-3.5 w-3.5 text-accent" />
                  PCI Gateway (Stripe / Test Mode)
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-industrial-sage">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  TLS + Xero ACCREC Ready
                </span>
              </div>

              <input
                type="text"
                value={cardNumber}
                onChange={(e) => setCardNumber(e.target.value)}
                aria-label="Card number"
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-xs outline-none focus:border-ink"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={cardExpiry}
                  onChange={(e) => setCardExpiry(e.target.value)}
                  aria-label="Expiry"
                  className="rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-xs outline-none focus:border-ink"
                />
                <input
                  type="text"
                  value={cardCvc}
                  onChange={(e) => setCardCvc(e.target.value)}
                  aria-label="CVC"
                  className="rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-xs outline-none focus:border-ink"
                />
              </div>
              <textarea
                rows={2}
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Optional production / delivery instructions..."
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs outline-none focus:border-ink"
              />
            </div>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={placingOrder}
                onClick={() => handlePlaceOrder(true)}
                className="flex-1 rounded-lg border border-ink bg-surface px-4 py-2.5 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-60"
              >
                Save as Quote
              </button>
              <button
                type="button"
                disabled={placingOrder}
                onClick={() => handlePlaceOrder(false)}
                className="flex-[2] inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-surface hover:bg-accent-hover disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                {placingOrder
                  ? "Processing..."
                  : `Pay ${formatMoney(pricing.totalIncVat)} & Generate Proof v1`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
