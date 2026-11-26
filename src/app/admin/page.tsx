"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Archive,
  BarChart3,
  CheckCircle2,
  Download,
  FileArchive,
  FileText,
  Lock,
  Mail,
  Plus,
  Search,
  ShieldAlert,
  Unlock,
  Users,
  Wrench,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { formatMoney } from "@/lib/pricing";
import { Division, PIPELINE_STAGES, Product } from "@/types";

interface AdminPrintFile {
  id: string;
  fileType: string;
  rowIndex: number | null;
  rowLabel: string;
  fileName: string;
  fileSizeBytes: number;
  dpi: number;
  bleedMm: number;
}

interface AdminOrder {
  id: string;
  orderNumber: string;
  divisionSlug: string;
  productName: string;
  pipelineStage: string;
  customerName: string;
  customerEmail: string;
  customerCompany: string;
  config: {
    widthMm: number;
    heightMm: number;
    orientation: string;
    quantity: number;
  };
  pricing: {
    totalIncVat: number;
    subtotalExVat: number;
    materialName: string;
  };
  xeroInvoiceId: string;
  xeroPayload: Record<string, unknown>;
  notes: string;
  archived: boolean;
  createdAt: string;
  isProductionUnlocked: boolean;
  latestProof: {
    id: string;
    versionNumber: number;
    status: string;
    previewSvg: string;
    adminNote: string;
  } | null;
  printFiles: AdminPrintFile[];
}

interface ReportsData {
  summary: {
    totalOrders: number;
    totalRevenueIncVat: number;
    totalRevenueExVat: number;
    averageOrderValueIncVat: number;
    totalUnits: number;
    approvedJobs: number;
    awaitingApproval: number;
  };
  byStage: Record<string, number>;
  byDivision: Array<{
    divisionSlug: string;
    orders: number;
    units: number;
    revenueIncVat: number;
  }>;
  emails: Array<{
    id: string;
    recipient_email: string;
    subject: string;
    event_type: string;
    delivery_status: string;
    created_at: string;
  }>;
}

export default function AdminDashboardPage() {
  const { user, loading, openAuthModal } = useAuth();
  const [tab, setTab] = useState<"pipeline" | "reports" | "catalogue" | "users">(
    "pipeline"
  );

  // Pipeline filters
  const [statusFilter, setStatusFilter] = useState("");
  const [divisionFilter, setDivisionFilter] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showArchived, setShowArchived] = useState<"0" | "1" | "ALL">("0");

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [reports, setReports] = useState<ReportsData | null>(null);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [users, setUsers] = useState<
    Array<{
      id: string;
      email: string;
      fullName: string;
      companyName: string;
      role: string;
      status: string;
      orderCount: number;
    }>
  >([]);

  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [proofNote, setProofNote] = useState("");
  const [toast, setToast] = useState("");

  // New Division form
  const [newDivName, setNewDivName] = useState("");
  const [newDivSlug, setNewDivSlug] = useState("");
  const [newDivTagline, setNewDivTagline] = useState("");

  const fetchOrders = useCallback(async () => {
    const params = new URLSearchParams({ scope: "admin" });
    if (statusFilter) params.set("status", statusFilter);
    if (divisionFilter) params.set("division", divisionFilter);
    if (searchQ) params.set("q", searchQ);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    if (showArchived !== "ALL") params.set("archived", showArchived);

    const res = await fetch(`/api/orders?${params.toString()}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders || []);
    }
  }, [statusFilter, divisionFilter, searchQ, dateFrom, dateTo, showArchived]);

  const fetchAdminExtras = useCallback(async () => {
    const [repRes, catRes, usrRes] = await Promise.all([
      fetch("/api/admin/reports", { cache: "no-store" }),
      fetch("/api/admin/products", { cache: "no-store" }),
      fetch("/api/admin/users", { cache: "no-store" }),
    ]);
    if (repRes.ok) setReports(await repRes.json());
    if (catRes.ok) {
      const c = await catRes.json();
      setDivisions(c.divisions || []);
      setProducts(c.products || []);
    }
    if (usrRes.ok) {
      const u = await usrRes.json();
      setUsers(u.users || []);
    }
  }, []);

  useEffect(() => {
    if (user?.role === "admin") {
      fetchOrders();
      fetchAdminExtras();
    }
  }, [user, fetchOrders, fetchAdminExtras]);

  const handleStageChange = async (orderId: string, nextStage: string) => {
    const res = await fetch(`/api/admin/orders/${orderId}/stage`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pipelineStage: nextStage }),
    });
    const data = await res.json();
    if (!res.ok) {
      setToast(data.error || "Cannot update stage.");
      return;
    }
    setToast(`Stage updated to ${nextStage} (email notification dispatched).`);
    fetchOrders();
    fetchAdminExtras();
  };

  const handleToggleArchive = async (order: AdminOrder) => {
    await fetch(`/api/admin/orders/${order.id}/stage`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: !order.archived }),
    });
    setToast(order.archived ? "Restored from archive." : "Moved to completed archive.");
    fetchOrders();
  };

  const handleGenerateFiles = async (orderId: string) => {
    const res = await fetch(`/api/admin/orders/${orderId}/files`, {
      method: "POST",
    });
    const data = await res.json();
    if (!res.ok) {
      setToast(data.error || "File generation blocked.");
      return;
    }
    setToast(`Generated ${data.generatedCount} high-res PDF/PNG/ZIP files.`);
    await fetchOrders();
    // Refresh selected order modal
    const refreshed = await fetch(`/api/orders?scope=admin`, { cache: "no-store" });
    if (refreshed.ok) {
      const all = (await refreshed.json()).orders as AdminOrder[];
      const match = all.find((o) => o.id === orderId);
      if (match) setSelectedOrder(match);
    }
  };

  const handleIssueProof = async (orderId: string) => {
    if (!proofNote.trim()) return;
    const res = await fetch(`/api/admin/orders/${orderId}/proof`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ adminNote: proofNote }),
    });
    const data = await res.json();
    if (res.ok) {
      setToast(`Issued Proof v${data.versionNumber} and notified customer.`);
      setProofNote("");
      fetchOrders();
    }
  };

  const handleCreateDivision = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "division",
        name: newDivName,
        slug: newDivSlug,
        tagline: newDivTagline,
        description: newDivTagline,
      }),
    });
    if (res.ok) {
      setNewDivName("");
      setNewDivSlug("");
      setNewDivTagline("");
      setToast("New product division added cleanly without code rework.");
      fetchAdminExtras();
    }
  };

  if (!loading && (!user || user.role !== "admin")) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-xl border border-ink bg-surface p-8 shadow-plate">
          <ShieldAlert className="mx-auto h-10 w-10 text-accent" />
          <h1 className="mt-3 font-display text-2xl font-bold">
            Administrator Production Console
          </h1>
          <p className="mt-2 text-sm text-muted">
            Restricted to PRESSWORK production administrators. Sign in with admin
            credentials (<code className="font-mono">admin@presswork.io</code>) to
            manage pipeline stages, print files, and reports.
          </p>
          <button
            onClick={() => openAuthModal("login")}
            className="mt-5 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-surface hover:bg-accent-hover"
          >
            Admin Sign In
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Header & Tabs */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 lg:flex-row lg:items-end">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
            INTERNAL PRODUCTION CONSOLE · QUOTE TO DONE
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">
            Production Pipeline &amp; Floor Control
          </h1>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "pipeline", label: "Job Pipeline", icon: Wrench },
            { id: "reports", label: "Reports & Xero", icon: BarChart3 },
            { id: "catalogue", label: "Divisions & SKUs", icon: Plus },
            { id: "users", label: "Users & Emails", icon: Users },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  tab === t.id
                    ? "bg-ink text-surface"
                    : "border border-border bg-surface text-muted hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {toast && (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-industrial-sage bg-industrial-sageSoft px-4 py-2.5 text-xs font-semibold text-industrial-sage">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {toast}
          </span>
          <button onClick={() => setToast("")} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: PIPELINE & SEARCHABLE JOB DATABASE */}
      {tab === "pipeline" && (
        <div className="mt-6 space-y-5">
          {/* Pipeline Stage Summary Pills */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            {PIPELINE_STAGES.map((stage) => {
              const cnt = reports?.byStage?.[stage] ?? 0;
              const active = statusFilter === stage;
              return (
                <button
                  key={stage}
                  onClick={() => setStatusFilter(active ? "" : stage)}
                  className={`rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-ink bg-ink text-surface"
                      : "border-border bg-surface text-ink hover:border-ink"
                  }`}
                >
                  <span className="block font-mono text-[10px] uppercase opacity-75">
                    {stage}
                  </span>
                  <span className="mt-1 block font-display text-2xl font-bold">
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search & Multi-Filter Bar */}
          <div className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="relative lg:col-span-2">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search order #, customer, company..."
                className="w-full rounded-lg border border-border bg-canvas py-2 pl-9 pr-3 text-xs outline-none focus:border-ink"
              />
            </div>

            <select
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs font-medium"
            >
              <option value="">All 6 Divisions</option>
              {divisions.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Date from"
              className="rounded-lg border border-border bg-canvas px-2.5 py-2 font-mono text-xs"
            />

            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Date to"
              className="rounded-lg border border-border bg-canvas px-2.5 py-2 font-mono text-xs"
            />

            <select
              value={showArchived}
              onChange={(e) => setShowArchived(e.target.value as "0" | "1" | "ALL")}
              className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs font-semibold"
            >
              <option value="0">Active Queue</option>
              <option value="1">Archived Completed</option>
              <option value="ALL">All Jobs</option>
            </select>
          </div>

          {/* Jobs List */}
          <div className="space-y-3">
            {orders.map((ord) => (
              <div
                key={ord.id}
                className="rounded-xl border border-border bg-surface p-4 transition hover:border-ink"
              >
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">
                        {ord.orderNumber}
                      </span>
                      <span className="rounded bg-canvas px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-muted">
                        {ord.divisionSlug}
                      </span>

                      {/* Ready-for-Production Approval Gate Indicator */}
                      {ord.isProductionUnlocked ? (
                        <span className="inline-flex items-center gap-1 rounded bg-industrial-sageSoft px-2 py-0.5 font-mono text-[10px] font-bold text-industrial-sage">
                          <Unlock className="h-3 w-3" />
                          READY FOR PRODUCTION (v{ord.latestProof?.versionNumber} APPROVED)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-industrial-amberSoft px-2 py-0.5 font-mono text-[10px] font-bold text-industrial-amber">
                          <Lock className="h-3 w-3" />
                          BLOCKED · PROOF {ord.latestProof?.status || "PENDING"}
                        </span>
                      )}
                    </div>

                    <h3 className="font-display text-base font-bold text-ink">
                      {ord.productName}{" "}
                      <span className="font-mono text-xs font-normal text-muted">
                        ({ord.config.widthMm}×{ord.config.heightMm}mm · Qty{" "}
                        {ord.config.quantity})
                      </span>
                    </h3>
                    <p className="text-xs text-muted">
                      Customer: <strong>{ord.customerName}</strong> (
                      {ord.customerCompany || ord.customerEmail}) ·{" "}
                      <strong className="font-mono text-ink">
                        {formatMoney(ord.pricing.totalIncVat)}
                      </strong>{" "}
                      inc VAT
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={ord.pipelineStage}
                      onChange={(e) => handleStageChange(ord.id, e.target.value)}
                      aria-label={`Stage for ${ord.orderNumber}`}
                      className="rounded-lg border border-ink bg-canvas px-3 py-1.5 font-mono text-xs font-bold text-ink"
                    >
                      {PIPELINE_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <button
                      onClick={() => setSelectedOrder(ord)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-surface hover:bg-accent-hover"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Production Files &amp; Proof
                    </button>

                    <button
                      onClick={() => handleToggleArchive(ord)}
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted hover:border-ink hover:text-ink"
                      title={ord.archived ? "Restore" : "Archive job"}
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: REPORTS, THROUGHPUT & XERO EXPORT */}
      {tab === "reports" && reports && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-surface p-4">
              <span className="font-mono text-[10px] uppercase text-muted">
                Total Revenue (inc VAT)
              </span>
              <div className="mt-1 font-display text-3xl font-bold text-ink">
                {formatMoney(reports.summary.totalRevenueIncVat)}
              </div>
              <span className="font-mono text-[11px] text-muted">
                Ex-VAT: {formatMoney(reports.summary.totalRevenueExVat)}
              </span>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <span className="font-mono text-[10px] uppercase text-muted">
                Total Orders / Units
              </span>
              <div className="mt-1 font-display text-3xl font-bold text-ink">
                {reports.summary.totalOrders}{" "}
                <span className="text-base font-normal text-muted">
                  / {reports.summary.totalUnits} pcs
                </span>
              </div>
              <span className="font-mono text-[11px] text-muted">
                AOV: {formatMoney(reports.summary.averageOrderValueIncVat)}
              </span>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4">
              <span className="font-mono text-[10px] uppercase text-muted">
                Production Unlocked
              </span>
              <div className="mt-1 font-display text-3xl font-bold text-industrial-sage">
                {reports.summary.approvedJobs}
              </div>
              <span className="font-mono text-[11px] text-muted">
                {reports.summary.awaitingApproval} awaiting proof approval
              </span>
            </div>
            <div className="flex flex-col justify-between rounded-xl border border-ink bg-surface p-4">
              <span className="font-mono text-[10px] font-bold uppercase text-accent">
                Xero Accounting Export
              </span>
              <div className="mt-2 flex flex-col gap-2">
                <a
                  href="/api/admin/reports?format=xero-csv"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-surface hover:bg-accent"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Xero CSV
                </a>
                <a
                  href="/api/admin/reports?format=xero-json"
                  target="_blank"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border py-1.5 font-mono text-[11px] text-ink hover:border-ink"
                >
                  Inspect ACCREC JSON
                </a>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-5">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
              Product-Family Throughput
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border font-mono text-[10px] uppercase text-muted">
                  <tr>
                    <th className="py-2">Division</th>
                    <th className="py-2">Orders</th>
                    <th className="py-2">Units</th>
                    <th className="py-2 text-right">Revenue (inc VAT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono">
                  {reports.byDivision.map((row) => (
                    <tr key={row.divisionSlug}>
                      <td className="py-2.5 font-semibold text-ink">
                        {row.divisionSlug}
                      </td>
                      <td className="py-2.5">{row.orders}</td>
                      <td className="py-2.5">{row.units}</td>
                      <td className="py-2.5 text-right font-bold text-accent">
                        {formatMoney(row.revenueIncVat)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PARAMETER-DRIVEN DIVISIONS & PRODUCTS */}
      {tab === "catalogue" && (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-border bg-surface p-5 lg:col-span-4">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
              Add New Product Division
            </h2>
            <p className="mt-1 text-xs text-muted">
              Architecture scales to new print divisions without code rework.
            </p>
            <form onSubmit={handleCreateDivision} className="mt-4 space-y-3 text-xs">
              <input
                type="text"
                required
                value={newDivName}
                onChange={(e) => setNewDivName(e.target.value)}
                placeholder="Division Name (e.g. Custom Packaging)"
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2"
              />
              <input
                type="text"
                required
                value={newDivSlug}
                onChange={(e) => setNewDivSlug(e.target.value)}
                placeholder="slug (e.g. custom-packaging)"
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 font-mono"
              />
              <input
                type="text"
                required
                value={newDivTagline}
                onChange={(e) => setNewDivTagline(e.target.value)}
                placeholder="Short technical tagline"
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-accent py-2 font-semibold text-surface hover:bg-accent-hover"
              >
                Create Division
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-border bg-surface p-5 lg:col-span-8">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
              Parameter-Driven Product Models ({products.length})
            </h2>
            <div className="mt-4 space-y-3">
              {products.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-canvas p-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <span className="font-mono text-[10px] uppercase text-accent">
                      {p.divisionName}
                    </span>
                    <h3 className="font-display text-sm font-bold text-ink">
                      {p.name}
                    </h3>
                    <p className="font-mono text-[11px] text-muted">
                      Span: {p.minWidthMm}–{p.maxWidthMm} × {p.minHeightMm}–
                      {p.maxHeightMm}mm · Bleed {p.bleedMm}mm · {p.dpi} DPI
                    </p>
                  </div>
                  <div className="font-mono text-xs text-right">
                    <div>Setup: {formatMoney(p.baseSetupFee)}</div>
                    <div className="text-muted">
                      Area: £{p.ratePerCm2}/cm² · Unit: {formatMoney(p.unitBaseCost)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: USERS & EMAIL OUTBOX */}
      {tab === "users" && (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-border bg-surface p-5 lg:col-span-6">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
              Registered Accounts ({users.length})
            </h2>
            <div className="mt-4 space-y-2.5">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between rounded-lg border border-border bg-canvas p-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-ink">
                      {u.fullName}{" "}
                      <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] uppercase text-accent">
                        {u.role}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-muted">
                      {u.email} · {u.orderCount} orders
                    </div>
                  </div>
                  <span className="rounded bg-industrial-sageSoft px-2 py-0.5 font-mono text-[10px] font-bold text-industrial-sage">
                    {u.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-5 lg:col-span-6">
            <h2 className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-ink">
              <Mail className="h-4 w-4 text-accent" />
              Transactional Email Outbox ({reports?.emails?.length ?? 0})
            </h2>
            <div className="mt-4 max-h-96 space-y-2.5 overflow-y-auto">
              {(reports?.emails ?? []).map((em) => (
                <div
                  key={em.id}
                  className="rounded-lg border border-border bg-canvas p-3 text-xs"
                >
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="font-bold text-accent">{em.event_type}</span>
                    <span className="text-muted">{em.delivery_status}</span>
                  </div>
                  <div className="mt-1 font-semibold text-ink">{em.subject}</div>
                  <div className="font-mono text-[11px] text-muted">
                    To: {em.recipient_email}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PRODUCTION FILES & PROOF REVISION MODAL */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/65 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-ink bg-surface p-6 shadow-lifted">
            <div className="flex items-start justify-between border-b border-border pb-3">
              <div>
                <span className="font-mono text-[10px] uppercase text-accent">
                  PRODUCTION ENGINE · {selectedOrder.orderNumber}
                </span>
                <h2 className="font-display text-xl font-bold">
                  {selectedOrder.productName}
                </h2>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="rounded-lg border border-border px-3 py-1 text-xs"
              >
                Close
              </button>
            </div>

            {/* Approval Gate Status */}
            <div className="mt-4">
              {selectedOrder.isProductionUnlocked ? (
                <div className="rounded-xl border border-industrial-sage bg-industrial-sageSoft p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-mono text-xs font-bold text-industrial-sage">
                      <Unlock className="h-4 w-4" />
                      APPROVAL GATE UNLOCKED (Proof v
                      {selectedOrder.latestProof?.versionNumber} Approved)
                    </span>
                    <button
                      onClick={() => handleGenerateFiles(selectedOrder.id)}
                      className="rounded-lg bg-industrial-sage px-3 py-1.5 text-xs font-semibold text-surface hover:opacity-95"
                    >
                      {selectedOrder.printFiles.length > 0
                        ? "Regenerate Print Bundle"
                        : "Run Server Print Engine"}
                    </button>
                  </div>

                  {selectedOrder.printFiles.length > 0 && (
                    <div className="mt-3 space-y-1.5">
                      {selectedOrder.printFiles.map((f) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between rounded-lg border border-industrial-sage/20 bg-surface px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 truncate">
                            {f.fileType === "BUNDLE_ZIP" ? (
                              <FileArchive className="h-4 w-4 shrink-0 text-accent" />
                            ) : (
                              <FileText className="h-4 w-4 shrink-0 text-ink" />
                            )}
                            <span className="truncate font-mono text-[11px] font-semibold">
                              {f.fileName}
                            </span>
                          </div>
                          <a
                            href={`/api/admin/files/${f.id}`}
                            className="ml-2 shrink-0 rounded bg-ink px-2.5 py-1 font-mono text-[10px] font-semibold text-surface hover:bg-accent"
                          >
                            Download ({(f.fileSizeBytes / 1024).toFixed(0)} KB)
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-industrial-amber bg-industrial-amberSoft p-4">
                  <div className="flex items-center gap-2 font-mono text-xs font-bold text-industrial-amber">
                    <Lock className="h-4 w-4" />
                    APPROVAL GATE LOCKED — Customer has not approved latest proof (
                    {selectedOrder.latestProof?.status})
                  </div>
                  <p className="mt-1 text-xs text-ink/80">
                    High-res PDFs and CSV row artwork remain locked until the customer
                    signs off on the proof in their portal.
                  </p>
                </div>
              )}
            </div>

            {/* Issue Next Proof Version (v2, v3...) */}
            <div className="mt-5 rounded-xl border border-border bg-canvas p-4">
              <h3 className="font-mono text-[11px] font-bold uppercase text-ink">
                Issue Next Proof Revision (v
                {(selectedOrder.latestProof?.versionNumber ?? 0) + 1})
              </h3>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder="Pre-press revision note (e.g., Adjusted bleed & contrast)..."
                  className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-ink"
                />
                <button
                  onClick={() => handleIssueProof(selectedOrder.id)}
                  className="rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-surface hover:bg-accent"
                >
                  Send Proof
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
