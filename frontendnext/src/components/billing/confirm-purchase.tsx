"use client";

// The last step before Razorpay: what's due now, what renews later, with GST. Amounts come from the server
import { useEffect, useState } from "react";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { run } from "@/lib/api/run";
import { fmtDate, inr } from "@/lib/format";
import { billingService } from "@/lib/services/billing";
import type { BillingQuote, CheckoutInput } from "@/lib/types";
import { useBillingStore } from "@/stores/billing-store";

function Line({ label, paise, strong }: { label: string; paise: number; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-between gap-4 border-t pt-1.5 font-semibold" : "flex justify-between gap-4 text-muted-foreground"}>
      <span>{label}</span>
      <span className="tabular-nums">{inr(paise / 100)}</span>
    </div>
  );
}

function Amounts({ title, a, gstPercent }: { title: string; a: { base: number; gst: number; total: number }; gstPercent: number }) {
  return (
    <div className="space-y-1 rounded-lg border p-3 text-sm">
      <p className="mb-1 text-xs font-medium text-muted-foreground uppercase">{title}</p>
      {a.gst > 0 && (
        <>
          <Line label="Amount" paise={a.base} />
          <Line label={`GST ${gstPercent}%`} paise={a.gst} />
        </>
      )}
      <Line label="Total" paise={a.total} strong />
    </div>
  );
}

// The price of one choice, kept in step with it; null while loading
export function useQuote(input: CheckoutInput | null) {
  const key = input ? JSON.stringify(input) : "";
  const [state, setState] = useState<{ key: string; quote: BillingQuote | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    run(() => billingService.quote(JSON.parse(key) as CheckoutInput), { silent: true }).then((r) => !cancelled && setState({ key, quote: r.ok ? r.data : null, error: r.ok ? null : r.message }));
    return () => {
      cancelled = true;
    };
  }, [key]);
  return state?.key === key ? state : null;
}

export function QuoteDetails({ quote: q }: { quote: BillingQuote }) {
  const every = q.interval === "year" ? "Every year" : "Every month";
  return (
    <div className="space-y-3">
      {q.kind === "start" ? (
        <Amounts title={`Today, then ${every.toLowerCase()}`} a={q.cycle} gstPercent={q.gstPercent} />
      ) : (
        <>
          {q.kind === "upgrade" && <Amounts title={`Today, for the ${q.days!.left} day${q.days!.left === 1 ? "" : "s"} left of this cycle`} a={q.now} gstPercent={q.gstPercent} />}
          <Amounts title={`${every} from ${fmtDate(q.startsAt)}`} a={q.cycle} gstPercent={q.gstPercent} />
        </>
      )}
      <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
        {q.kind === "later" && <li>Nothing is due now. Your current plan stays as it is until {fmtDate(q.startsAt)}. Razorpay may take a small amount (about ₹5) to check your UPI or card and returns it.</li>}
        {q.kind !== "start" && <li>You approve a new autopay once. The old one stops by itself, so you&apos;re never charged twice.</li>}
        {q.replacesScheduled && <li>This replaces the change you had planned for the next cycle.</li>}
        {q.discountPercent > 0 && <li>Your {q.discountPercent}% discount is included.</li>}
        {!q.upiAvailable && <li>UPI doesn&apos;t allow autopay this large. Pay by card, or contact us to pay by bank transfer.</li>}
      </ul>
    </div>
  );
}

export function ConfirmPurchase({ input, onClose }: { input: CheckoutInput; onClose: () => void }) {
  const buy = useBillingStore((s) => s.buy);
  const [busy, setBusy] = useState(false);
  const state = useQuote(input);
  const q = state?.quote;

  async function pay() {
    setBusy(true);
    // Razorpay's own window needs the page behind it to be free
    const done = await buy(input);
    setBusy(false);
    if (done) onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()} modal={!busy}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{q ? `${q.plan.name} · up to ${q.seats} employees` : "Your plan"}</DialogTitle>
          <DialogDescription>{q ? `You have ${q.seatsUsed} employee${q.seatsUsed === 1 ? "" : "s"} now.` : "Working out the price…"}</DialogDescription>
        </DialogHeader>
        {q ? <QuoteDetails quote={q} /> : state?.error ? <p className="text-sm text-destructive">{state.error}</p> : <Skeleton className="h-40" />}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Back
          </Button>
          <Button onClick={pay} disabled={!q || busy}>
            {busy ? <Spinner /> : <CreditCard />} {q ? (q.kind === "later" ? "Approve autopay" : `Pay ${inr(q.now.total / 100)}`) : "Pay"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
