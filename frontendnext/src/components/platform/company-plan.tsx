"use client";

// Super Admin: one company's discount and trial size, or a plan paid outside Razorpay (bank transfer)
import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { DatePicker } from "@/components/common/date-picker";
import { SelectField } from "@/components/common/select-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { run } from "@/lib/api/run";
import { isoDate } from "@/lib/format";
import { planPrice, seatsFor } from "@/lib/plan-price";
import type { platformCompaniesService } from "@/lib/services/platform-companies";
import { platformPlansService, type PlansResponse } from "@/lib/services/platform-plans";
import type { PlatformCompany } from "@/lib/types";

type Body = Parameters<(typeof platformCompaniesService)["setSubscription"]>[1];

export function CompanyPlan({ c, busy, onSave }: { c: PlatformCompany; busy: string | null; onSave: (key: string, body: Body, done: string) => void }) {
  const [discount, setDiscount] = useState(String(c.discount_percent ?? 0));
  const [trialSeats, setTrialSeats] = useState(c.trial_seats ? String(c.trial_seats) : "");
  const [manual, setManual] = useState(false);
  const [data, setData] = useState<PlansResponse | null>(null);
  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  const [f, setF] = useState({ planId: "", seats: "", amount: "", until: isoDate(nextYear) });

  useEffect(() => {
    if (!manual || data) return;
    run(platformPlansService.list).then((r) => r.ok && setData(r.data));
  }, [manual, data]);

  // Picking a plan or size fills in the normal price; it can be changed to what was agreed
  function choose(patch: Partial<typeof f>) {
    setF((x) => {
      const next = { ...x, ...patch };
      const p = data?.plans.find((y) => String(y.id) === next.planId);
      if (!p) return next;
      const seats = Number(next.seats) || seatsFor(c.employee_count, { includedSeats: p.included_seats }, data!.payments.seatMode, data!.payments.seatBands);
      return { ...next, seats: String(seats), amount: String(planPrice({ rate: p.rate, min: p.min_amount, bandPrices: p.band_prices }, seats, data!.payments.seatMode, "month", 1, Number(discount) || 0)) };
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">Discount on its next purchase (%)</span>
        <Input type="number" min={0} max={100} value={discount} onChange={(e) => setDiscount(e.target.value)} className="h-8 w-20" aria-label="Discount percent" />
        <Button size="sm" variant="outline" disabled={busy !== null || discount === "" || Number(discount) === (c.discount_percent ?? 0)} onClick={() => onSave("discount", { discountPercent: Number(discount) }, "Discount saved")}>
          {busy === "discount" && <Spinner />} Save
        </Button>
      </div>
      {c.subscription_status === "trial" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">Employees in the trial</span>
          <Input type="number" min={1} value={trialSeats} onChange={(e) => setTrialSeats(e.target.value)} placeholder="Usual" className="h-8 w-24" aria-label="Employees in the trial" />
          <Button size="sm" variant="outline" disabled={busy !== null || (trialSeats ? Number(trialSeats) : null) === (c.trial_seats ?? null)} onClick={() => onSave("tseats", { trialSeats: trialSeats ? Number(trialSeats) : null }, "Trial size saved")}>
            {busy === "tseats" && <Spinner />} Save
          </Button>
        </div>
      )}
      {!manual ? (
        <Button size="sm" variant="outline" onClick={() => setManual(true)}>
          Give a plan by hand (bank transfer)
        </Button>
      ) : (
        <div className="space-y-2 rounded-md border p-2">
          <p className="text-xs text-muted-foreground">For money received outside Razorpay. It ends on the date below and doesn&apos;t renew by itself.</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs">
              Plan
              <SelectField size="sm" aria-label="Plan" value={f.planId} onValueChange={(v) => choose({ planId: v, seats: "" })} options={(data?.plans ?? []).map((p) => ({ value: String(p.id), label: p.name }))} />
            </label>
            <label className="text-xs">
              Employees
              <Input type="number" min={1} value={f.seats} onChange={(e) => choose({ seats: e.target.value })} className="h-8" />
            </label>
            <label className="text-xs">
              ₹ a month, before GST
              <Input type="number" min={0} value={f.amount} onChange={(e) => setF((x) => ({ ...x, amount: e.target.value }))} className="h-8" />
            </label>
            <div className="text-xs">
              Paid until
              <DatePicker value={f.until} onChange={(v) => setF((x) => ({ ...x, until: v }))} aria-label="Paid until" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setManual(false)}>
              Back
            </Button>
            <Button
              size="sm"
              disabled={busy !== null || !f.planId || !Number(f.seats) || f.amount === "" || !f.until}
              onClick={() => onSave("manual", { manual: { planId: Number(f.planId), seats: Number(f.seats), amount: Number(f.amount), paidUntil: f.until } }, "Plan given")}
            >
              {busy === "manual" ? <Spinner /> : <Save />} Give plan
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
