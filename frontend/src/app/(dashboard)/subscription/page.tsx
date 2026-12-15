"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CreditCard,
  Crown,
  Download,
  Sparkles,
  ShieldCheck,
  Calendar,
  ArrowUpRight,
  Zap,
  Building2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { User } from "@/types/crm";

type PlanId = "free" | "pro" | "enterprise";
type BillingCycle = "monthly" | "annual";

interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyPrice: number;
  annualPricePerMonth: number;
  popular?: boolean;
  limits: {
    seats: number | "Unlimited";
    contacts: number | "Unlimited";
    forms: number | "Unlimited";
    storageGb: number;
  };
  features: string[];
}

interface InvoiceRecord {
  id: string;
  date: string;
  description: string;
  amount: number;
  status: "Paid" | "Upcoming";
}

interface PaymentCard {
  brand: string;
  last4: string;
  expiry: string;
  holder: string;
}

interface SavedSubscriptionState {
  planId: PlanId;
  billingCycle: BillingCycle;
  card: PaymentCard;
  invoices: InvoiceRecord[];
}

const STORAGE_KEY = "smarteco_crm_subscription_v1";

const PLANS: PlanDefinition[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Essential CRM tools for solo founders and small teams getting started.",
    monthlyPrice: 0,
    annualPricePerMonth: 0,
    limits: {
      seats: 3,
      contacts: 500,
      forms: 2,
      storageGb: 1,
    },
    features: [
      "Up to 3 team members",
      "Up to 500 contacts & companies",
      "Kanban deals pipeline",
      "Tasks & activity tracking",
      "Standard dashboard metrics",
      "Community email support",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "Built for growing sales teams that need automation and reporting.",
    monthlyPrice: 29,
    annualPricePerMonth: 23,
    popular: true,
    limits: {
      seats: 15,
      contacts: 10000,
      forms: 10,
      storageGb: 25,
    },
    features: [
      "Up to 15 team members",
      "Up to 10,000 contacts & companies",
      "Dynamic Form Builder & custom fields",
      "Team efficiency reports & CSV export",
      "Bulk import & bulk delete actions",
      "Priority email & chat support",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    tagline: "Full-scale CRM governance, unlimited capacity, and dedicated support.",
    monthlyPrice: 79,
    annualPricePerMonth: 63,
    limits: {
      seats: "Unlimited",
      contacts: "Unlimited",
      forms: "Unlimited",
      storageGb: 250,
    },
    features: [
      "Unlimited team members & workspaces",
      "Unlimited contacts, deals & companies",
      "Unlimited custom forms & fields",
      "Advanced role permissions & audit logs",
      "Higher API rate limits & webhooks",
      "Dedicated account manager & 99.9% SLA",
    ],
  },
];

const DEFAULT_INVOICES: InvoiceRecord[] = [
  {
    id: "INV-2026-012",
    date: "Dec 01, 2026",
    description: "Pro Plan — Monthly Subscription",
    amount: 29,
    status: "Paid",
  },
  {
    id: "INV-2026-011",
    date: "Nov 01, 2026",
    description: "Pro Plan — Monthly Subscription",
    amount: 29,
    status: "Paid",
  },
  {
    id: "INV-2026-010",
    date: "Oct 01, 2026",
    description: "Pro Plan — Monthly Subscription",
    amount: 29,
    status: "Paid",
  },
];

const DEFAULT_CARD: PaymentCard = {
  brand: "Visa",
  last4: "4242",
  expiry: "08/29",
  holder: "Workspace Admin",
};

function getPlanPrice(plan: PlanDefinition, cycle: BillingCycle): number {
  return cycle === "annual" ? plan.annualPricePerMonth : plan.monthlyPrice;
}

function getPlanRank(planId: PlanId): number {
  if (planId === "free") return 0;
  if (planId === "pro") return 1;
  return 2;
}

function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function SubscriptionPage() {
  const { showToast } = useToast();

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [activePlanId, setActivePlanId] = useState<PlanId>("pro");
  const [activeCycle, setActiveCycle] = useState<BillingCycle>("monthly");
  const [displayCycle, setDisplayCycle] = useState<BillingCycle>("monthly");
  const [card, setCard] = useState<PaymentCard>(DEFAULT_CARD);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>(DEFAULT_INVOICES);
  const [hydrated, setHydrated] = useState(false);

  // Plan change confirmation modal
  const [pendingPlan, setPendingPlan] = useState<PlanDefinition | null>(null);

  // Payment method modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [cardHolder, setCardHolder] = useState(DEFAULT_CARD.holder);
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState(DEFAULT_CARD.expiry);
  const [cardError, setCardError] = useState<string | null>(null);

  // Load persisted mock state & current user
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SavedSubscriptionState>;
        if (parsed.planId && ["free", "pro", "enterprise"].includes(parsed.planId)) {
          setActivePlanId(parsed.planId);
        }
        if (parsed.billingCycle && ["monthly", "annual"].includes(parsed.billingCycle)) {
          setActiveCycle(parsed.billingCycle);
          setDisplayCycle(parsed.billingCycle);
        }
        if (parsed.card) {
          setCard(parsed.card);
          setCardHolder(parsed.card.holder);
          setCardExpiry(parsed.card.expiry);
        }
        if (Array.isArray(parsed.invoices) && parsed.invoices.length > 0) {
          setInvoices(parsed.invoices);
        }
      }
    } catch {
      // Ignore storage errors
    } finally {
      setHydrated(true);
    }

    let mounted = true;
    api
      .getCurrentUser()
      .then((u) => {
        if (mounted && u) setCurrentUser(u);
      })
      .catch(() => {
        // Silently ignore
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Persist mock state changes
  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: SavedSubscriptionState = {
        planId: activePlanId,
        billingCycle: activeCycle,
        card,
        invoices,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, [activePlanId, activeCycle, card, invoices, hydrated]);

  const activePlan = useMemo(
    () => PLANS.find((p) => p.id === activePlanId) || PLANS[1],
    [activePlanId]
  );

  const activeMonthlyEquivalent = getPlanPrice(activePlan, activeCycle);
  const activeBilledTotal =
    activeCycle === "annual" ? activeMonthlyEquivalent * 12 : activeMonthlyEquivalent;

  const nextBillingDate = useMemo(() => {
    const d = new Date();
    if (activeCycle === "annual") {
      d.setFullYear(d.getFullYear() + 1);
    } else {
      d.setMonth(d.getMonth() + 1);
    }
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
    });
  }, [activeCycle]);

  // Usage metrics removed per design preference

  function handleConfirmPlanChange() {
    if (!pendingPlan) return;

    const newPrice = getPlanPrice(pendingPlan, displayCycle);
    const billedAmount = displayCycle === "annual" ? newPrice * 12 : newPrice;
    const isUpgrade = getPlanRank(pendingPlan.id) > getPlanRank(activePlanId);

    setActivePlanId(pendingPlan.id);
    setActiveCycle(displayCycle);

    if (billedAmount > 0) {
      const today = new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
      });
      const newInvoice: InvoiceRecord = {
        id: `INV-${new Date().getFullYear()}-${String(invoices.length + 10).padStart(3, "0")}`,
        date: today,
        description: `${pendingPlan.name} Plan — ${
          displayCycle === "annual" ? "Annual" : "Monthly"
        } Subscription`,
        amount: billedAmount,
        status: "Paid",
      };
      setInvoices((prev) => [newInvoice, ...prev]);
    }

    showToast(
      `Successfully ${isUpgrade ? "upgraded" : "switched"} to the ${pendingPlan.name} plan (${
        displayCycle === "annual" ? "Annual" : "Monthly"
      } billing).`,
      "success"
    );
    setPendingPlan(null);
  }

  function handleSavePaymentMethod(e: React.FormEvent) {
    e.preventDefault();
    const digits = cardNumber.replace(/\D/g, "");
    if (!cardHolder.trim()) {
      setCardError("Cardholder name is required.");
      return;
    }
    if (digits.length < 4) {
      setCardError("Enter at least the last 4 digits of your card.");
      return;
    }
    if (!/^\d{2}\/\d{2}$/.test(cardExpiry.trim())) {
      setCardError("Expiry must be in MM/YY format.");
      return;
    }

    const brand = digits.startsWith("5")
      ? "Mastercard"
      : digits.startsWith("3")
      ? "Amex"
      : "Visa";

    setCard({
      brand,
      last4: digits.slice(-4),
      expiry: cardExpiry.trim(),
      holder: cardHolder.trim(),
    });
    setCardNumber("");
    setCardError(null);
    setPaymentModalOpen(false);
    showToast("Payment method updated.", "success");
  }

  function handleDownloadInvoice(invoice: InvoiceRecord) {
    const content = [
      "smartEco CRM — Subscription Receipt",
      "====================================",
      `Invoice ID : ${invoice.id}`,
      `Date       : ${invoice.date}`,
      `Workspace  : ${currentUser?.company_name || "smartEco CRM"}`,
      `Description: ${invoice.description}`,
      `Amount Paid: ${formatUsd(invoice.amount)} USD`,
      `Status     : ${invoice.status}`,
      `Payment    : ${card.brand} ending in ${card.last4}`,
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${invoice.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Downloaded receipt ${invoice.id}.`, "info");
  }

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Subscription &amp; Billing
            </h1>
            <Badge className="bg-sky-50 text-[#00AEEF] border-sky-200 hover:bg-sky-50">
              {activePlan.name} Plan
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            Manage your workspace plan, payment method, and billing history.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCardError(null);
              setPaymentModalOpen(true);
            }}
          >
            <CreditCard className="mr-2 h-4 w-4 text-slate-500" />
            Update Payment Method
          </Button>
        </div>
      </div>

      {/* Current Plan Summary Card */}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-br from-[#1E293B] via-[#1E293B] to-slate-800 p-5 text-white shadow-sm">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-[#00AEEF]/15 blur-2xl" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00AEEF]/20 px-3 py-1 text-xs font-semibold text-sky-300 border border-[#00AEEF]/30">
                <Crown className="h-3.5 w-3.5" />
                Current Plan: {activePlan.name}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-medium text-emerald-300 border border-emerald-400/30">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Active
              </span>
              {currentUser?.company_name && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                  <Building2 className="h-3.5 w-3.5 text-slate-400" />
                  {currentUser.company_name}
                </span>
              )}
            </div>
            <p className="max-w-xl text-sm text-slate-300">{activePlan.tagline}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-0.5 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-sky-400" />
                {activePlan.id === "free"
                  ? "No renewal required"
                  : `Next billing date: ${nextBillingDate}`}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CreditCard className="h-3.5 w-3.5 text-sky-400" />
                {card.brand} ending in {card.last4}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-start gap-1 rounded-lg bg-white/5 border border-white/10 px-5 py-3.5 lg:items-end shrink-0">
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-bold tracking-tight text-white">
                {formatUsd(activeMonthlyEquivalent)}
              </span>
              <span className="text-xs text-slate-300">/ month</span>
            </div>
            <p className="text-xs text-slate-400">
              {activePlan.id === "free"
                ? "Free forever"
                : activeCycle === "annual"
                ? `Billed annually (${formatUsd(activeBilledTotal)}/yr)`
                : "Billed monthly in USD"}
            </p>
          </div>
        </div>
      </div>

      {/* Plans Section Header + Billing Toggle */}
      <div className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Choose Your Plan</h2>
            <p className="text-sm text-slate-500">
              Upgrade or downgrade anytime. Plan changes take effect immediately.
            </p>
          </div>

          {/* Monthly / Annual Billing Toggle */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1 shadow-xs self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setDisplayCycle("monthly")}
              className={cn(
                "rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                displayCycle === "monthly"
                  ? "bg-[#1E293B] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setDisplayCycle("annual")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                displayCycle === "annual"
                  ? "bg-[#1E293B] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              Annual
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                  displayCycle === "annual"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-emerald-50 text-emerald-700"
                )}
              >
                Save 20%
              </span>
            </button>
          </div>
        </div>

        {/* Pricing Cards Grid */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {PLANS.map((plan) => {
            const isCurrent = plan.id === activePlanId && displayCycle === activeCycle;
            const isSamePlanDifferentCycle =
              plan.id === activePlanId && displayCycle !== activeCycle;
            const price = getPlanPrice(plan, displayCycle);
            const isUpgrade = getPlanRank(plan.id) > getPlanRank(activePlanId);

            return (
              <div
                key={plan.id}
                className={cn(
                  "relative flex flex-col rounded-xl border bg-white p-6 transition-all",
                  plan.popular
                    ? "border-[#00AEEF] ring-2 ring-[#00AEEF]/15 shadow-md"
                    : "border-slate-200 shadow-xs hover:border-slate-300"
                )}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-6">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#00AEEF] px-3 py-0.5 text-[11px] font-semibold text-white shadow-xs">
                      <Sparkles className="h-3 w-3" />
                      Most Popular
                    </span>
                  </div>
                )}

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{plan.name}</h3>
                    <p className="mt-1 text-xs text-slate-500 min-h-[32px]">{plan.tagline}</p>
                  </div>
                  {plan.id === activePlanId && (
                    <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-50 shrink-0">
                      Current
                    </Badge>
                  )}
                </div>

                <div className="mt-5 flex items-baseline gap-1">
                  <span className="text-4xl font-bold tracking-tight text-slate-900">
                    {formatUsd(price)}
                  </span>
                  <span className="text-sm text-slate-500">/ month</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {price === 0
                    ? "Free forever — no credit card needed"
                    : displayCycle === "annual"
                    ? `Billed ${formatUsd(price * 12)} annually`
                    : "Billed monthly, cancel anytime"}
                </p>

                <div className="my-5 border-t border-slate-100" />

                <ul className="flex-1 space-y-2.5">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-sm text-slate-600">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-50 text-[#00AEEF]">
                        <Check className="h-3 w-3 stroke-[2.5]" />
                      </span>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 pt-2">
                  {isCurrent ? (
                    <Button variant="outline" className="w-full" disabled>
                      <ShieldCheck className="mr-2 h-4 w-4 text-emerald-600" />
                      Active Plan
                    </Button>
                  ) : (
                    <Button
                      variant={plan.popular ? "default" : "outline"}
                      className={cn(
                        "w-full",
                        !plan.popular &&
                          "border-slate-300 text-slate-800 hover:bg-slate-50"
                      )}
                      onClick={() => setPendingPlan(plan)}
                    >
                      {isSamePlanDifferentCycle ? (
                        <>
                          Switch to {displayCycle === "annual" ? "Annual" : "Monthly"}
                        </>
                      ) : isUpgrade ? (
                        <>
                          <Zap className="mr-2 h-4 w-4" />
                          Upgrade to {plan.name}
                        </>
                      ) : (
                        <>
                          Switch to {plan.name}
                          <ArrowUpRight className="ml-1.5 h-4 w-4" />
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Payment Method & Billing History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Saved Payment Method */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Payment Method</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Used for automatic subscription renewals.
            </p>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-12 items-center justify-center rounded-md bg-white border border-slate-200 text-xs font-bold text-slate-700 shadow-2xs">
                    {card.brand}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      •••• •••• •••• {card.last4}
                    </div>
                    <div className="text-xs text-slate-500">
                      Expires {card.expiry} · {card.holder}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            className="mt-4 w-full"
            onClick={() => {
              setCardError(null);
              setPaymentModalOpen(true);
            }}
          >
            <CreditCard className="mr-2 h-4 w-4 text-slate-500" />
            Change Card
          </Button>
        </div>

        {/* Billing History Table */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Billing History</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Download receipts for your workspace records.
              </p>
            </div>
            <Badge variant="secondary" className="text-xs">
              {invoices.length} invoices
            </Badge>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <th className="pb-2.5 pr-4">Invoice</th>
                  <th className="pb-2.5 pr-4">Date</th>
                  <th className="pb-2.5 pr-4">Description</th>
                  <th className="pb-2.5 pr-4">Amount</th>
                  <th className="pb-2.5 pr-4">Status</th>
                  <th className="pb-2.5 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pr-4 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                      {inv.id}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-500 whitespace-nowrap">
                      {inv.date}
                    </td>
                    <td className="py-3 pr-4 text-xs font-medium text-slate-800">
                      {inv.description}
                    </td>
                    <td className="py-3 pr-4 text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {formatUsd(inv.amount)}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 border border-emerald-200">
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDownloadInvoice(inv)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#00AEEF] hover:bg-sky-50 transition-colors cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Confirm Plan Change Dialog */}
      <Dialog
        open={Boolean(pendingPlan)}
        onOpenChange={(open) => {
          if (!open) setPendingPlan(null);
        }}
        title={pendingPlan ? `Confirm Switch to ${pendingPlan.name} Plan` : undefined}
        description="Review your updated subscription summary before confirming."
        maxWidth="max-w-md"
      >
        {pendingPlan && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">New Plan</span>
                <span className="font-semibold text-slate-900">{pendingPlan.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Billing Cycle</span>
                <span className="font-medium text-slate-800 capitalize">{displayCycle}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2">
                <span className="text-slate-600 font-medium">Total Due Today</span>
                <span className="font-bold text-slate-900">
                  {formatUsd(
                    displayCycle === "annual"
                      ? getPlanPrice(pendingPlan, displayCycle) * 12
                      : getPlanPrice(pendingPlan, displayCycle)
                  )}{" "}
                  USD
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              This is a preview mode subscription update. Changes are saved locally in your
              browser for testing.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setPendingPlan(null)}>
                Cancel
              </Button>
              <Button onClick={handleConfirmPlanChange}>Confirm Plan Change</Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Update Payment Method Dialog */}
      <Dialog
        open={paymentModalOpen}
        onOpenChange={setPaymentModalOpen}
        title="Update Payment Method"
        description="Enter card details to update your workspace billing card."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSavePaymentMethod} className="space-y-4">
          {cardError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {cardError}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">Cardholder Name</label>
            <input
              type="text"
              value={cardHolder}
              onChange={(e) => setCardHolder(e.target.value)}
              placeholder="Jane Doe"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#00AEEF] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">Card Number</label>
            <input
              type="text"
              inputMode="numeric"
              value={cardNumber}
              onChange={(e) => setCardNumber(e.target.value)}
              placeholder="4242 4242 4242 4242"
              maxLength={19}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#00AEEF] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Expiry (MM/YY)</label>
              <input
                type="text"
                value={cardExpiry}
                onChange={(e) => setCardExpiry(e.target.value)}
                placeholder="08/29"
                maxLength={5}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#00AEEF] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">CVC</label>
              <input
                type="password"
                inputMode="numeric"
                placeholder="•••"
                maxLength={4}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#00AEEF] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]/20"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPaymentModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Card</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
