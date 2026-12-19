"use client";

// Opens by itself when the server refuses one more employee: the next band, priced for the days left
import { useEffect, useState } from "react";
import Link from "next/link";
import { CreditCard, Users } from "lucide-react";
import { FormField } from "@/components/common/form-field";
import { SelectField } from "@/components/common/select-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { inr } from "@/lib/format";
import { seatsFor } from "@/lib/plan-price";
import { useCan } from "@/stores/auth-store";
import { useBillingStore, type SeatsFull } from "@/stores/billing-store";
import { QuoteDetails, useQuote } from "./confirm-purchase";

export function SeatsFullDialog() {
  const full = useBillingStore((s) => s.seatsFull);
  // A new request starts the dialog fresh
  return full ? <SeatsFull key={`${full.limit}-${full.used}-${full.adding}`} full={full} /> : null;
}

function SeatsFull({ full }: { full: SeatsFull }) {
  const close = () => useBillingStore.getState().setSeatsFull(null);
  const canPay = useCan()("billing.manage");
  const status = useBillingStore((s) => s.status);
  const loadStatus = useBillingStore((s) => s.loadStatus);
  const buy = useBillingStore((s) => s.buy);
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const need = full.used + full.adding;

  useEffect(() => {
    if (canPay) void loadStatus();
  }, [canPay, loadStatus]);

  const plan = status?.plans.find((p) => p.id === status.plan?.id);
  const suggested = status && plan ? seatsFor(need, plan, status.seatMode, status.seatBands) : null;
  const seats = Math.max(need, Math.floor(Number(chosen) || 0) || suggested || need);
  const sizes = status?.seatBands.filter((b) => b >= need) ?? [];
  const state = useQuote(canPay && status && plan ? { planId: plan.id, seats, interval: status.plan!.interval } : null);
  const q = state?.quote;

  async function pay() {
    if (!plan || !status?.plan) return;
    setBusy(true);
    const done = await buy({ planId: plan.id, seats, interval: status.plan.interval });
    setBusy(false);
    if (done) close();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && close()} modal={!busy}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="size-5 text-warning" /> {full.used >= full.limit ? `All ${full.limit} seats are in use` : `Only ${full.limit - full.used} of ${full.limit} seats left`}
          </DialogTitle>
          <DialogDescription>
            {full.adding === 1 ? "Adding this employee" : `Adding ${full.adding} employees`} needs room for {need}. Nothing was saved yet.
          </DialogDescription>
        </DialogHeader>

        {!canPay ? (
          <p className="text-sm">Please ask your company admin to upgrade on the Billing page, then try again.</p>
        ) : !status ? (
          <Skeleton className="h-48" />
        ) : !plan ? (
          <p className="text-sm">{status.status === "trial" ? "Your free trial is limited to this many employees. Pick a plan to add more." : "Pick a plan to add more employees."}</p>
        ) : (
          <>
            {status.seatMode === "bands" && sizes.length > 0 ? (
              <FormField label="Move up to" htmlFor="sf-size">
                <SelectField id="sf-size" value={String(seats)} onValueChange={setChosen} options={sizes.map((b) => ({ value: String(b), label: `Up to ${b} employees` }))} />
              </FormField>
            ) : (
              <FormField label="Employees to pay for" htmlFor="sf-n" description="Taking a few extra saves approving a new payment each time.">
                <Input id="sf-n" type="number" min={need} value={chosen ?? String(seats)} onChange={(e) => setChosen(e.target.value)} />
              </FormField>
            )}
            {q ? <QuoteDetails quote={q} /> : state?.error ? <p className="text-sm text-destructive">{state.error}</p> : <Skeleton className="h-40" />}
          </>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={busy}>
            Not now
          </Button>
          {canPay && status && !plan && (
            <Button asChild>
              <Link href="/billing" onClick={close}>
                See plans
              </Link>
            </Button>
          )}
          {canPay && plan && (
            <Button onClick={pay} disabled={!q || busy || !status?.paymentsEnabled}>
              {busy ? <Spinner /> : <CreditCard />} {q ? `Upgrade for ${inr(q.now.total / 100)}` : "Upgrade"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
