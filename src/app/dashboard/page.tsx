"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck,
  MessageSquareWarning,
  Package,
  RefreshCw,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { formatMoney } from "@/lib/pricing";
import { PIPELINE_STAGES } from "@/types";

interface ProofRecord {
  id: string;
  versionNumber: number;
  status: string;
  previewSvg: string;
  customerFeedback: string;
  adminNote: string;
  createdAt: string;
}

interface ApprovalLogRecord {
  id: string;
  versionNumber: number;
  action: string;
  actorName: string;
  actorEmail: string;
  comment: string;
  createdAt: string;
}

interface CustomerOrder {
  id: string;
  orderNumber: string;
  productId: string;
  divisionSlug: string;
  productName: string;
  pipelineStage: string;
  config: {
    widthMm: number;
    heightMm: number;
    orientation: string;
    materialId: string;
    quantity: number;
  };
  pricing: {
    materialName: string;
    totalIncVat: number;
    subtotalExVat: number;
    vatAmount: number;
    discountPercent: number;
  };
  paymentStatus: string;
  xeroInvoiceId: string;
  createdAt: string;
  latestProof: ProofRecord | null;
  proofs: ProofRecord[];
  approvalLogs: ApprovalLogRecord[];
}

interface SavedDesignRecord {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  divisionSlug: string;
  name: string;
  config: {
    widthMm: number;
    heightMm: number;
    quantity: number;
  };
  readinessScore: number;
  thumbnailSvg: string;
  updatedAt: string;
}

export default function CustomerDashboardPage() {
  const { user, loading, openAuthModal, refreshUser } = useAuth();
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [designs, setDesigns] = useState<SavedDesignRecord[]>([]);
  const [fetching, setFetching] = useState(true);
  const [bannerMsg, setBannerMsg] = useState("");
  const [activeProofOrder, setActiveProofOrder] = useState<CustomerOrder | null>(null);
  const [proofComment, setProofComment] = useState("");
  const [submittingProof, setSubmittingProof] = useState(false);

  // Profile form state
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [vatNumber, setVatNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    setFetching(true);
    try {
      const [ordRes, dsnRes] = await Promise.all([
        fetch("/api/orders", { cache: "no-store" }),
        fetch("/api/designs", { cache: "no-store" }),
      ]);
      if (ordRes.ok) {
        const oData = await ordRes.json();
        setOrders(oData.orders || []);
      }
      if (dsnRes.ok) {
        const dData = await dsnRes.json();
        setDesigns(dData.designs || []);
      }
    } finally {
      setFetching(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setCompanyName(user.companyName);
      setVatNumber(user.vatNumber);
      setPhone(user.phone);
      loadData();
    } else if (!loading) {
      setFetching(false);
    }
  }, [user, loading, loadData]);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, companyName, vatNumber, phone }),
    });
    if (res.ok) {
      await refreshUser();
      setBannerMsg("Profile & billing details updated.");
    }
    setSavingProfile(false);
  };

  const handleProofDecision = async (action: "APPROVED" | "CHANGES_REQUESTED") => {
    if (!activeProofOrder?.latestProof) return;
    setSubmittingProof(true);
    const res = await fetch(`/api/proofs/${activeProofOrder.latestProof.id}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        comment:
          proofComment ||
          (action === "APPROVED"
            ? "Approved via Customer Portal."
            : "Please revise typography alignment."),
      }),
    });
    const data = await res.json();
    setSubmittingProof(false);

    if (res.ok) {
      setBannerMsg(
        action === "APPROVED"
          ? `Proof v${activeProofOrder.latestProof.versionNumber} approved! ${data.generatedPrintFiles} production print files unlocked on the server.`
          : `Revision request logged for ${activeProofOrder.orderNumber}.`
      );
      setActiveProofOrder(null);
      setProofComment("");
      loadData();
    }
  };

  const handleReorder = async (orderId: string) => {
    const res = await fetch(`/api/orders/${orderId}/reorder`, { method: "POST" });
    const data = await res.json();
    if (res.ok) {
      setBannerMsg(
        `One-click reorder placed: ${data.order.orderNumber} (Proof v1 ready).`
      );
      loadData();
    }
  };

  const handleDeleteDesign = async (designId: string) => {
    const res = await fetch(`/api/designs/${designId}`, { method: "DELETE" });
    if (res.ok) {
      setDesigns((prev) => prev.filter((d) => d.id !== designId));
    }
  };

  if (!loading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-xl border border-ink bg-surface p-8 shadow-plate">
          <UserCheck className="mx-auto h-10 w-10 text-accent" />
          <h1 className="mt-3 font-display text-2xl font-bold">
            Customer Portal Access
          </h1>
          <p className="mt-2 text-sm text-muted">
            Sign in with your customer account (or use the instant Customer Demo) to
            inspect order history, approve proofs, download invoices, and reorder in one
            click.
          </p>
          <button
            onClick={() => openAuthModal("login")}
            className="mt-5 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-surface hover:bg-accent-hover"
          >
            Sign In / Demo Customer
          </button>
        </div>
      </div>
    );
  }

  const pendingProofOrders = orders.filter(
    (o) =>
      o.latestProof &&
      (o.latestProof.status === "PENDING_REVIEW" ||
        o.latestProof.status === "CHANGES_REQUESTED")
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
            CUSTOMER DASHBOARD · ISOLATED ACCOUNT VIEW
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">
            Welcome back, {user?.fullName}
          </h1>
        </div>
        <Link
          href="/studio"
          className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-xs font-semibold text-surface hover:bg-accent"
        >
          New Print Job in Studio
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      {bannerMsg && (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-industrial-sage bg-industrial-sageSoft px-4 py-3 text-xs font-semibold text-industrial-sage">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {bannerMsg}
          </span>
          <button onClick={() => setBannerMsg("")} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Top Row: Account Status + Active Proofs Queue */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Account & Profile Status */}
        <section className="rounded-xl border border-border bg-surface p-5 lg:col-span-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
              Account &amp; Profile Status
            </h2>
            <span className="rounded bg-industrial-sageSoft px-2 py-0.5 font-mono text-[10px] font-bold text-industrial-sage">
              {user?.status || "ACTIVE"}
            </span>
          </div>

          <form onSubmit={handleProfileSave} className="mt-4 space-y-3 text-xs">
            <div>
              <label className="block font-mono text-[10px] uppercase text-muted">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-1.5 font-medium outline-none focus:border-ink"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] uppercase text-muted">
                Company / Event Org
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-1.5 font-medium outline-none focus:border-ink"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-mono text-[10px] uppercase text-muted">
                  VAT Number
                </label>
                <input
                  type="text"
                  value={vatNumber}
                  onChange={(e) => setVatNumber(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-1.5 font-mono outline-none focus:border-ink"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase text-muted">
                  Phone
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-1.5 font-mono outline-none focus:border-ink"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="w-full rounded-lg border border-ink bg-surface py-2 font-semibold text-ink transition hover:bg-ink hover:text-surface"
            >
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>
          </form>
        </section>

        {/* Active Proofs & Version State */}
        <section className="rounded-xl border border-border bg-surface p-5 lg:col-span-8">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-ink">
              <FileCheck className="h-4 w-4 text-accent" />
              Active Proofs &amp; Version Approvals ({pendingProofOrders.length})
            </h2>
            <span className="font-mono text-[10px] text-muted">
              Approval unlocks server print files
            </span>
          </div>

          {fetching ? (
            <p className="py-8 text-center text-xs text-muted">Loading proofs...</p>
          ) : pendingProofOrders.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted">
              No proofs awaiting action. All approved jobs are in production or completed.
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {pendingProofOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-xl border border-ink/20 bg-canvas p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-ink">
                      {ord.orderNumber}
                    </span>
                    <span className="rounded bg-industrial-amberSoft px-2 py-0.5 font-mono text-[10px] font-bold text-industrial-amber">
                      PROOF v{ord.latestProof?.versionNumber} ·{" "}
                      {ord.latestProof?.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-ink">
                    {ord.productName} ({ord.config.widthMm}×{ord.config.heightMm}mm)
                  </p>
                  {ord.latestProof?.previewSvg && (
                    <div
                      className="mt-3 flex h-36 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface p-2 [&>svg]:max-h-full [&>svg]:w-auto"
                      dangerouslySetInnerHTML={{ __html: ord.latestProof.previewSvg }}
                    />
                  )}
                  <p className="mt-2 text-[11px] text-muted">
                    {ord.latestProof?.adminNote}
                  </p>
                  <button
                    onClick={() => {
                      setActiveProofOrder(ord);
                      setProofComment("");
                    }}
                    className="mt-3 w-full rounded-lg bg-accent py-2 text-xs font-semibold text-surface hover:bg-accent-hover"
                  >
                    Review &amp; Approve Proof v{ord.latestProof?.versionNumber}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ORDER HISTORY & ONE-CLICK REORDER */}
      <section className="mt-6 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-ink">
            <Package className="h-4 w-4 text-accent" />
            Order History &amp; Receipts ({orders.length})
          </h2>
          <span className="font-mono text-[10px] text-muted">
            Production files remain strictly internal
          </span>
        </div>

        <div className="mt-4 space-y-4">
          {orders.map((ord) => {
            const stageIdx = PIPELINE_STAGES.indexOf(
              ord.pipelineStage as (typeof PIPELINE_STAGES)[number]
            );
            return (
              <div
                key={ord.id}
                className="rounded-xl border border-border bg-canvas p-4"
              >
                <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">
                        {ord.orderNumber}
                      </span>
                      <span className="rounded bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-muted">
                        {ord.xeroInvoiceId}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                          ord.latestProof?.status === "APPROVED"
                            ? "bg-industrial-sageSoft text-industrial-sage"
                            : "bg-industrial-amberSoft text-industrial-amber"
                        }`}
                      >
                        Proof v{ord.latestProof?.versionNumber ?? 1} ·{" "}
                        {ord.latestProof?.status ?? "PENDING"}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-base font-bold text-ink">
                      {ord.productName}
                    </h3>
                    <p className="font-mono text-[11px] text-muted">
                      {ord.config.widthMm}×{ord.config.heightMm}mm ·{" "}
                      {ord.pricing.materialName} · Qty {ord.config.quantity} ·{" "}
                      <strong className="text-ink">
                        {formatMoney(ord.pricing.totalIncVat)} inc. VAT
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {ord.latestProof && (
                      <button
                        onClick={() => {
                          setActiveProofOrder(ord);
                          setProofComment("");
                        }}
                        className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                      >
                        Proof History ({ord.proofs.length})
                      </button>
                    )}
                    <a
                      href={`/api/orders/${ord.id}/invoice`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Invoice PDF
                    </a>
                    <button
                      onClick={() => handleReorder(ord.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-surface hover:bg-accent"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      One-Click Reorder
                    </button>
                  </div>
                </div>

                {/* 6-Stage Pipeline Tracker */}
                <div className="mt-4 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {PIPELINE_STAGES.map((stage, i) => {
                    const reached = i <= stageIdx;
                    return (
                      <div
                        key={stage}
                        className={`rounded-md px-2 py-1 text-center font-mono text-[10px] font-semibold ${
                          reached
                            ? "bg-ink text-surface"
                            : "border border-border bg-surface text-muted"
                        }`}
                      >
                        {stage}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SAVED DESIGNS */}
      <section className="mt-6 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
            Saved Designs &amp; Configurations ({designs.length})
          </h2>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {designs.map((d) => (
            <div
              key={d.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-canvas p-4"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold text-industrial-sage">
                    SCORE {d.readinessScore}/100
                  </span>
                  <button
                    onClick={() => handleDeleteDesign(d.id)}
                    className="text-muted hover:text-red-600"
                    title="Delete saved design"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div
                  className="mt-2 flex h-32 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface p-2 [&>svg]:max-h-full [&>svg]:w-auto"
                  dangerouslySetInnerHTML={{ __html: d.thumbnailSvg }}
                />
                <h3 className="mt-3 font-display text-sm font-bold text-ink">
                  {d.name}
                </h3>
                <p className="font-mono text-[11px] text-muted">
                  {d.config.widthMm}×{d.config.heightMm}mm · Qty {d.config.quantity}
                </p>
              </div>
              <Link
                href={`/studio?designId=${d.id}`}
                className="mt-3 block rounded-lg bg-ink py-2 text-center text-xs font-semibold text-surface hover:bg-accent"
              >
                Open &amp; Reorder in Studio
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* PROOF INSPECTION & APPROVAL MODAL */}
      {activeProofOrder && activeProofOrder.latestProof && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/65 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-ink bg-surface p-6 shadow-lifted">
            <div className="flex items-start justify-between border-b border-border pb-3">
              <div>
                <span className="font-mono text-[10px] uppercase text-accent">
                  VERSIONED PROOF CONTROL · {activeProofOrder.orderNumber}
                </span>
                <h2 className="font-display text-xl font-bold">
                  Proof v{activeProofOrder.latestProof.versionNumber} —{" "}
                  {activeProofOrder.productName}
                </h2>
              </div>
              <button
                onClick={() => setActiveProofOrder(null)}
                className="rounded-lg border border-border px-3 py-1 text-xs"
              >
                Close
              </button>
            </div>

            <div
              className="mt-4 flex max-h-72 items-center justify-center overflow-hidden rounded-xl border border-border bg-drafting-grid p-4 [&>svg]:max-h-60 [&>svg]:w-auto"
              dangerouslySetInnerHTML={{
                __html: activeProofOrder.latestProof.previewSvg,
              }}
            />

            {/* Approval Audit Log */}
            <div className="mt-4 rounded-lg border border-border bg-canvas p-3">
              <p className="font-mono text-[10px] font-bold uppercase text-muted">
                Version &amp; Approval Log
              </p>
              <div className="mt-2 space-y-1.5 text-xs">
                {activeProofOrder.proofs.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between font-mono text-[11px]"
                  >
                    <span>
                      <strong>v{p.versionNumber}</strong> — {p.status}
                    </span>
                    <span className="text-muted">
                      {new Date(p.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
                {activeProofOrder.approvalLogs.map((l) => (
                  <div
                    key={l.id}
                    className="border-t border-border/60 pt-1 text-[11px] text-muted"
                  >
                    <Clock className="mr-1 inline h-3 w-3" />
                    <strong>{l.actorName}</strong> ({l.actorEmail}) marked v
                    {l.versionNumber} as <strong>{l.action}</strong> — &ldquo;
                    {l.comment}&rdquo;
                  </div>
                ))}
              </div>
            </div>

            {activeProofOrder.latestProof.status !== "APPROVED" && (
              <div className="mt-4 space-y-3">
                <textarea
                  rows={2}
                  value={proofComment}
                  onChange={(e) => setProofComment(e.target.value)}
                  placeholder="Optional approval note or requested changes..."
                  className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs outline-none focus:border-ink"
                />
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={submittingProof}
                    onClick={() => handleProofDecision("CHANGES_REQUESTED")}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-industrial-amber bg-industrial-amberSoft py-2.5 text-xs font-semibold text-industrial-amber"
                  >
                    <MessageSquareWarning className="h-4 w-4" />
                    Request Changes
                  </button>
                  <button
                    type="button"
                    disabled={submittingProof}
                    onClick={() => handleProofDecision("APPROVED")}
                    className="flex-[1.5] flex items-center justify-center gap-1.5 rounded-lg bg-industrial-sage py-2.5 text-xs font-semibold text-surface hover:opacity-95"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Proof v{activeProofOrder.latestProof.versionNumber} &amp;
                    Unlock Production
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
