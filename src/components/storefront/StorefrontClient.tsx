"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Cpu,
  FileCheck2,
  Layers,
  Lock,
  Sparkles,
  Tag,
} from "lucide-react";
import { Division, Orientation, Product } from "@/types";
import {
  calculatePricing,
  clampProductDimensions,
  formatMoney,
  resolveOrientedDimensions,
} from "@/lib/pricing";
import { useAuth } from "@/context/AuthContext";

interface GalleryItem {
  id: string;
  divisionSlug: string;
  title: string;
  clientLabel: string;
  dimensionsLabel: string;
  materialLabel: string;
  finishLabel: string;
  dpiBleedLabel: string;
  svgArtwork: string;
}

interface StorefrontClientProps {
  divisions: Division[];
  products: Product[];
  gallery: GalleryItem[];
}

export function StorefrontClient({
  divisions,
  products,
  gallery,
}: StorefrontClientProps) {
  const { user, openAuthModal } = useAuth();

  // Live Instant-Price Calculator state
  const [selectedProductId, setSelectedProductId] = useState<string>(
    products[0]?.id ?? ""
  );
  const activeProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? products[0],
    [products, selectedProductId]
  );

  const [widthMm, setWidthMm] = useState<number>(activeProduct?.defaultWidthMm ?? 90);
  const [heightMm, setHeightMm] = useState<number>(activeProduct?.defaultHeightMm ?? 55);
  const [orientation, setOrientation] = useState<Orientation>(
    activeProduct?.orientations[0] ?? "landscape"
  );
  const [materialId, setMaterialId] = useState<string>(
    activeProduct?.materials[0]?.id ?? ""
  );
  const [quantity, setQuantity] = useState<number>(100);

  // Gallery division filter
  const [galleryFilter, setGalleryFilter] = useState<string>("ALL");

  const handleProductSwitch = (prodId: string) => {
    setSelectedProductId(prodId);
    const next = products.find((p) => p.id === prodId);
    if (!next) return;
    setWidthMm(next.defaultWidthMm);
    setHeightMm(next.defaultHeightMm);
    setOrientation(next.orientations[0] ?? "landscape");
    setMaterialId(next.materials[0]?.id ?? "");
    setQuantity(Math.max(next.specs.minOrderQty, 100));
  };

  const handleOrientationChange = (nextOri: Orientation) => {
    setOrientation(nextOri);
    if (!activeProduct) return;
    const oriented = resolveOrientedDimensions(widthMm, heightMm, nextOri);
    const clamped = clampProductDimensions(
      activeProduct,
      oriented.widthMm,
      oriented.heightMm
    );
    setWidthMm(clamped.widthMm);
    setHeightMm(clamped.heightMm);
  };

  const pricing = useMemo(() => {
    if (!activeProduct) return null;
    const clamped = clampProductDimensions(activeProduct, widthMm, heightMm);
    return calculatePricing(activeProduct, {
      productId: activeProduct.id,
      widthMm: clamped.widthMm,
      heightMm: clamped.heightMm,
      orientation,
      materialId,
      quantity,
    });
  }, [activeProduct, widthMm, heightMm, orientation, materialId, quantity]);

  const filteredGallery = useMemo(() => {
    if (galleryFilter === "ALL") return gallery;
    return gallery.filter((g) => g.divisionSlug === galleryFilter);
  }, [gallery, galleryFilter]);

  const studioCarryUrl = activeProduct
    ? `/studio?product=${activeProduct.slug}&w=${widthMm}&h=${heightMm}&ori=${orientation}&mat=${materialId}&qty=${quantity}`
    : "/studio";

  return (
    <div className="min-h-screen">
      {/* 1. HERO SECTION */}
      <section className="border-b border-border bg-drafting-grid">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-8">
              <div className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-surface px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-widest text-ink">
                <span className="h-2 w-2 rounded-full bg-accent" />
                Boutique Industrial Print House · 6 Divisions
              </div>
              <h1 className="mt-4 font-display text-4xl font-bold tracking-tight text-ink sm:text-5xl lg:text-6xl">
                Parameter-driven print,{" "}
                <span className="text-accent">engineered to press.</span>
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
                Configure exact millimetre dimensions, design inside locked printable
                zones, merge CSV runner rosters, approve versioned proofs, and trigger
                server-side high-resolution PDF &amp; PNG output—all on one owned platform.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/studio"
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-surface shadow-sm transition hover:bg-accent-hover"
                >
                  Open Web-to-Print Studio
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#calculator"
                  className="inline-flex items-center gap-2 rounded-lg border border-ink bg-surface px-5 py-3 text-sm font-semibold text-ink transition hover:bg-ink hover:text-surface"
                >
                  <Calculator className="h-4 w-4" />
                  Live Price Calculator
                </a>
                {!user && (
                  <button
                    onClick={() => openAuthModal("login")}
                    className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-sm font-semibold text-muted transition hover:border-ink hover:text-ink"
                  >
                    Sign In / Demo Credentials
                  </button>
                )}
              </div>
            </div>

            {/* Technical Production Spec Strip */}
            <div className="lg:col-span-4">
              <div className="rounded-xl border border-ink bg-surface p-5 shadow-plate">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-muted">
                    FLOOR TELEMETRY
                  </span>
                  <span className="rounded bg-industrial-sageSoft px-2 py-0.5 font-mono text-[10px] font-bold text-industrial-sage">
                    ONLINE · 300–600 DPI
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-canvas p-2.5">
                    <dt className="font-mono text-[10px] uppercase text-muted">Catalog Model</dt>
                    <dd className="mt-0.5 font-semibold text-ink">Parametric (Zero SKU Bloat)</dd>
                  </div>
                  <div className="rounded-lg bg-canvas p-2.5">
                    <dt className="font-mono text-[10px] uppercase text-muted">Volume Floor</dt>
                    <dd className="mt-0.5 font-semibold text-ink">Auto Tiers from 50+ Units</dd>
                  </div>
                  <div className="rounded-lg bg-canvas p-2.5">
                    <dt className="font-mono text-[10px] uppercase text-muted">CSV Merge</dt>
                    <dd className="mt-0.5 font-semibold text-ink">Per-Row PDF + PNG</dd>
                  </div>
                  <div className="rounded-lg bg-canvas p-2.5">
                    <dt className="font-mono text-[10px] uppercase text-muted">Approval Gate</dt>
                    <dd className="mt-0.5 font-semibold text-ink">v1/v2 Logged Sign-Off</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. PRODUCT HUB — SIX EQUAL-WEIGHT DIVISION TILES */}
      <section id="divisions" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
              § 01 · PRODUCT HUB
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Six print divisions, equal precision.
            </h2>
          </div>
          <p className="max-w-md text-xs text-muted sm:text-sm">
            Every division runs on parameter-driven sizing and material logic—configure
            custom dimensions without rigid SKU grids.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {divisions.map((div) => {
            const divProduct = products.find((p) => p.divisionSlug === div.slug);
            return (
              <div
                key={div.id}
                className="plate-card flex flex-col justify-between rounded-xl border border-border bg-surface p-5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-canvas px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                      {div.accentBadge}
                    </span>
                    {divProduct && (
                      <span className="font-mono text-[11px] text-muted">
                        {divProduct.dpi} DPI · {divProduct.bleedMm}mm bleed
                      </span>
                    )}
                  </div>

                  <h3 className="mt-3 font-display text-xl font-bold tracking-tight text-ink">
                    {div.name}
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-accent">{div.tagline}</p>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    {div.description}
                  </p>
                </div>

                <div className="mt-5 border-t border-border pt-3.5">
                  {divProduct ? (
                    <>
                      <div className="mb-3 grid grid-cols-2 gap-2 font-mono text-[11px] text-muted">
                        <div>
                          <span className="block text-[10px] uppercase">Dynamic Span</span>
                          <span className="font-semibold text-ink">
                            {divProduct.minWidthMm}–{divProduct.maxWidthMm} mm
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase">Turnaround</span>
                          <span className="font-semibold text-ink">
                            {divProduct.specs.turnaroundDays}
                          </span>
                        </div>
                      </div>
                      <Link
                        href={`/studio?product=${divProduct.slug}`}
                        className="flex w-full items-center justify-between rounded-lg bg-ink px-3.5 py-2.5 text-xs font-semibold text-surface transition hover:bg-accent"
                      >
                        <span>Configure &amp; Design</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </>
                  ) : (
                    <Link
                      href="/studio"
                      className="flex w-full items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-xs font-semibold text-ink"
                    >
                      <span>Configure</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. LIVE INSTANT-PRICE CALCULATOR */}
      <section id="calculator" className="border-y border-border bg-surface py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-2 pb-6 sm:flex-row sm:items-end">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
                § 02 · LIVE INSTANT PRICING
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Transparent per-order pricing. No quote waiting.
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-industrial-sageSoft px-2.5 py-1 font-mono text-[11px] font-semibold text-industrial-sage">
              <Tag className="h-3.5 w-3.5" />
              VAT-Inclusive Totals · Automatic Volume Discounts
            </span>
          </div>

          {activeProduct && pricing && (
            <div className="grid gap-6 rounded-xl border border-ink bg-canvas p-5 shadow-plate lg:grid-cols-12 lg:p-7">
              {/* Configuration Controls */}
              <div className="space-y-5 lg:col-span-7">
                <div>
                  <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                    1. Product Division
                  </label>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {products.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleProductSwitch(p.id)}
                        className={`rounded-lg border px-3 py-2.5 text-left transition ${
                          p.id === activeProduct.id
                            ? "border-ink bg-ink text-surface"
                            : "border-border bg-surface text-ink hover:border-ink"
                        }`}
                      >
                        <div className="font-mono text-[10px] uppercase opacity-75">
                          {p.divisionName}
                        </div>
                        <div className="text-xs font-semibold">{p.name}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Width ({activeProduct.minWidthMm}–{activeProduct.maxWidthMm} mm)
                    </label>
                    <input
                      type="number"
                      min={activeProduct.minWidthMm}
                      max={activeProduct.maxWidthMm}
                      value={widthMm}
                      onChange={(e) => setWidthMm(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm font-semibold outline-none focus:border-ink"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Height ({activeProduct.minHeightMm}–{activeProduct.maxHeightMm} mm)
                    </label>
                    <input
                      type="number"
                      min={activeProduct.minHeightMm}
                      max={activeProduct.maxHeightMm}
                      value={heightMm}
                      onChange={(e) => setHeightMm(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm font-semibold outline-none focus:border-ink"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Orientation
                    </label>
                    <div className="mt-1.5 flex gap-1">
                      {activeProduct.orientations.map((ori) => (
                        <button
                          key={ori}
                          type="button"
                          onClick={() => handleOrientationChange(ori)}
                          className={`flex-1 rounded-lg border py-2 font-mono text-[11px] font-semibold capitalize transition ${
                            orientation === ori
                              ? "border-ink bg-ink text-surface"
                              : "border-border bg-surface text-muted hover:text-ink"
                          }`}
                        >
                          {ori.slice(0, 4)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Preset quick-fill */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] uppercase text-muted">Presets:</span>
                  {activeProduct.presetSizes.map((ps) => (
                    <button
                      key={ps.label}
                      type="button"
                      onClick={() => {
                        setWidthMm(ps.widthMm);
                        setHeightMm(ps.heightMm);
                      }}
                      className="rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-ink transition hover:border-accent hover:text-accent"
                    >
                      {ps.label}
                    </button>
                  ))}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Material Stock
                    </label>
                    <select
                      value={materialId}
                      onChange={(e) => setMaterialId(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium outline-none focus:border-ink"
                    >
                      {activeProduct.materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.multiplier.toFixed(2)}x)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Run Quantity (Min {activeProduct.specs.minOrderQty})
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        type="number"
                        min={activeProduct.specs.minOrderQty}
                        max={100000}
                        value={quantity}
                        onChange={(e) =>
                          setQuantity(
                            Math.max(activeProduct.specs.minOrderQty, Number(e.target.value) || 1)
                          )
                        }
                        className="w-28 rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm font-semibold outline-none focus:border-ink"
                      />
                      <div className="flex flex-wrap gap-1">
                        {[50, 100, 250, 500].map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() =>
                              setQuantity(Math.max(activeProduct.specs.minOrderQty, q))
                            }
                            className={`rounded border px-2 py-1.5 font-mono text-[11px] font-semibold ${
                              quantity === q
                                ? "border-accent bg-accentSoft text-accent"
                                : "border-border bg-surface text-muted hover:text-ink"
                            }`}
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Instant Quote Plate */}
              <div className="flex flex-col justify-between rounded-xl border border-ink bg-surface p-5 lg:col-span-5">
                <div>
                  <div className="flex items-center justify-between border-b border-border pb-3">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-muted">
                      LIVE COST BREAKDOWN
                    </span>
                    <span className="rounded bg-accentSoft px-2 py-0.5 font-mono text-[11px] font-bold text-accent">
                      {pricing.discountLabel}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between">
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-muted">
                        Total (VAT Included)
                      </span>
                      <span className="font-display text-4xl font-bold tracking-tight text-ink">
                        {formatMoney(pricing.totalIncVat)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block font-mono text-[10px] uppercase text-muted">
                        Per Unit (inc VAT)
                      </span>
                      <span className="font-mono text-lg font-bold text-accent">
                        {formatMoney(pricing.unitIncVat)}
                      </span>
                    </div>
                  </div>

                  <dl className="mt-4 space-y-2 border-t border-border pt-3 font-mono text-xs">
                    <div className="flex justify-between">
                      <dt className="text-muted">Print Area / Piece</dt>
                      <dd className="font-semibold">{pricing.areaCm2} cm²</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted">Setup &amp; Pre-Press</dt>
                      <dd>{formatMoney(pricing.setupFeeExVat)} ex-VAT</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted">Volume Savings ({pricing.discountPercent}%)</dt>
                      <dd className="font-semibold text-industrial-sage">
                        -{formatMoney(pricing.discountSavingsExVat)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted">Subtotal (ex-VAT)</dt>
                      <dd>{formatMoney(pricing.subtotalExVat)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted">VAT ({Math.round(pricing.vatRate * 100)}%)</dt>
                      <dd>{formatMoney(pricing.vatAmount)}</dd>
                    </div>
                  </dl>

                  {pricing.nextTierHint && (
                    <button
                      type="button"
                      onClick={() => setQuantity(pricing.nextTierHint!.minQty)}
                      className="mt-4 flex w-full items-center justify-between rounded-lg border border-industrial-sage/30 bg-industrial-sageSoft px-3 py-2 text-left text-xs text-industrial-sage transition hover:border-industrial-sage"
                    >
                      <span>
                        Add <strong>{pricing.nextTierHint.unitsNeeded}</strong> more for{" "}
                        <strong>{pricing.nextTierHint.discountPercent}% off</strong>
                      </span>
                      <span className="font-mono text-[11px] font-bold underline">
                        Jump to {pricing.nextTierHint.minQty}
                      </span>
                    </button>
                  )}
                </div>

                <Link
                  href={studioCarryUrl}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-surface transition hover:bg-accent-hover"
                >
                  Design &amp; Order This Spec
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. WORK GALLERY BY PRODUCT FAMILY */}
      <section id="gallery" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
              § 03 · LIVE WORK GALLERY
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Production output by product family.
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setGalleryFilter("ALL")}
              className={`rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
                galleryFilter === "ALL"
                  ? "bg-ink text-surface"
                  : "border border-border bg-surface text-muted hover:text-ink"
              }`}
            >
              All Divisions
            </button>
            {divisions.map((d) => (
              <button
                key={d.slug}
                type="button"
                onClick={() => setGalleryFilter(d.slug)}
                className={`rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
                  galleryFilter === d.slug
                    ? "bg-ink text-surface"
                    : "border border-border bg-surface text-muted hover:text-ink"
                }`}
              >
                {d.name}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredGallery.map((item) => {
            const matchingProduct = products.find(
              (p) => p.divisionSlug === item.divisionSlug
            );
            return (
              <article
                key={item.id}
                className="plate-card overflow-hidden rounded-xl border border-border bg-surface"
              >
                <div
                  className="flex h-52 items-center justify-center border-b border-border bg-drafting-grid p-5"
                  dangerouslySetInnerHTML={{ __html: item.svgArtwork }}
                />
                <div className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
                      {item.clientLabel}
                    </span>
                    <span className="font-mono text-[10px] text-muted">
                      {item.dpiBleedLabel}
                    </span>
                  </div>
                  <h3 className="mt-1 font-display text-lg font-bold text-ink">
                    {item.title}
                  </h3>
                  <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 font-mono text-[11px]">
                    <div>
                      <dt className="text-[10px] uppercase text-muted">Dimensions</dt>
                      <dd className="font-semibold text-ink">{item.dimensionsLabel}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase text-muted">Substrate</dt>
                      <dd className="truncate font-semibold text-ink">
                        {item.materialLabel}
                      </dd>
                    </div>
                  </dl>
                  {matchingProduct && (
                    <Link
                      href={`/studio?product=${matchingProduct.slug}`}
                      className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-accent"
                    >
                      Start similar run
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 5. ARCHITECTURE & WORKFLOW GUARANTEES */}
      <section className="border-t border-border bg-ink py-12 text-surface">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid gap-6 md:grid-cols-4">
            <div>
              <Lock className="h-5 w-5 text-accent" />
              <h3 className="mt-3 font-display text-base font-bold">
                Locked Print Zones
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-surface/70">
                In-browser editing clamps every text box and logo strictly within safe
                trim margins so unprintable files never reach press.
              </p>
            </div>
            <div>
              <Sparkles className="h-5 w-5 text-accent" />
              <h3 className="mt-3 font-display text-base font-bold">
                Shrink-to-Fit Rules
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-surface/70">
                Per-placeholder min/max font size, horizontal tracking, and auto-fit
                handle long athlete names during CSV merge.
              </p>
            </div>
            <div>
              <FileCheck2 className="h-5 w-5 text-accent" />
              <h3 className="mt-3 font-display text-base font-bold">
                Versioned Approval Gate
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-surface/70">
                Proofs track as v1, v2, and onward with immutable timestamps. Print files
                unlock only after customer sign-off.
              </p>
            </div>
            <div>
              <Cpu className="h-5 w-5 text-accent" />
              <h3 className="mt-3 font-display text-base font-bold">
                Server-Side Print Engine
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-surface/70">
                High-resolution PDFs with bleed &amp; crop marks, 300–600 DPI PNGs, and
                per-row CSV bundles generate on the server.
              </p>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-surface/15 pt-6 text-xs text-surface/70 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-accent" />
              <span className="font-mono">
                PRESSWORK PLATFORM · XERO-READY ACCREC · TRANSPARENT PER-ORDER CHECKOUT
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-industrial-sage" />
                Customer: maya.lin@trailcraft.co.uk / CustomerPass2026!
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
                Admin: admin@presswork.io / AdminPress2026!
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
