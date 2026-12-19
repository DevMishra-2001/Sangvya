import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db, type Database, type Transaction } from "../../config/db.js";
import { env } from "../../config/env.js";
import { MODULES } from "../../config/modules.js";
import { getRazorpay } from "../../config/razorpay.js";
import { billingCheckouts, invoices, plans, subscriptions, webhookEvents } from "../../db/schema.js";
import { BadRequestError } from "../../utils/httpErrors.js";
import { accessOf } from "../../utils/subscriptionAccess.js";
import { countEmployees } from "../employees/employees.service.js";
import { platform } from "../platform/platformSettings.service.js";
import { companyOf, getSubscription, razorpayPlan, reconcile } from "./checkout.service.js";
import { chargeFor } from "./pricing.js";
import { seatLimit } from "./seats.service.js";

type Subscription = typeof subscriptions.$inferSelect;

// ---- Subscription rows ----

// Called once, right after a company signs up — starts them on a free trial.
export async function createTrialSubscription(companyId: number, trialDays: number, executor: Database | Transaction = db) {
  const [sub] = await executor
    .insert(subscriptions)
    .values({ company_id: companyId, status: "trial", trial_ends_at: sql`now() + make_interval(days => ${trialDays})` })
    .returning();
  return sub;
}

async function findSubscription(companyId: number): Promise<Subscription | undefined> {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.company_id, companyId));
  return sub;
}

// Called after any employee is added or removed. Only companies from before plans are billed by headcount: their
// Razorpay subscription gets the new amount for its next charge (cards only: Razorpay refuses it for UPI).
export async function syncSubscriptionQuantity(companyId: number) {
  const current = await findSubscription(companyId);
  if (!current) return null; // no subscription row (shouldn't happen post-signup, but don't crash)
  const employees = await countEmployees(companyId);
  // On a plan the bill follows the seats bought, not the headcount
  if (current.plan_id || current.status === "trial") {
    await db.update(subscriptions).set({ quantity: employees, updated_at: new Date() }).where(eq(subscriptions.company_id, companyId));
    return current;
  }
  const charge = chargeFor(current, employees);
  const [sub] = await db
    .update(subscriptions)
    .set({ quantity: employees, monthly_amount: String(charge.amount), updated_at: sql`now()` })
    .where(eq(subscriptions.company_id, companyId))
    .returning();

  if (sub?.razorpay_subscription_id && sub.status === "active" && charge.amount > 0) {
    try {
      const planId = await razorpayPlan(Math.round(charge.unitPrice * 100), "month");
      if (planId !== sub.razorpay_plan_id || charge.quantity !== sub.razorpay_quantity) {
        await getRazorpay().subscriptions.update(sub.razorpay_subscription_id, {
          ...(planId !== sub.razorpay_plan_id ? { plan_id: planId } : {}),
          quantity: charge.quantity,
          schedule_change_at: "cycle_end", // avoid surprise mid-cycle charges
        });
        // Saved only once Razorpay has it, so a failed change is tried again next time
        await db.update(subscriptions).set({ razorpay_plan_id: planId, razorpay_quantity: charge.quantity }).where(eq(subscriptions.company_id, companyId));
      }
    } catch (err) {
      // Don't fail the employee create/delete because Razorpay had a hiccup —
      // log it so it can be reconciled manually.
      const e = err as { error?: unknown; message?: string };
      console.error(`Failed to sync Razorpay plan for company ${companyId}:`, e.error || e.message);
    }
  }
  return sub;
}

// ---- Billing page ----

const lastSync = new Map<number, number>();
// Asks Razorpay what's true, at most once a minute per company; the page still opens if Razorpay is down
async function refreshFromRazorpay(companyId: number) {
  if (Date.now() - (lastSync.get(companyId) ?? 0) < 60_000) return;
  lastSync.set(companyId, Date.now());
  try {
    await reconcile(companyId);
  } catch (err) {
    const e = err as { error?: unknown; message?: string };
    console.error(`Couldn't sync billing for company ${companyId}:`, e.error ?? e.message);
  }
}

export async function getBillingStatus(companyId: number) {
  const before = await getSubscription(companyId);
  if (before.razorpay_subscription_id || before.next_checkout_id) await refreshFromRazorpay(companyId);
  const [sub, employeeCount, available] = await Promise.all([getSubscription(companyId), countEmployees(companyId), db.select().from(plans).orderBy(asc(plans.sort_order), asc(plans.id))]);
  const s = platform();
  const charge = chargeFor(sub, employeeCount);
  const current = available.find((p) => p.id === sub.plan_id);
  const [next] = sub.next_checkout_id ? await db.select().from(billingCheckouts).where(eq(billingCheckouts.id, sub.next_checkout_id)) : [];
  const now = Date.now();
  // What's on offer. The company's own plan shows the price it was bought at
  const offer = available
    .filter((p) => p.is_active || p.id === sub.plan_id)
    .map((p) => ({
      id: p.id,
      name: p.name,
      tagline: p.tagline,
      rate: Number(p.id === sub.plan_id ? sub.price_per_employee : p.rate),
      min: Number(p.id === sub.plan_id ? sub.min_monthly : p.min_amount),
      includedSeats: p.id === sub.plan_id ? sub.included_seats : p.included_seats,
      bandPrices: p.id === sub.plan_id ? sub.band_prices : p.band_prices,
      isPopular: p.is_popular,
      modules: MODULES.filter((m) => (p.id === sub.plan_id ? (sub.plan_modules ?? []) : p.modules).includes(m.key)).map((m) => m.name),
    }));
  return {
    status: sub.status,
    access: accessOf(sub, s.graceDays),
    employeeCount,
    seatLimit: seatLimit(sub),
    trialDaysLeft: sub.trial_ends_at ? Math.max(0, Math.ceil((sub.trial_ends_at.getTime() - now) / 86_400_000)) : 0,
    isTrialExpired: sub.status === "trial" && Boolean(sub.trial_ends_at) && sub.trial_ends_at!.getTime() < now,
    periodStart: sub.current_period_start,
    periodEnd: sub.current_period_end,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    discountPercent: sub.discount_percent,
    // Paid by bank transfer (set by the Super Admin): nothing renews by itself
    autoRenews: Boolean(sub.razorpay_subscription_id) && !sub.cancel_at_period_end,
    plan: current ? { id: current.id, name: current.name, seats: sub.paid_seats, interval: sub.billing_interval, rate: Number(sub.price_per_employee), amount: (sub.cycle_base_paise ?? 0) / 100 } : null,
    // Companies from before plans: what they pay now
    legacy: !sub.plan_id && sub.status !== "trial" ? { monthlyAmount: charge.amount } : null,
    next: next ? { planId: next.plan_id, planName: available.find((p) => p.id === next.plan_id)?.name ?? "", seats: next.seats, interval: next.billing_interval, amount: next.cycle_base / 100, gst: next.cycle_gst / 100, startsAt: next.starts_at, isChange: next.kind === "later" } : null,
    plans: offer,
    annualMonths: s.annualMonths,
    seatMode: s.seatMode,
    seatBands: s.seatBands,
    gstPercent: s.gstEnabled ? s.gstPercent : 0,
    paymentsEnabled: s.paymentsEnabled,
  };
}

// A paid charge into Billing history, once (the webhook and the Razorpay sync can both see it)
async function recordInvoice(companyId: number, sub: Subscription, inv: { paymentId: string; invoiceId: string | null; subscriptionId: string; paise: number; units: number; at: Date }) {
  const match = inv.invoiceId ? or(eq(invoices.razorpay_payment_id, inv.paymentId), eq(invoices.razorpay_invoice_id, inv.invoiceId)) : eq(invoices.razorpay_payment_id, inv.paymentId);
  const [seen] = await db.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.company_id, companyId), match));
  if (seen) return;
  // Which purchase it belongs to: the extra seats paid that day, or a normal cycle
  const [c] = await db
    .select({ c: billingCheckouts, plan: plans.name })
    .from(billingCheckouts)
    .innerJoin(plans, eq(plans.id, billingCheckouts.plan_id))
    .where(eq(billingCheckouts.razorpay_subscription_id, inv.subscriptionId));
  const upgrade = c?.c.kind === "upgrade" && inv.paise === c.c.now_base + c.c.now_gst;
  await db.insert(invoices).values({
    company_id: companyId,
    razorpay_payment_id: inv.paymentId,
    razorpay_invoice_id: inv.invoiceId,
    amount: String(inv.paise / 100),
    gst_amount: c ? String((upgrade ? c.c.now_gst : c.c.cycle_gst) / 100) : null,
    description: c ? `${c.plan} · ${c.c.seats} employees${upgrade ? " · upgrade, days left" : c.c.billing_interval === "year" ? " · 1 year" : ""}` : null,
    employee_count: c ? c.c.seats : inv.units > 1 ? inv.units : sub.quantity,
    status: "paid",
    billing_month: inv.at.getMonth() + 1,
    billing_year: inv.at.getFullYear(),
    created_at: inv.at,
  });
}

interface RzpInvoice {
  id: string;
  status: string;
  payment_id?: string | null;
  amount_paid?: number | null;
  amount?: number | null;
  paid_at?: number | null;
  billing_start?: number | null;
  line_items?: { quantity?: number }[];
}

// Paid invoices of every Razorpay subscription this company has had (works without the webhook, e.g. locally)
async function syncInvoicesFromRazorpay(companyId: number) {
  const sub = await getSubscription(companyId);
  const mine = await db
    .select({ id: billingCheckouts.razorpay_subscription_id })
    .from(billingCheckouts)
    .where(and(eq(billingCheckouts.company_id, companyId), inArray(billingCheckouts.status, ["paid", "review", "closed"])))
    .orderBy(desc(billingCheckouts.id))
    .limit(6);
  const ids = new Set([sub.razorpay_subscription_id, ...mine.map((m) => m.id)].filter((x): x is string => Boolean(x)));
  for (const id of ids) {
    try {
      const list = (await getRazorpay().invoices.all({ subscription_id: id, count: 50 } as never)) as unknown as { items: RzpInvoice[] };
      for (const inv of list.items) {
        if (inv.status !== "paid" || !inv.payment_id) continue;
        await recordInvoice(companyId, sub, {
          paymentId: inv.payment_id,
          invoiceId: inv.id,
          subscriptionId: id,
          paise: Number(inv.amount_paid ?? inv.amount ?? 0),
          units: inv.line_items?.[0]?.quantity ?? 1,
          at: new Date((inv.paid_at ?? inv.billing_start ?? Date.now() / 1000) * 1000),
        });
      }
    } catch (err) {
      const e = err as { error?: unknown; message?: string };
      console.error(`Couldn't read Razorpay invoices for company ${companyId}:`, e.error || e.message); // show what we have
    }
  }
}

export async function listInvoices(companyId: number) {
  await syncInvoicesFromRazorpay(companyId);
  const rows = await db.select().from(invoices).where(eq(invoices.company_id, companyId)).orderBy(desc(invoices.created_at));
  return { invoices: rows };
}

// ---- Webhook ----

function verifySignature(rawBody: Buffer, signature: string | undefined) {
  if (!env.RAZORPAY_WEBHOOK_SECRET || !signature) return false;
  const expected = crypto.createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest("hex");
  // timingSafeEqual needs equal-length buffers, so bail out early on mismatch
  if (expected.length !== signature.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

interface RazorpayEvent {
  event: string;
  payload?: { subscription?: { entity?: { id: string } }; payment?: { entity?: { id: string } } };
}

// Razorpay calls this directly, so there's no logged-in user. An event only says "look at this subscription
// again": what's applied always comes from asking Razorpay, so late, repeated or reordered events are harmless.
// eventId = the x-razorpay-event-id header. The route uses express.raw(): the signature needs the exact bytes.
export async function handleWebhook(rawBody: Buffer, signature: string | undefined, eventId: string | undefined) {
  if (!Buffer.isBuffer(rawBody) || !verifySignature(rawBody, signature)) {
    throw new BadRequestError("Invalid webhook signature");
  }
  const event = JSON.parse(rawBody.toString("utf8")) as RazorpayEvent;
  if (eventId) {
    const [seen] = await db.select({ id: webhookEvents.id }).from(webhookEvents).where(eq(webhookEvents.razorpay_event_id, eventId));
    if (seen) return { received: true, duplicate: true };
  }
  const id = event.payload?.subscription?.entity?.id;
  const companyId = id ? await companyOf(id) : null;
  if (companyId) {
    await reconcile(companyId); // an error here answers 500, so Razorpay sends the event again
    if (event.event === "subscription.charged") await syncInvoicesFromRazorpay(companyId);
  }
  // Saved only once it's handled
  await db.insert(webhookEvents).values({ razorpay_event_id: eventId ?? null, event_type: event.event, payload: event }).onConflictDoNothing({ target: webhookEvents.razorpay_event_id });
  return { received: true };
}
