"use client";

import { useEffect } from "react";
import { AlertTriangle, CalendarClock, Receipt } from "lucide-react";
import { ConfirmAction } from "@/components/common/confirm-button";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtDate, inr } from "@/lib/format";
import type { BillingStatus } from "@/lib/types";
import { useCan } from "@/stores/auth-store";
import { useBillingStore } from "@/stores/billing-store";
import { PlanPicker } from "./plan-picker";

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

// What happens next, in one line
function renewal(s: BillingStatus) {
  if (s.status === "trial") return s.isTrialExpired ? "Your free trial has ended. Pick a plan to carry on." : `Free trial with every feature, ${days(s.trialDaysLeft)} left.`;
  if (s.status === "past_due") return "Your last payment didn't go through. Pay again below to avoid losing access.";
  if (s.status === "cancelled") return "Your plan has ended. Pick one below to carry on.";
  if (!s.periodEnd) return "No renewal: nothing to pay.";
  if (s.cancelAtPeriodEnd) return `Ends on ${fmtDate(s.periodEnd)} and won't renew.`;
  return s.autoRenews ? `Renews by itself on ${fmtDate(s.periodEnd)}.` : `Paid until ${fmtDate(s.periodEnd)}. It doesn't renew by itself.`;
}

export function BillingView() {
  const canManage = useCan()("billing.manage");
  const s = useBillingStore((x) => x.status);
  const invoices = useBillingStore((x) => x.invoices);
  const load = useBillingStore((x) => x.load);
  const cancel = useBillingStore((x) => x.cancel);

  useEffect(() => {
    load();
  }, [load]);

  if (!s) {
    return (
      <div>
        <PageHeader title="Billing" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }
  const left = s.seatLimit === null ? null : Math.max(0, s.seatLimit - s.employeeCount);
  const nearlyFull = left !== null && s.seatLimit! > 0 && s.employeeCount / s.seatLimit! >= 0.9;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Billing" className="mb-0" />

      <Card>
        <CardHeader>
          <CardDescription>Current plan</CardDescription>
          <CardTitle className="text-2xl">{s.plan ? s.plan.name : s.legacy ? `${inr(s.legacy.monthlyAmount)} / month` : "Free trial"}</CardTitle>
          {s.plan && (
            <CardDescription>
              {s.plan.amount > 0 ? `${inr(s.plan.amount)} a ${s.plan.interval}${s.gstPercent > 0 ? " + GST" : ""}` : "Free"}
            </CardDescription>
          )}
          <CardAction>
            <StatusBadge status={s.status} />
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {s.seatLimit !== null ? (
            <div className="max-w-md">
              <div className="mb-1.5 flex justify-between text-sm">
                <span>
                  <span className="font-semibold tabular-nums">{s.employeeCount}</span> of {s.seatLimit} employees
                </span>
                <span className={nearlyFull ? "text-warning" : "text-muted-foreground"}>{left === 0 ? "All seats in use" : `${left} seat${left === 1 ? "" : "s"} free`}</span>
              </div>
              <Progress value={Math.min(100, (s.employeeCount / s.seatLimit) * 100)} aria-label="Seats in use" />
            </div>
          ) : (
            <p className="text-sm">
              <span className="font-semibold tabular-nums">{s.employeeCount}</span> employee{s.employeeCount === 1 ? "" : "s"}
            </p>
          )}
          {s.status === "past_due" ? (
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertDescription>{renewal(s)}</AlertDescription>
            </Alert>
          ) : (
            <p className="text-sm text-muted-foreground">{renewal(s)}</p>
          )}
          {s.next && (
            <p className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                From {fmtDate(s.next.startsAt)}: {s.next.planName}, up to {s.next.seats} employees, {inr(s.next.amount + s.next.gst)} a {s.next.interval}
                {s.next.gst > 0 && " with GST"}.
              </span>
            </p>
          )}
          {canManage && s.status === "active" && !s.cancelAtPeriodEnd && s.periodEnd && s.autoRenews && (
            <div>
              <ConfirmAction
                title="Stop renewing?"
                description={`You keep everything until ${fmtDate(s.periodEnd)}. After that the company is paused; nothing is deleted.`}
                confirmLabel="Stop renewing"
                onConfirm={cancel}
              >
                <Button variant="outline" size="sm">
                  Cancel subscription
                </Button>
              </ConfirmAction>
            </div>
          )}
        </CardContent>
      </Card>

      <h2 className="mt-2 text-lg font-semibold">{s.plan ? "Change plan or team size" : "Choose a plan"}</h2>
      {s.legacy && s.status === "active" && <p className="-mt-2 text-sm text-muted-foreground">You keep your current price and features until you choose a plan. A plan starts at your next renewal.</p>}
      <PlanPicker key={`${s.plan?.id}-${s.plan?.seats}-${s.plan?.interval}`} status={s} canBuy={canManage} />

      <div>
        <h2 className="mb-3 text-lg font-semibold">Billing history</h2>
        {invoices.length === 0 ? (
          <EmptyState icon={Receipt} title="No invoices yet" />
        ) : (
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>For</TableHead>
                  <TableHead className="text-right">GST</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell>{fmtDate(inv.created_at)}</TableCell>
                    <TableCell>{inv.description ?? `${inv.employee_count} employees`}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(inv.gst_amount ?? 0) > 0 ? inr(inv.gst_amount) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{inr(inv.amount)}</TableCell>
                    <TableCell>
                      <StatusBadge status={inv.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>
    </div>
  );
}
