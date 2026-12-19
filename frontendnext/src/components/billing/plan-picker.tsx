"use client";

// Team size + month / year, then every plan priced for it side by side
import { useState } from "react";
import { Check } from "lucide-react";
import { FormField } from "@/components/common/form-field";
import { SelectField } from "@/components/common/select-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { inr } from "@/lib/format";
import { bandLabel, planPrice, seatsFor } from "@/lib/plan-price";
import type { BillingInterval, BillingStatus, CheckoutInput } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ConfirmPurchase } from "./confirm-purchase";

export function PlanPicker({ status: s, canBuy }: { status: BillingStatus; canBuy: boolean }) {
  const least = Math.max(1, s.employeeCount);
  const [people, setPeople] = useState(String(Math.max(least, s.plan?.seats ?? 0)));
  const [interval, setInterval] = useState<BillingInterval>(s.plan?.interval ?? "month");
  const [buying, setBuying] = useState<CheckoutInput | null>(null);
  const n = Math.max(least, Math.floor(Number(people) || 0));
  const bands = s.seatBands.filter((b) => b >= least);
  const top = s.seatBands.at(-1)!;
  const yearly = s.annualMonths > 0 || s.plan?.interval === "year";

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-64">
          {s.seatMode === "bands" && bands.length > 0 ? (
            <FormField label="Team size" htmlFor="bp-size">
              <SelectField
                id="bp-size"
                value={String(s.seatBands.find((b) => b >= n) ?? "more")}
                onValueChange={(v) => setPeople(v === "more" ? String(Math.max(least, top + 1)) : v)}
                options={[...bands.map((b) => ({ value: String(b), label: bandLabel(s.seatBands, s.seatBands.indexOf(b)) })), { value: "more", label: `More than ${top} employees` }]}
              />
            </FormField>
          ) : null}
          {(s.seatMode === "exact" || n > top || bands.length === 0) && (
            <FormField label="Employees" htmlFor="bp-n" className={s.seatMode === "bands" && bands.length > 0 ? "mt-3" : undefined}>
              <Input id="bp-n" type="number" min={least} value={people} onChange={(e) => setPeople(e.target.value)} onBlur={() => setPeople(String(n))} />
            </FormField>
          )}
        </div>
        {yearly && (
          <Tabs value={interval} onValueChange={(v) => setInterval(v as BillingInterval)}>
            <TabsList aria-label="Pay">
              <TabsTrigger value="month" className="px-4">
                Monthly
              </TabsTrigger>
              <TabsTrigger value="year" className="px-4">
                Yearly{s.annualMonths > 0 && s.annualMonths < 12 ? ` · ${12 - s.annualMonths} months free` : ""}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
      </div>

      <div className="grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
        {s.plans.map((p, i) => {
          const seats = p.id === s.plan?.id && n === s.plan.seats ? n : seatsFor(n, p, s.seatMode, s.seatBands);
          const price = planPrice(p, seats, s.seatMode, interval, s.annualMonths || 12, s.discountPercent);
          const current = p.id === s.plan?.id && seats === s.plan.seats && interval === s.plan.interval;
          const before = i > 0 ? s.plans[i - 1]! : null;
          // "Everything in Basic, plus …" when the smaller plan is fully inside this one
          const builds = before && before.modules.every((m) => p.modules.includes(m));
          const list = builds ? p.modules.filter((m) => !before.modules.includes(m)) : p.modules;
          return (
            <div key={p.id} className={cn("flex flex-col rounded-xl border bg-card p-4", p.isPopular && "border-primary ring-1 ring-primary")}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold">{p.name}</h3>
                {current && !s.cancelAtPeriodEnd ? <Badge variant="outline">Your plan</Badge> : p.isPopular ? <Badge>Most popular</Badge> : null}
              </div>
              {p.tagline && <p className="mt-1 text-xs text-muted-foreground">{p.tagline}</p>}
              <p className="mt-3">
                <span className="text-2xl font-semibold tabular-nums">{inr(price)}</span>
                <span className="text-sm text-muted-foreground"> / {interval}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                Up to {seats} employees{s.gstPercent > 0 && ` · + ${s.gstPercent}% GST`}
              </p>
              <ul className="my-4 flex flex-1 flex-col gap-1.5 text-sm">
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" /> {builds ? `Everything in ${before.name}` : "Employee records, documents, org chart"}
                </li>
                {list.map((m) => (
                  <li key={m} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" /> {m}
                  </li>
                ))}
              </ul>
              {canBuy && (
                <Button variant={p.isPopular ? "default" : "outline"} disabled={!s.paymentsEnabled || (current && !s.cancelAtPeriodEnd && s.autoRenews && !s.next)} onClick={() => setBuying({ planId: p.id, seats, interval })}>
                  {current ? (s.cancelAtPeriodEnd ? "Keep this plan" : s.autoRenews ? "Your plan" : "Set up autopay") : `Choose ${p.name}`}
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {!s.paymentsEnabled && <p className="text-sm text-muted-foreground">Online payments are paused right now. Please contact Workkind support.</p>}
      {buying && <ConfirmPurchase input={buying} onClose={() => setBuying(null)} />}
    </section>
  );
}
