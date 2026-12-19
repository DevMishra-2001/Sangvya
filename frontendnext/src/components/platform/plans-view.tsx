"use client";

// Super Admin: which module is in which plan, plan prices, and how payments work
import { useEffect, useState } from "react";
import { AlertTriangle, CreditCard, LayoutGrid, Plus, Save, Wallet } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { FormField } from "@/components/common/form-field";
import { FormCard, FormGrid } from "@/components/common/form-layout";
import { PageHeader } from "@/components/common/page-header";
import { SelectField } from "@/components/common/select-field";
import { StatusBadge, type Tone } from "@/components/common/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { run } from "@/lib/api/run";
import { fmtDateTime, inr } from "@/lib/format";
import { bandLabel, planPrice } from "@/lib/plan-price";
import { platformPlansService, type PaymentSettings, type PlanBody, type PlansResponse, type PlatformCheckout, type PlatformPlan } from "@/lib/services/platform-plans";
import type { Id } from "@/lib/types";

// A plan being edited. Numbers stay text while typing
interface Draft {
  id: Id | null;
  name: string;
  tagline: string;
  rate: string;
  min: string;
  included: string;
  bandPrices: Record<string, string>;
  modules: string[];
  isPopular: boolean;
  isActive: boolean;
  companies: number;
  takeAway: boolean; // removed modules go from existing companies too
}
const toDraft = (p: PlatformPlan): Draft => ({
  id: p.id,
  name: p.name,
  tagline: p.tagline ?? "",
  rate: String(p.rate),
  min: String(p.min_amount),
  included: String(p.included_seats),
  bandPrices: Object.fromEntries(Object.entries(p.band_prices).map(([k, v]) => [k, String(v)])),
  modules: p.modules,
  isPopular: p.is_popular,
  isActive: p.is_active,
  companies: p.companies,
  takeAway: false,
});
const toBody = (d: Draft): PlanBody => ({
  name: d.name,
  tagline: d.tagline || null,
  rate: Number(d.rate),
  minAmount: Number(d.min),
  includedSeats: Number(d.included),
  bandPrices: Object.fromEntries(Object.entries(d.bandPrices).filter(([, v]) => v !== "").map(([k, v]) => [k, Number(v)])),
  modules: d.modules,
  isPopular: d.isPopular,
  isActive: d.isActive,
  removeFromExisting: d.takeAway,
});
const same = (d: Draft, p: PlatformPlan | undefined) => Boolean(p) && JSON.stringify(toBody({ ...d, takeAway: false })) === JSON.stringify(toBody(toDraft(p!)));

const STATUS: Record<PlatformCheckout["status"], { label: string; tone: Tone }> = {
  paid: { label: "Applied", tone: "success" },
  review: { label: "Needs a refund", tone: "danger" },
  closed: { label: "Dealt with", tone: "neutral" },
  expired: { label: "Not paid", tone: "neutral" },
};
const KIND = { start: "New plan", upgrade: "Upgrade", later: "From next cycle" };

export function PlansView() {
  const [data, setData] = useState<PlansResponse | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [pay, setPay] = useState<PaymentSettings | null>(null);
  const [bands, setBands] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  function show(d: PlansResponse, keep?: { plans?: boolean; pay?: boolean }) {
    setData(d);
    if (!keep?.plans) setDrafts(d.plans.map(toDraft));
    if (!keep?.pay) {
      const { paymentsEnabled, graceDays, annualMonths, gstEnabled, gstPercent, seatMode, seatBands, trialDays, trialSeats } = d.payments;
      setPay({ paymentsEnabled, graceDays, annualMonths, gstEnabled, gstPercent, seatMode, seatBands, trialDays, trialSeats });
      setBands(seatBands.join(", "));
    }
  }
  useEffect(() => {
    let cancelled = false;
    run(platformPlansService.list).then((r) => !cancelled && r.ok && show(r.data));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data || !pay) return <Skeleton className="h-96 w-full rounded-xl" />;

  const edit = (i: number, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : patch.isPopular ? { ...d, isPopular: false } : d)));
  const toggle = (i: number, key: string, on: boolean) => edit(i, { modules: data.modules.map((m) => m.key).filter((k) => (k === key ? on : drafts[i]!.modules.includes(k))) });
  const saved = (d: Draft) => data.plans.find((p) => p.id === d.id);
  const changed = drafts.filter((d) => !same(d, saved(d)));
  // Companies that would lose a module
  const losing = drafts.filter((d) => d.companies > 0 && (saved(d)?.modules ?? []).some((m) => !d.modules.includes(m)));
  const setP = <K extends keyof PaymentSettings>(k: K, v: PaymentSettings[K]) => setPay((x) => (x ? { ...x, [k]: v } : x));
  const num = (k: "graceDays" | "annualMonths" | "gstPercent" | "trialDays" | "trialSeats") => ({ type: "number", min: 0, value: String(pay[k]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setP(k, (e.target.value === "" ? "" : Number(e.target.value)) as number) });

  async function savePlans() {
    setBusy("plans");
    // Popular first, so the one losing the mark is saved after it
    for (const d of [...changed].sort((a, b) => Number(b.isPopular) - Number(a.isPopular))) {
      const r = await run(() => platformPlansService.save(d.id, toBody(d)), { success: `${d.name} saved` });
      if (!r.ok) {
        const fresh = await run(platformPlansService.list, { silent: true });
        if (fresh.ok) show(fresh.data, { plans: true, pay: true });
        return setBusy(null);
      }
      show(r.data, { plans: true, pay: true });
    }
    const fresh = await run(platformPlansService.list);
    if (fresh.ok) show(fresh.data, { pay: true });
    setBusy(null);
  }
  async function savePay() {
    setBusy("pay");
    const list = bands.split(/[\s,]+/).filter(Boolean).map(Number);
    const r = await run(() => platformPlansService.savePayments({ ...pay!, seatBands: list }), { success: "Payment settings saved" });
    if (r.ok) show(r.data, { plans: true });
    setBusy(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Plans & payments" description="What each plan has, what it costs, and how companies pay." className="mb-0" />

      {data.razorpay.mode === "missing" && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertDescription>Razorpay keys aren&apos;t set on the server, so nobody can pay online.</AlertDescription>
        </Alert>
      )}

      {data.review.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-destructive/40 bg-card">
          <h2 className="border-b bg-destructive/10 px-3 py-2 text-sm font-semibold">Payments to refund · {data.review.length}</h2>
          <ul className="divide-y">
            {data.review.map((c) => (
              <ReviewRow key={c.id} c={c} onDone={(d) => show(d, { plans: true, pay: true })} />
            ))}
          </ul>
        </section>
      )}

      <FormCard
        title="Plans"
        icon={LayoutGrid}
        actions={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDrafts((d) => [...d, { id: null, name: "New plan", tagline: "", rate: "0", min: "0", included: "25", bandPrices: {}, modules: ["attendance", "leave"], isPopular: false, isActive: false, companies: 0, takeAway: false }])}
              disabled={drafts.some((d) => d.id === null)}
            >
              <Plus /> Add plan
            </Button>
            <Button size="sm" onClick={savePlans} disabled={busy !== null || changed.length === 0}>
              {busy === "plans" ? <Spinner /> : <Save />} Save plans
            </Button>
          </div>
        }
      >
        <div className="-m-3 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="sticky left-0 z-10 min-w-44 bg-card">Plan</TableHead>
                {drafts.map((d, i) => (
                  <TableHead key={d.id ?? "new"} className="min-w-40 py-2 text-center">
                    <Input value={d.name} onChange={(e) => edit(i, { name: e.target.value })} aria-label={`Name of plan ${i + 1}`} className="h-8 text-center font-semibold" maxLength={60} />
                    <span className="mt-1 block text-2xs font-normal text-muted-foreground">
                      {d.companies} compan{d.companies === 1 ? "y" : "ies"}
                    </span>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              <PlanRow label="₹ per employee / month">{drafts.map((d, i) => <NumCell key={i} value={d.rate} onChange={(v) => edit(i, { rate: v })} label={`${d.name}: rupees per employee`} />)}</PlanRow>
              <PlanRow label="Minimum ₹ / month">{drafts.map((d, i) => <NumCell key={i} value={d.min} onChange={(v) => edit(i, { min: v })} label={`${d.name}: minimum`} />)}</PlanRow>
              <PlanRow label="Employees in the minimum">{drafts.map((d, i) => <NumCell key={i} value={d.included} onChange={(v) => edit(i, { included: v })} label={`${d.name}: employees in the minimum`} />)}</PlanRow>
              {data.payments.seatMode === "bands" &&
                data.payments.seatBands.map((b, bi) => (
                  <PlanRow key={b} label={bandLabel(data.payments.seatBands, bi)} hint="₹ a month. Empty = worked out from the rate">
                    {drafts.map((d, i) => (
                      <NumCell
                        key={i}
                        value={d.bandPrices[b] ?? ""}
                        placeholder={String(planPrice({ rate: Number(d.rate), min: Number(d.min), bandPrices: {} }, b, "bands", "month", 1))}
                        onChange={(v) => edit(i, { bandPrices: { ...d.bandPrices, [b]: v } })}
                        label={`${d.name}: price for up to ${b} employees`}
                      />
                    ))}
                  </PlanRow>
                ))}
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableCell colSpan={drafts.length + 1} className="text-xs font-medium text-muted-foreground">
                  Modules. Employee records, documents, org chart, My Team, announcements and users are in every plan.
                </TableCell>
              </TableRow>
              {data.modules.map((m) => (
                <PlanRow key={m.key} label={m.name} hint={m.description} badge={m.beta ? "Beta" : undefined}>
                  {drafts.map((d, i) => (
                    <TableCell key={i} className="text-center">
                      <Checkbox checked={d.modules.includes(m.key)} onCheckedChange={(v) => toggle(i, m.key, v === true)} aria-label={`${m.name} in ${d.name}`} className="mx-auto size-5" />
                    </TableCell>
                  ))}
                </PlanRow>
              ))}
              <PlanRow label="Most popular">
                {drafts.map((d, i) => (
                  <TableCell key={i} className="text-center">
                    <Switch checked={d.isPopular} onCheckedChange={(v) => edit(i, { isPopular: v })} aria-label={`${d.name} is the most popular`} />
                  </TableCell>
                ))}
              </PlanRow>
              <PlanRow label="Can be bought" hint="Off: hidden from new customers. Companies on it carry on">
                {drafts.map((d, i) => (
                  <TableCell key={i} className="text-center">
                    <Switch checked={d.isActive} onCheckedChange={(v) => edit(i, { isActive: v })} aria-label={`${d.name} can be bought`} />
                  </TableCell>
                ))}
              </PlanRow>
              <PlanRow label="Short description">
                {drafts.map((d, i) => (
                  <TableCell key={i}>
                    <Input value={d.tagline} onChange={(e) => edit(i, { tagline: e.target.value })} aria-label={`${d.name}: short description`} className="h-8" maxLength={160} />
                  </TableCell>
                ))}
              </PlanRow>
            </TableBody>
          </Table>
        </div>
        <div className="mt-6 space-y-2 text-xs text-muted-foreground">
          <p>New prices are for new purchases: companies already on a plan keep the price they bought it at. A module you add reaches them straight away.</p>
          {losing.map((d) => (
            <label key={d.id} className="flex items-center gap-2 text-sm text-foreground">
              <Checkbox checked={d.takeAway} onCheckedChange={(v) => edit(drafts.indexOf(d), { takeAway: v === true })} />
              Also take the removed modules away from the {d.companies} compan{d.companies === 1 ? "y" : "ies"} already on {d.name}
            </label>
          ))}
        </div>
      </FormCard>

      <FormCard
        title="Payments"
        icon={CreditCard}
        actions={
          <Button size="sm" onClick={savePay} disabled={busy !== null}>
            {busy === "pay" ? <Spinner /> : <Save />} Save payments
          </Button>
        }
      >
        <FormGrid>
          <FormField label="How seats are sold" htmlFor="pp-mode" span="md" description={pay.seatMode === "bands" ? "26 employees buy the 26–50 band." : "26 employees pay for 26."}>
            <SelectField
              id="pp-mode"
              value={pay.seatMode}
              onValueChange={(v) => setP("seatMode", v as PaymentSettings["seatMode"])}
              options={[
                { value: "bands", label: "In bands (25, 50, 100 …)" },
                { value: "exact", label: "Exact number of employees" },
              ]}
            />
          </FormField>
          {pay.seatMode === "bands" && (
            <FormField label="Band sizes" htmlFor="pp-bands" span="md" description="The most employees in each band, smallest first. Bigger teams pay for their exact number.">
              <Input id="pp-bands" value={bands} onChange={(e) => setBands(e.target.value)} placeholder="25, 50, 100, 200, 500" />
            </FormField>
          )}
          <FormField label="Free trial (days)" htmlFor="pp-trial">
            <Input id="pp-trial" {...num("trialDays")} />
          </FormField>
          <FormField label="Trial employees" htmlFor="pp-tseats" description="The most a trial can add.">
            <Input id="pp-tseats" {...num("trialSeats")} />
          </FormField>
          <FormField label="Grace days" htmlFor="pp-grace" description="The app stays open this long after a failed payment.">
            <Input id="pp-grace" {...num("graceDays")} />
          </FormField>
          <FormField label="A year costs (months)" htmlFor="pp-year" description="10 = two months free. 0 = no yearly plan.">
            <Input id="pp-year" {...num("annualMonths")} />
          </FormField>
          {pay.gstEnabled && (
            <FormField label="GST %" htmlFor="pp-gst">
              <Input id="pp-gst" {...num("gstPercent")} />
            </FormField>
          )}
        </FormGrid>
        <div className="mt-4 flex flex-col gap-3 text-sm">
          <label className="flex items-center gap-2">
            <Switch checked={pay.gstEnabled} onCheckedChange={(v) => setP("gstEnabled", v)} /> Add GST to new purchases
            <span className="text-xs text-muted-foreground">Only once your business is GST-registered</span>
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={pay.paymentsEnabled} onCheckedChange={(v) => setP("paymentsEnabled", v)} /> Take new payments online
            <span className="text-xs text-muted-foreground">Off: running plans still renew</span>
          </label>
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            Razorpay:
            <StatusBadge tone={data.razorpay.mode === "live" ? "success" : data.razorpay.mode === "test" ? "warning" : "danger"} className="normal-case">
              {data.razorpay.mode === "live" ? "Live" : data.razorpay.mode === "test" ? "Test mode" : "No keys"}
            </StatusBadge>
            <StatusBadge tone={data.razorpay.webhook ? "success" : "warning"} className="normal-case">
              {data.razorpay.webhook ? "Webhook secret set" : "No webhook secret"}
            </StatusBadge>
            Keys are set on the server, not here.
          </p>
        </div>
      </FormCard>

      <FormCard title="Latest purchases" icon={Wallet}>
        {data.recent.length === 0 ? (
          <EmptyState icon={Wallet} title="No purchases yet" />
        ) : (
          <div className="-m-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Company</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Paid then</TableHead>
                  <TableHead className="text-right">Each cycle</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recent.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.company}</TableCell>
                    <TableCell>
                      {c.plan} · {c.seats}
                    </TableCell>
                    <TableCell>{KIND[c.kind]}</TableCell>
                    <TableCell className="text-right tabular-nums">{inr(c.amount)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {inr(c.cycle_amount)}/{c.interval}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={STATUS[c.status].tone} className="normal-case">
                        {STATUS[c.status].label}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{c.paid_at ? fmtDateTime(c.paid_at) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </FormCard>
    </div>
  );
}

function PlanRow({ label, hint, badge, children }: { label: string; hint?: string; badge?: string; children: React.ReactNode }) {
  return (
    <TableRow>
      <TableCell className="sticky left-0 z-10 max-w-56 bg-card whitespace-normal">
        <span className="text-sm font-medium">{label}</span>
        {badge && (
          <Badge variant="outline" className="ml-2">
            {badge}
          </Badge>
        )}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </TableCell>
      {children}
    </TableRow>
  );
}

function NumCell({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  return (
    <TableCell>
      <Input type="number" min={0} step="any" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder={placeholder} className="h-8 text-center" />
    </TableCell>
  );
}

// Paid, but the plan had changed in between: refund it in Razorpay, then tick it off here
function ReviewRow({ c, onDone }: { c: PlatformCheckout; onDone: (d: PlansResponse) => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <li className="flex flex-col gap-2 px-3 py-2.5 text-sm lg:flex-row lg:items-center">
      <span className="min-w-0 flex-1">
        <span className="font-medium">{c.company}</span> · {c.plan}, {c.seats} employees · {inr(c.amount)}
        <span className="block text-xs text-muted-foreground">
          {c.note} {c.payment_id && `Payment ${c.payment_id}`}
        </span>
      </span>
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you did, e.g. refunded" aria-label={`Note for ${c.company}`} className="h-8 lg:w-56" maxLength={300} />
      <Button
        size="sm"
        variant="outline"
        disabled={busy || note.trim().length < 3}
        onClick={async () => {
          setBusy(true);
          const r = await run(() => platformPlansService.close(c.id, note.trim()), { success: "Ticked off" });
          setBusy(false);
          if (r.ok) onDone(r.data);
        }}
      >
        Dealt with
      </Button>
    </li>
  );
}
