// Buying a plan or more seats: quote → Razorpay checkout → settle.
// Razorpay can't change a UPI / e-mandate subscription, so every change is a NEW subscription: an upgrade collects
// the difference for the days left as its upfront amount and starts charging when the current cycle ends; the old
// subscription is stopped only after the new one is approved.
import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../config/db.js";
import { env } from "../../config/env.js";
import { getRazorpay } from "../../config/razorpay.js";
import { billingCheckouts, billingPlans, companies, companyModules, plans, subscriptions, type BillingInterval, type CheckoutKind, type PendingCancel } from "../../db/schema.js";
import { audit } from "../../utils/audit.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../utils/httpErrors.js";
import { accessOf, forgetSubscriptionAccess } from "../../utils/subscriptionAccess.js";
import { clearAccessCache } from "../pages/access.service.js";
import { platform } from "../platform/platformSettings.service.js";
import type { CheckoutInput } from "./billing.schema.js";
import { billedSeats, cycleDays, cyclePaise, gstPaise, prorate, rupees, type PlanPrice, type SeatRule } from "./planPricing.js";
import { seatsUsed } from "./seats.service.js";

type Sub = typeof subscriptions.$inferSelect;
type Plan = typeof plans.$inferSelect;
export type Checkout = typeof billingCheckouts.$inferSelect;

// The parts of Razorpay's objects used here (its own types miss some)
interface RzpSubscription {
  id: string;
  status: "created" | "authenticated" | "active" | "pending" | "halted" | "cancelled" | "completed" | "expired" | "paused";
  current_start: number | null;
  current_end: number | null;
}
const UPI_MAX_PAISE = 15_000_00; // Razorpay's limit for one UPI subscription payment
const PAYMENT_OK = new Set(["captured", "authorized"]);
const date = (unix: number | null | undefined) => (unix ? new Date(unix * 1000) : null);
const keyMode = () => (env.RAZORPAY_KEY_ID?.startsWith("rzp_live_") ? "live" : "test");
export const fetchSubscription = async (id: string) => (await getRazorpay().subscriptions.fetch(id)) as unknown as RzpSubscription;

export async function getSubscription(companyId: number) {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.company_id, companyId));
  if (!sub) throw new NotFoundError("No subscription record found for this company");
  return sub;
}

// The Razorpay plan for an amount — made once, then reused. Yearly ones are kept apart by a "y" key
export async function razorpayPlan(amountPaise: number, interval: BillingInterval) {
  const mode = interval === "year" ? `${keyMode()[0]}y` : keyMode(); // test | live | ty | ly
  const where = and(eq(billingPlans.key_mode, mode), eq(billingPlans.amount_paise, amountPaise));
  const [hit] = await db.select().from(billingPlans).where(where);
  if (hit) return hit.razorpay_plan_id;
  const made = await getRazorpay().plans.create({
    period: interval === "year" ? "yearly" : "monthly",
    interval: 1,
    item: { name: `Workkind ${rupees(amountPaise)} a ${interval}`, amount: amountPaise, currency: "INR", description: "Workkind subscription" },
  });
  await db.insert(billingPlans).values({ key_mode: mode, amount_paise: amountPaise, razorpay_plan_id: made.id }).onConflictDoNothing();
  const [saved] = await db.select().from(billingPlans).where(where);
  return saved!.razorpay_plan_id;
}

// ---- Quote ----

const priceOf = (plan: Plan, sub: Sub, interval: BillingInterval): PlanPrice =>
  // Staying on the same plan keeps the price it was bought at
  plan.id === sub.plan_id
    ? { rate: Number(sub.price_per_employee), min: Number(sub.min_monthly), includedSeats: sub.included_seats, bandPrices: sub.band_prices, interval, annualMonths: sub.annual_months, discountPercent: sub.discount_percent }
    : { rate: Number(plan.rate), min: Number(plan.min_amount), includedSeats: plan.included_seats, bandPrices: plan.band_prices, interval, annualMonths: platform().annualMonths || 12, discountPercent: sub.discount_percent };

export async function quote(companyId: number, input: CheckoutInput, now = new Date()) {
  const s = platform();
  const [sub, [plan], used] = await Promise.all([getSubscription(companyId), db.select().from(plans).where(eq(plans.id, input.planId)), seatsUsed(companyId)]);
  if (!plan || (!plan.is_active && plan.id !== sub.plan_id)) throw new BadRequestError("Pick one of the available plans");
  if (input.interval === "year" && !s.annualMonths && sub.billing_interval !== "year") throw new BadRequestError("Yearly billing isn't available");
  const price = priceOf(plan, sub, input.interval);
  const rule: SeatRule = { mode: s.seatMode, bands: s.seatBands };
  // The seats they already have stay as they are, even if the bands have changed since
  const seats = plan.id === sub.plan_id && input.seats === sub.paid_seats ? input.seats : billedSeats(price, input.seats, rule);
  if (seats < used) throw new BadRequestError(`You have ${used} employees, so choose at least ${used} seats`);

  const cycleBase = cyclePaise(price, seats, rule);
  const end = sub.current_period_end;
  // A cycle that's still running and paid for
  const running = sub.status === "active" && Boolean(end) && end!.getTime() > now.getTime();
  if (running && end!.getTime() - now.getTime() < 3_600_000) throw new BadRequestError("Your plan renews within the hour. Please try again after that.");
  const start = sub.current_period_start ?? (end ? new Date(end.getTime() - 30 * 86_400_000) : now);
  const days = running ? cycleDays(start, end!, now) : null;

  let kind: CheckoutKind;
  let nowBase = 0;
  if (!running) {
    kind = "start";
    nowBase = cycleBase;
  } else {
    const paid = sub.cycle_base_paise ?? 0;
    const bigger = sub.plan_id !== null && input.interval === sub.billing_interval && cycleBase > paid && Number(price.rate) >= Number(sub.price_per_employee);
    const same = cycleBase === paid && plan.id === sub.plan_id && seats === sub.paid_seats && input.interval === sub.billing_interval;
    if (same && !sub.next_checkout_id && !sub.cancel_at_period_end && sub.razorpay_subscription_id) throw new ConflictError("That's the plan you already have");
    kind = bigger ? "upgrade" : "later";
    // Prices are per cycle. A plan given by hand can run for several months: count those in 30-day months
    if (bigger) nowBase = prorate(cycleBase - paid, input.interval === "month" && days!.total > 31 ? { total: 30, left: days!.left } : days!);
  }
  const gst = s.gstEnabled ? s.gstPercent : 0;
  const nowGst = gstPaise(nowBase, gst);
  const cycleGst = gstPaise(cycleBase, gst);
  const total = (kind === "start" ? 0 : nowBase + nowGst) + cycleBase + cycleGst;
  return {
    kind,
    plan: { id: plan.id, name: plan.name },
    seats,
    seatsUsed: used,
    includedSeats: price.includedSeats,
    bandPrices: price.bandPrices,
    interval: input.interval,
    rate: price.rate,
    min: price.min,
    annualMonths: price.annualMonths,
    discountPercent: price.discountPercent,
    gstPercent: gst,
    now: { base: nowBase, gst: nowGst, total: nowBase + nowGst },
    cycle: { base: cycleBase, gst: cycleGst, total: cycleBase + cycleGst },
    days,
    startsAt: kind === "start" ? null : end,
    // UPI isn't offered by Razorpay above its limit
    upiAvailable: total < UPI_MAX_PAISE,
    replacesScheduled: sub.next_checkout_id !== null && kind !== "start",
    revision: sub.revision,
  };
}

// ---- Checkout ----

export async function createCheckout(companyId: number, actor: Express.AuthUser, input: CheckoutInput) {
  if (!platform().paymentsEnabled) throw new BadRequestError("Online payments are paused right now — please contact Workkind support");
  const q = await quote(companyId, input);
  const row = {
    company_id: companyId,
    kind: q.kind,
    plan_id: q.plan.id,
    seats: q.seats,
    billing_interval: q.interval,
    rate: String(q.rate),
    min_amount: String(q.min),
    included_seats: q.includedSeats,
    band_prices: q.bandPrices,
    annual_months: q.annualMonths,
    now_base: q.now.base,
    now_gst: q.now.gst,
    cycle_base: q.cycle.base,
    cycle_gst: q.cycle.gst,
    starts_at: q.startsAt,
    revision: q.revision,
    created_by: actor.id,
  };
  // A 100% discount: nothing to collect
  if (q.cycle.total === 0 && q.now.total === 0) {
    const [free] = await db.insert(billingCheckouts).values(row).returning();
    await apply(free!.id, null, null);
    return { free: true as const, checkoutId: free!.id, razorpayKeyId: null, razorpaySubscriptionId: null, quote: q };
  }
  const razorpay = getRazorpay();
  const planId = await razorpayPlan(q.cycle.total, q.interval);
  const [checkout] = await db.insert(billingCheckouts).values(row).returning();
  const unix = (d: Date) => Math.floor(d.getTime() / 1000);
  const tomorrow = Date.now() + 24 * 3_600_000;
  const created = (await razorpay.subscriptions.create({
    plan_id: planId,
    quantity: 1,
    customer_notify: 1,
    total_count: q.interval === "year" ? 10 : 120, // ten years, i.e. until cancelled
    expire_by: unix(new Date(q.startsAt ? Math.min(tomorrow, q.startsAt.getTime()) : tomorrow)),
    ...(q.startsAt ? { start_at: unix(q.startsAt) } : {}),
    ...(q.kind === "upgrade" && q.now.total > 0 ? { addons: [{ item: { name: `${q.plan.name} · ${q.seats} employees, ${q.days!.left} days`, amount: q.now.total, currency: "INR" } }] } : {}),
    notes: { companyId: String(companyId), checkoutId: String(checkout!.id) },
  } as never)) as unknown as RzpSubscription;
  await db.update(billingCheckouts).set({ razorpay_subscription_id: created.id }).where(eq(billingCheckouts.id, checkout!.id));
  return { free: false as const, checkoutId: checkout!.id, razorpayKeyId: env.RAZORPAY_KEY_ID!, razorpaySubscriptionId: created.id, quote: q };
}

// ---- Settle: has Razorpay really taken the money / approval? Then give what was bought, once ----

// The payment for what's due now: the one Checkout reported, or a paid invoice of the new subscription
async function paymentFor(c: Checkout, paymentId: string | null) {
  const due = c.now_base + c.now_gst;
  if (paymentId) {
    const p = (await getRazorpay().payments.fetch(paymentId)) as unknown as { status: string; amount: number; currency: string };
    if (PAYMENT_OK.has(p.status) && p.currency === "INR" && Number(p.amount) === due) return paymentId;
  }
  const list = (await getRazorpay().invoices.all({ subscription_id: c.razorpay_subscription_id!, count: 10 } as never)) as unknown as { items: { status: string; payment_id?: string | null; amount_paid?: number | null }[] };
  return list.items.find((i) => i.status === "paid" && i.payment_id && Number(i.amount_paid) === due)?.payment_id ?? null;
}

// Returns false when it isn't paid yet
export async function settle(c: Checkout, paymentId: string | null = null): Promise<boolean> {
  if (c.status !== "pending" || !c.razorpay_subscription_id) return c.status === "paid";
  const remote = await fetchSubscription(c.razorpay_subscription_id);
  if (["cancelled", "expired"].includes(remote.status)) {
    await db.update(billingCheckouts).set({ status: "expired" }).where(and(eq(billingCheckouts.id, c.id), eq(billingCheckouts.status, "pending")));
    return false;
  }
  let payment = paymentId;
  if (c.now_base + c.now_gst > 0) {
    payment = await paymentFor(c, paymentId);
    if (!payment) return false;
  } else if (!["authenticated", "active"].includes(remote.status)) return false;
  await apply(c.id, remote, payment);
  return true;
}

const addCycle = (from: Date, interval: BillingInterval) => {
  const d = new Date(from);
  if (interval === "year") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
};

// What the subscription row looks like on this checkout's plan
export const planColumns = (c: Pick<Checkout, "plan_id" | "seats" | "billing_interval" | "rate" | "min_amount" | "included_seats" | "band_prices" | "annual_months" | "cycle_base">, plan: Plan) => ({
  plan_id: c.plan_id,
  plan_modules: plan.modules,
  paid_seats: c.seats,
  billing_interval: c.billing_interval,
  price_per_employee: c.rate,
  min_monthly: c.min_amount,
  included_seats: c.included_seats,
  band_prices: c.band_prices,
  annual_months: c.annual_months,
  cycle_base_paise: c.cycle_base,
  monthly_amount: String(Math.round(c.cycle_base / (c.billing_interval === "year" ? 12 : 1)) / 100), // for MRR, before GST
  pricing_mode: "per_employee" as const,
});

async function apply(checkoutId: number, remote: RzpSubscription | null, paymentId: string | null) {
  const outcome = await db.transaction(async (tx) => {
    const [c0] = await tx.select({ company_id: billingCheckouts.company_id }).from(billingCheckouts).where(eq(billingCheckouts.id, checkoutId));
    // Same order everywhere (subscription, then checkout) so two settles can't block each other
    const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.company_id, c0!.company_id)).for("update");
    const [c] = await tx.select().from(billingCheckouts).where(eq(billingCheckouts.id, checkoutId)).for("update");
    if (!sub || !c || c.status !== "pending") return null;
    const [plan] = await tx.select().from(plans).where(eq(plans.id, c.plan_id));
    const newSub = c.razorpay_subscription_id;

    // Something else was bought after this quote: never apply it on top. Stop its autopay and leave it for a refund.
    if (c.revision !== sub.revision) {
      const [done] = await tx
        .update(billingCheckouts)
        .set({ status: "review", razorpay_payment_id: paymentId, paid_at: new Date(), note: "Paid after the plan had already changed. Not applied: refund it in Razorpay.", cancels: newSub ? [{ id: newSub, atCycleEnd: false, done: false }] : [] })
        .where(eq(billingCheckouts.id, c.id))
        .returning();
      return { c: done!, plan: plan!, applied: false };
    }

    const cancels: PendingCancel[] = [];
    const stop = (id: string | null, atCycleEnd: boolean) => id && id !== newSub && cancels.push({ id, atCycleEnd, done: false });
    const common = { revision: sub.revision + 1, cancel_at_period_end: false, updated_at: new Date() };
    stop(sub.next_razorpay_subscription_id, false); // a change that hadn't started yet
    if (c.kind === "start") {
      stop(sub.razorpay_subscription_id, false);
      const from = date(remote?.current_start) ?? new Date();
      await tx
        .update(subscriptions)
        .set({
          ...common,
          ...planColumns(c, plan!),
          status: "active",
          current_period_start: from,
          current_period_end: newSub ? (date(remote?.current_end) ?? addCycle(from, c.billing_interval)) : null, // free: no end
          razorpay_subscription_id: newSub,
          next_checkout_id: null,
          next_razorpay_subscription_id: null,
        })
        .where(eq(subscriptions.id, sub.id));
    } else {
      // With a change already lined up (or a cancellation) the current one has been stopped before
      if (!sub.next_checkout_id && !sub.cancel_at_period_end) stop(sub.razorpay_subscription_id, true);
      await tx
        .update(subscriptions)
        .set({ ...common, ...(c.kind === "upgrade" ? planColumns(c, plan!) : {}), next_checkout_id: c.id, next_razorpay_subscription_id: newSub })
        .where(eq(subscriptions.id, sub.id));
    }
    // First plan: the trial's module switches go, so the plan decides. Later ones are the Super Admin's exceptions
    if (!sub.plan_id && c.kind === "start") await tx.delete(companyModules).where(eq(companyModules.company_id, sub.company_id));
    const [done] = await tx.update(billingCheckouts).set({ status: "paid", razorpay_payment_id: paymentId, paid_at: new Date(), cancels }).where(eq(billingCheckouts.id, c.id)).returning();
    return { c: done!, plan: plan!, applied: true };
  });
  if (!outcome) return;
  const { c, plan, applied } = outcome;
  billingChanged(c.company_id);
  const what = `${plan.name}, ${c.seats} employees, ${rupees(c.cycle_base)} a ${c.billing_interval}`;
  audit(null, {
    companyId: c.company_id,
    action: applied ? "billing.plan" : "billing.review",
    target: ["company", c.company_id],
    summary: !applied ? `Payment needs a refund: ${what}` : c.kind === "later" ? `Scheduled ${what}` : `${c.kind === "start" ? "Started" : "Upgraded to"} ${what}`,
  });
  await runCancels(c);
}

// A plan, its seats or its modules changed: every cached answer about this company is stale
export function billingChanged(companyId: number) {
  forgetSubscriptionAccess(companyId);
  clearAccessCache();
}

// Stops replaced Razorpay subscriptions. What fails stays open and the billing job tries again
export async function runCancels(c: Pick<Checkout, "id" | "cancels">) {
  if (!c.cancels.some((x) => !x.done)) return;
  const next: PendingCancel[] = [];
  for (const x of c.cancels) {
    if (x.done) next.push(x);
    else next.push({ ...x, done: await stopSubscription(x.id, x.atCycleEnd) });
  }
  await db.update(billingCheckouts).set({ cancels: next }).where(eq(billingCheckouts.id, c.id));
}

export async function stopSubscription(id: string, atCycleEnd: boolean): Promise<boolean> {
  try {
    await getRazorpay().subscriptions.cancel(id, atCycleEnd);
    return true;
  } catch (err) {
    // Already over (or already set to stop)? Then there's nothing left to do
    const remote = await fetchSubscription(id).catch(() => null);
    if (remote && ["cancelled", "completed", "expired"].includes(remote.status)) return true;
    const e = err as { error?: { description?: string }; message?: string };
    const why = e.error?.description ?? e.message ?? "";
    if (atCycleEnd && /already.*(cancel|scheduled)/i.test(why)) return true;
    console.error(`Couldn't cancel Razorpay subscription ${id}:`, why);
    return false;
  }
}

// ---- After Checkout ----

// Signature = HMAC(payment_id|subscription_id, key secret): proves Razorpay sent this payment for this subscription
export async function verifyCheckout(companyId: number, input: { paymentId: string; subscriptionId: string; signature: string }) {
  const [c] = await db.select().from(billingCheckouts).where(and(eq(billingCheckouts.company_id, companyId), eq(billingCheckouts.razorpay_subscription_id, input.subscriptionId)));
  if (!c) throw new BadRequestError("This payment isn't for your company's subscription");
  const expected = crypto.createHmac("sha256", env.RAZORPAY_KEY_SECRET ?? "").update(`${input.paymentId}|${input.subscriptionId}`).digest("hex");
  if (expected.length !== input.signature.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(input.signature))) {
    throw new BadRequestError("Payment couldn't be verified — if money was taken, it will show here once Razorpay confirms it");
  }
  await settle(c, input.paymentId);
  const [after] = await db.select({ status: billingCheckouts.status }).from(billingCheckouts).where(eq(billingCheckouts.id, c.id));
  return after!.status as "pending" | "paid" | "review";
}

// ---- Keeping in step with Razorpay (webhook, Billing page, and a job): always asks Razorpay what's true ----

export async function reconcile(companyId: number) {
  // Paid, but the browser closed before telling us
  const open = await db
    .select()
    .from(billingCheckouts)
    .where(and(eq(billingCheckouts.company_id, companyId), eq(billingCheckouts.status, "pending"), sql`${billingCheckouts.razorpay_subscription_id} is not null`, sql`${billingCheckouts.created_at} > now() - interval '3 days'`))
    .orderBy(asc(billingCheckouts.id));
  for (const c of open) await settle(c);

  const sub = await getSubscription(companyId);
  const over = !sub.current_period_end || sub.current_period_end.getTime() <= Date.now();
  if (sub.next_checkout_id) {
    const [next] = await db.select().from(billingCheckouts).where(eq(billingCheckouts.id, sub.next_checkout_id));
    if (next?.razorpay_subscription_id) {
      const remote = await fetchSubscription(next.razorpay_subscription_id);
      if (remote.status === "active" && remote.current_end && date(remote.current_start)!.getTime() >= (next.starts_at?.getTime() ?? 0) - 86_400_000) return promote(sub, next, remote);
      if (over && ["pending", "halted"].includes(remote.status)) await setStatus(sub, "past_due");
      // The new approval was withdrawn before it began
      if (["cancelled", "expired", "completed"].includes(remote.status)) {
        await db.update(subscriptions).set({ next_checkout_id: null, next_razorpay_subscription_id: null, cancel_at_period_end: true }).where(and(eq(subscriptions.id, sub.id), eq(subscriptions.next_checkout_id, next.id)));
        billingChanged(companyId);
      }
    } else if (next && over) await promote(sub, next, null);
    return;
  }
  if (!sub.razorpay_subscription_id) return;
  const remote = await fetchSubscription(sub.razorpay_subscription_id);
  if (remote.status === "active" && remote.current_end) {
    const end = date(remote.current_end)!;
    if (sub.status !== "active" || end.getTime() !== sub.current_period_end?.getTime()) {
      await db
        .update(subscriptions)
        .set({ status: "active", current_period_start: date(remote.current_start), current_period_end: end, updated_at: new Date() })
        .where(and(eq(subscriptions.id, sub.id), eq(subscriptions.razorpay_subscription_id, remote.id)));
      billingChanged(companyId);
    }
  } else if (["pending", "halted"].includes(remote.status)) await setStatus(sub, "past_due");
  else if (["cancelled", "completed", "expired"].includes(remote.status)) await setStatus(sub, "cancelled");
}

async function setStatus(sub: Sub, status: string) {
  if (sub.status === status) return;
  await db
    .update(subscriptions)
    .set({ status, updated_at: new Date() })
    .where(and(eq(subscriptions.id, sub.id), eq(subscriptions.revision, sub.revision)));
  billingChanged(sub.company_id);
}

// The scheduled plan's first cycle has begun
async function promote(sub: Sub, c: Checkout, remote: RzpSubscription | null) {
  const [plan] = await db.select().from(plans).where(eq(plans.id, c.plan_id));
  const from = date(remote?.current_start) ?? c.starts_at ?? new Date();
  await db
    .update(subscriptions)
    .set({
      ...planColumns(c, plan!),
      status: "active",
      current_period_start: from,
      current_period_end: remote ? (date(remote.current_end) ?? addCycle(from, c.billing_interval)) : null,
      razorpay_subscription_id: c.razorpay_subscription_id,
      next_checkout_id: null,
      next_razorpay_subscription_id: null,
      revision: sub.revision + 1,
      updated_at: new Date(),
    })
    .where(and(eq(subscriptions.id, sub.id), eq(subscriptions.next_checkout_id, c.id)));
  if (!sub.plan_id) await db.delete(companyModules).where(eq(companyModules.company_id, sub.company_id));
  billingChanged(sub.company_id);
}

// Which company a Razorpay subscription belongs to
export async function companyOf(razorpaySubscriptionId: string) {
  const [a] = await db.select({ id: billingCheckouts.company_id }).from(billingCheckouts).where(eq(billingCheckouts.razorpay_subscription_id, razorpaySubscriptionId));
  if (a) return a.id;
  const [b] = await db.select({ id: subscriptions.company_id }).from(subscriptions).where(eq(subscriptions.razorpay_subscription_id, razorpaySubscriptionId));
  return b?.id ?? null;
}

// Stop renewing: the paid time stays
export async function cancelRenewal(companyId: number, actor: Express.AuthUser) {
  const sub = await getSubscription(companyId);
  if (!accessOf(sub).usable || sub.status !== "active" || sub.cancel_at_period_end) throw new BadRequestError("There's no active subscription to cancel");
  if (sub.next_razorpay_subscription_id && !(await stopSubscription(sub.next_razorpay_subscription_id, false))) throw new BadRequestError("Razorpay didn't confirm the cancellation — please try again");
  if (sub.razorpay_subscription_id && !(await stopSubscription(sub.razorpay_subscription_id, true))) throw new BadRequestError("Razorpay didn't confirm the cancellation — please try again");
  await db
    .update(subscriptions)
    .set({ cancel_at_period_end: true, next_checkout_id: null, next_razorpay_subscription_id: null, revision: sub.revision + 1, updated_at: new Date() })
    .where(and(eq(subscriptions.id, sub.id), eq(subscriptions.revision, sub.revision)));
  billingChanged(companyId);
  const [company] = await db.select({ name: companies.name }).from(companies).where(eq(companies.id, companyId));
  audit(actor, { companyId, action: "billing.cancelled", target: ["company", companyId], summary: `${company?.name ?? "Company"} won't renew its plan` });
}

// The billing job: renewals, payments whose browser closed, and cancellations Razorpay hadn't confirmed
export async function syncBilling() {
  // Second lock against charging twice: a replaced (or cancelled) autopay was told to stop at the cycle's end;
  // in its last hours it's stopped outright. The company keeps its plan: that follows our own dates
  const ending = await db
    .select({ id: subscriptions.razorpay_subscription_id })
    .from(subscriptions)
    .where(and(sql`${subscriptions.razorpay_subscription_id} is not null`, sql`(${subscriptions.next_checkout_id} is not null or ${subscriptions.cancel_at_period_end})`, sql`${subscriptions.current_period_end} between now() and now() + interval '3 hours'`));
  for (const e of ending) await stopSubscription(e.id!, false);

  const { rows } = await db.execute<{ id: number }>(sql`
    select company_id as id from subscriptions
      where (razorpay_subscription_id is not null or next_checkout_id is not null) and status in ('active', 'past_due') and current_period_end < now()
    union
    select company_id from billing_checkouts where status = 'pending' and razorpay_subscription_id is not null and created_at between now() - interval '3 days' and now() - interval '3 minutes'`);
  let n = 0;
  for (const r of rows) {
    try {
      await reconcile(r.id);
      n++;
    } catch (err) {
      const e = err as { error?: unknown; message?: string };
      console.error(`Billing sync failed for company ${r.id}:`, e.error ?? e.message);
    }
  }
  const stuck = await db
    .select({ id: billingCheckouts.id, cancels: billingCheckouts.cancels })
    .from(billingCheckouts)
    .where(and(inArray(billingCheckouts.status, ["paid", "review"]), sql`${billingCheckouts.cancels} @> '[{"done":false}]'::jsonb`))
    .orderBy(desc(billingCheckouts.id))
    .limit(50);
  for (const c of stuck) await runCancels(c);
  return n;
}
