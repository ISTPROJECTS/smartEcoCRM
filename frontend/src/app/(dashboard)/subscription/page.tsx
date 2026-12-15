"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Calendar,
  Check,
  Crown,
  Download,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import {
  SubscriptionBillingCycle,
  SubscriptionOverview,
  SubscriptionPlanId,
  SubscriptionPlanInfo,
} from "@/types/crm";

function getPlanPrice(plan: SubscriptionPlanInfo, cycle: SubscriptionBillingCycle): number {
  return cycle === "annual" ? plan.annual_price_per_month : plan.monthly_price;
}

function getPlanRank(planId: SubscriptionPlanId): number {
  if (planId === "free") return 0;
  if (planId === "pro") return 1;
  return 2;
}

function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatIsoDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

export default function SubscriptionPage() {
  const { showToast } = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();

  const [overview, setOverview] = useState<SubscriptionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [displayCycle, setDisplayCycle] = useState<SubscriptionBillingCycle>("monthly");

  const [pendingPlan, setPendingPlan] = useState<SubscriptionPlanInfo | null>(null);
  const [submittingCheckout, setSubmittingCheckout] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [updatingCancel, setUpdatingCancel] = useState(false);

  const loadSubscription = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getSubscription();
      setOverview(data);
      setDisplayCycle(data.billing_cycle);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.detail
          : "Failed to load subscription details from the server.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + handle Stripe Checkout return query params
  useEffect(() => {
    const checkoutStatus = searchParams.get("checkout");
    const sessionId = searchParams.get("session_id");

    if (checkoutStatus === "success") {
      setLoading(true);
      api
        .syncSubscription(sessionId || undefined)
        .then((data) => {
          setOverview(data);
          setDisplayCycle(data.billing_cycle);
          showToast(
            `Payment confirmed! Your workspace is now on the ${data.plan_id.toUpperCase()} plan.`,
            "success"
          );
        })
        .catch(() => {
          loadSubscription();
          showToast("Checkout completed. Syncing your subscription status...", "info");
        })
        .finally(() => {
          setLoading(false);
          router.replace("/subscription");
        });
      return;
    }

    if (checkoutStatus === "canceled") {
      showToast("Stripe Checkout was canceled. No charges were made.", "info");
      router.replace("/subscription");
    }

    loadSubscription();
  }, [searchParams, router, loadSubscription, showToast]);

  const activePlan = useMemo(() => {
    if (!overview) return null;
    return overview.plans.find((p) => p.id === overview.plan_id) || overview.plans[0] || null;
  }, [overview]);

  async function handleConfirmPlanChange() {
    if (!pendingPlan || !overview) return;
    setSubmittingCheckout(true);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const res = await api.createCheckoutSession({
        plan_id: pendingPlan.id,
        billing_cycle: displayCycle,
        success_url: origin
          ? `${origin}/subscription?checkout=success&session_id={CHECKOUT_SESSION_ID}`
          : undefined,
        cancel_url: origin ? `${origin}/subscription?checkout=canceled` : undefined,
      });

      if (res.switched_directly) {
        showToast(res.message, "success");
        setPendingPlan(null);
        await loadSubscription();
        return;
      }

      if (res.checkout_url) {
        window.location.href = res.checkout_url;
        return;
      }

      showToast(res.message || "Unable to start Stripe Checkout.", "warning");
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.detail
          : "Failed to create Stripe Checkout session.";
      showToast(message, "error");
    } finally {
      setSubmittingCheckout(false);
    }
  }

  async function handleSyncStripe() {
    setSyncing(true);
    try {
      const data = await api.syncSubscription();
      setOverview(data);
      setDisplayCycle(data.billing_cycle);
      showToast("Subscription synced with Stripe.", "success");
    } catch (err) {
      const message =
        err instanceof ApiError ? err.detail : "Failed to sync with Stripe.";
      showToast(message, "error");
    } finally {
      setSyncing(false);
    }
  }

  async function handleToggleCancellation(cancelAtPeriodEnd: boolean) {
    setUpdatingCancel(true);
    try {
      const data = await api.updateSubscriptionCancellation(cancelAtPeriodEnd);
      setOverview(data);
      showToast(
        cancelAtPeriodEnd
          ? "Subscription will cancel at the end of the current billing period."
          : "Subscription renewal resumed.",
        "success"
      );
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.detail
          : "Failed to update subscription renewal setting.";
      showToast(message, "error");
    } finally {
      setUpdatingCancel(false);
    }
  }

  if (loading && !overview) {
    return (
      <div className="p-6">
        <LoadingState message="Loading subscription and Stripe billing details..." />
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="p-6">
        <ErrorState message={error} onRetry={loadSubscription} />
      </div>
    );
  }

  if (!overview || !activePlan) return null;

  const activeMonthlyEquivalent = getPlanPrice(activePlan, overview.billing_cycle);
  const activeBilledTotal =
    overview.billing_cycle === "annual"
      ? activeMonthlyEquivalent * 12
      : activeMonthlyEquivalent;
  const renewalDate = formatIsoDate(overview.current_period_end);

  const statusBadgeColor =
    overview.status === "active" || overview.status === "trialing"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/30"
      : overview.status === "past_due"
      ? "bg-amber-500/20 text-amber-300 border-amber-400/30"
      : "bg-slate-500/20 text-slate-300 border-slate-400/30";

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
            Manage your workspace plan and billing history.
          </p>
        </div>

        {overview.stripe_configured && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSyncStripe}
              disabled={syncing}
            >
              <RefreshCw className={cn("mr-2 h-3.5 w-3.5", syncing && "animate-spin")} />
              Sync Stripe
            </Button>
          </div>
        )}
      </div>

      {/* Stripe Configuration Notice (only shown when STRIPE_SECRET_KEY is not set) */}
      {!overview.stripe_configured && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="text-xs leading-relaxed">
            <span className="font-semibold">Stripe API keys are not configured yet.</span> Add{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px]">
              STRIPE_SECRET_KEY
            </code>{" "}
            (and{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px]">
              STRIPE_WEBHOOK_SECRET
            </code>
            ) to your backend{" "}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px]">.env</code>{" "}
            file and restart the backend to enable Stripe Checkout and Customer Billing Portal.
          </div>
        </div>
      )}

      {/* Current Plan Summary Banner */}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-br from-[#1E293B] via-[#1E293B] to-slate-800 p-5 text-white shadow-sm">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-[#00AEEF]/15 blur-2xl" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00AEEF]/20 px-3 py-1 text-xs font-semibold text-sky-300 border border-[#00AEEF]/30">
                <Crown className="h-3.5 w-3.5" />
                Current Plan: {activePlan.name}
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium border capitalize",
                  statusBadgeColor
                )}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {overview.status.replace("_", " ")}
              </span>
              {overview.cancel_at_period_end && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-300 border border-amber-400/30">
                  Cancels at period end
                </span>
              )}
              {overview.company_name && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                  <Building2 className="h-3.5 w-3.5 text-slate-400" />
                  {overview.company_name}
                </span>
              )}
            </div>
            <p className="max-w-xl text-sm text-slate-300">{activePlan.tagline}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-0.5 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-sky-400" />
                {activePlan.id === "free"
                  ? "No renewal required"
                  : renewalDate
                  ? `${overview.cancel_at_period_end ? "Access until" : "Next billing date"}: ${renewalDate}`
                  : "Managed via Stripe"}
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
                : overview.billing_cycle === "annual"
                ? `Billed annually (${formatUsd(activeBilledTotal)}/yr)`
                : "Billed monthly in USD via Stripe"}
            </p>
            {overview.stripe_subscription_id && overview.plan_id !== "free" && (
              <button
                type="button"
                disabled={updatingCancel}
                onClick={() => handleToggleCancellation(!overview.cancel_at_period_end)}
                className="mt-1 text-[11px] font-medium text-sky-300 hover:text-sky-200 underline underline-offset-2 cursor-pointer disabled:opacity-50"
              >
                {overview.cancel_at_period_end ? "Resume subscription" : "Cancel at period end"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Plans Section Header + Billing Toggle */}
      <div className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Choose Your Plan</h2>
            <p className="text-sm text-slate-500">
              Secure checkout powered by Stripe. Upgrade or switch plans anytime.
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
          {overview.plans.map((plan) => {
            const isCurrent =
              plan.id === overview.plan_id && displayCycle === overview.billing_cycle;
            const isSamePlanDifferentCycle =
              plan.id === overview.plan_id && displayCycle !== overview.billing_cycle;
            const price = getPlanPrice(plan, displayCycle);
            const isUpgrade = getPlanRank(plan.id) > getPlanRank(overview.plan_id);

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
                  {plan.id === overview.plan_id && (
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
                    ? `Billed ${formatUsd(price * 12)} annually via Stripe`
                    : "Billed monthly via Stripe, cancel anytime"}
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
                        !plan.popular && "border-slate-300 text-slate-800 hover:bg-slate-50"
                      )}
                      onClick={() => setPendingPlan(plan)}
                    >
                      {isSamePlanDifferentCycle ? (
                        <>Switch to {displayCycle === "annual" ? "Annual" : "Monthly"}</>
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

      {/* Stripe Billing History Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Billing History</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Invoices issued by Stripe for your workspace subscription.
            </p>
          </div>
          <Badge variant="secondary" className="text-xs">
            {overview.invoices.length} invoices
          </Badge>
        </div>

        {overview.invoices.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 py-8 text-center text-xs text-slate-500">
            No Stripe invoices yet. Invoices will appear here automatically after your first
            payment.
          </div>
        ) : (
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
                {overview.invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pr-4 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                      {inv.number || inv.id.slice(0, 14)}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-500 whitespace-nowrap">
                      {inv.date}
                    </td>
                    <td className="py-3 pr-4 text-xs font-medium text-slate-800">
                      {inv.description}
                    </td>
                    <td className="py-3 pr-4 text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {formatUsd(inv.amount_paid)}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 border border-emerald-200">
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      {inv.invoice_pdf || inv.hosted_invoice_url ? (
                        <a
                          href={inv.invoice_pdf || inv.hosted_invoice_url || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#00AEEF] hover:bg-sky-50 transition-colors"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirm Plan Change / Stripe Checkout Dialog */}
      <Dialog
        open={Boolean(pendingPlan)}
        onOpenChange={(open) => {
          if (!open && !submittingCheckout) setPendingPlan(null);
        }}
        title={pendingPlan ? `Continue to ${pendingPlan.name} Plan` : undefined}
        description={
          pendingPlan?.id === "free"
            ? "Confirm downgrading your workspace to the Free tier."
            : "You will be redirected to Stripe Checkout to complete payment securely."
        }
        maxWidth="max-w-md"
      >
        {pendingPlan && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Selected Plan</span>
                <span className="font-semibold text-slate-900">{pendingPlan.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Billing Cycle</span>
                <span className="font-medium text-slate-800 capitalize">{displayCycle}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2">
                <span className="text-slate-600 font-medium">
                  {pendingPlan.id === "free" ? "Total" : "Due at Stripe Checkout"}
                </span>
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

            {pendingPlan.id !== "free" && !overview.stripe_configured && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Stripe is not configured on the backend yet. Add{" "}
                <code className="font-mono">STRIPE_SECRET_KEY</code> to <code>.env</code> to
                proceed to Stripe Checkout.
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                disabled={submittingCheckout}
                onClick={() => setPendingPlan(null)}
              >
                Cancel
              </Button>
              <Button
                onClick={handleConfirmPlanChange}
                disabled={
                  submittingCheckout ||
                  (pendingPlan.id !== "free" && !overview.stripe_configured)
                }
              >
                {submittingCheckout && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {pendingPlan.id === "free"
                  ? "Confirm Downgrade"
                  : "Proceed to Stripe Checkout"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
