// Super Admin: plans (price and which modules each has), payment settings, and payments that need a person
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "../../config/db.js";
import { MODULES } from "../../config/modules.js";
import { env } from "../../config/env.js";
import { billingCheckouts, companies, plans, subscriptions } from "../../db/schema.js";
import { audit } from "../../utils/audit.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../utils/httpErrors.js";
import { stamp } from "../../utils/stamp.js";
import { clearAccessCache } from "../pages/access.service.js";
import type { PaymentSettingsInput, PlanInput } from "./platformPlans.schema.js";
import { getPlatformSettings, savePlatformSettings } from "./platformSettings.service.js";

export async function listPlans() {
  const [rows, { settings }, review, recent] = await Promise.all([
    db
      .select({
        id: plans.id,
        key: plans.key,
        name: plans.name,
        tagline: plans.tagline,
        rate: sql<number>`${plans.rate}::float`,
        min_amount: sql<number>`${plans.min_amount}::float`,
        included_seats: plans.included_seats,
        band_prices: plans.band_prices,
        modules: plans.modules,
        is_popular: plans.is_popular,
        is_active: plans.is_active,
        updated_at: plans.updated_at,
        companies: sql<number>`(select count(*)::int from subscriptions s where s.plan_id = "plans"."id")`,
      })
      .from(plans)
      .orderBy(asc(plans.sort_order), asc(plans.id)),
    getPlatformSettings(),
    checkouts(inArray(billingCheckouts.status, ["review"])),
    checkouts(ne(billingCheckouts.status, "pending")),
  ]);
  return {
    plans: rows,
    modules: MODULES.map(({ key, name, description, beta }) => ({ key, name, description, beta: Boolean(beta) })),
    payments: settings,
    // What's set up on the server (never the keys themselves)
    razorpay: { mode: !env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET ? "missing" : env.RAZORPAY_KEY_ID.startsWith("rzp_live_") ? "live" : "test", webhook: Boolean(env.RAZORPAY_WEBHOOK_SECRET) },
    review,
    recent,
  };
}

function checkouts(where: ReturnType<typeof inArray>) {
  return db
    .select({
      id: billingCheckouts.id,
      company_id: billingCheckouts.company_id,
      company: companies.name,
      kind: billingCheckouts.kind,
      plan: plans.name,
      seats: billingCheckouts.seats,
      interval: billingCheckouts.billing_interval,
      amount: sql<number>`((${billingCheckouts.now_base} + ${billingCheckouts.now_gst}) / 100.0)::float`,
      cycle_amount: sql<number>`((${billingCheckouts.cycle_base} + ${billingCheckouts.cycle_gst}) / 100.0)::float`,
      status: billingCheckouts.status,
      payment_id: billingCheckouts.razorpay_payment_id,
      note: billingCheckouts.note,
      paid_at: billingCheckouts.paid_at,
    })
    .from(billingCheckouts)
    .innerJoin(companies, eq(companies.id, billingCheckouts.company_id))
    .innerJoin(plans, eq(plans.id, billingCheckouts.plan_id))
    .where(where)
    .orderBy(desc(billingCheckouts.id))
    .limit(25);
}

export async function savePlan(actor: Express.AuthUser, id: number | null, input: PlanInput) {
  const values = {
    name: input.name,
    tagline: input.tagline,
    rate: String(input.rate),
    min_amount: String(input.minAmount),
    included_seats: input.includedSeats,
    band_prices: input.bandPrices,
    modules: input.modules,
    is_popular: input.isPopular,
    is_active: input.isActive,
  };
  const [clash] = await db
    .select({ id: plans.id })
    .from(plans)
    .where(and(sql`lower(${plans.name}) = lower(${input.name})`, id ? ne(plans.id, id) : undefined));
  if (clash) throw new ConflictError("Another plan has this name");
  let added: string[] = [];
  let removed: string[] = [];
  const planId = await db.transaction(async (tx) => {
    // One plan is marked "Most popular" at a time
    if (input.isPopular) await tx.update(plans).set({ is_popular: false }).where(id ? ne(plans.id, id) : undefined);
    if (!id) {
      const base = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "plan";
      const [{ n }] = (await tx.select({ n: sql<number>`coalesce(max(${plans.sort_order}), 0)::int` }).from(plans)) as [{ n: number }];
      const [made] = await tx.insert(plans).values({ ...values, key: `${base}-${Date.now().toString(36)}`, sort_order: n + 1, ...stamp.created(actor) }).returning({ id: plans.id });
      return made!.id;
    }
    const [before] = await tx.select({ modules: plans.modules }).from(plans).where(eq(plans.id, id)).for("update");
    if (!before) throw new NotFoundError("Plan not found");
    added = input.modules.filter((m) => !before.modules.includes(m));
    removed = before.modules.filter((m) => !input.modules.includes(m));
    await tx.update(plans).set({ ...values, ...stamp.updated(actor) }).where(eq(plans.id, id));
    // Companies on the plan: price stays as they bought it; added modules reach them, removed ones only if asked
    const on = await tx.select({ id: subscriptions.id, modules: subscriptions.plan_modules }).from(subscriptions).where(eq(subscriptions.plan_id, id)).for("update");
    for (const s of on) {
      const next = new Set([...(s.modules ?? []), ...added]);
      if (input.removeFromExisting) for (const m of s.modules ?? []) if (!input.modules.includes(m)) next.delete(m);
      await tx.update(subscriptions).set({ plan_modules: [...next] }).where(eq(subscriptions.id, s.id));
    }
    return id;
  });
  clearAccessCache();
  const name = (k: string) => MODULES.find((m) => m.key === k)?.name ?? k;
  const moves = [added.length && `added ${added.map(name).join(", ")}`, removed.length && `removed ${removed.map(name).join(", ")}${input.removeFromExisting ? " (for existing companies too)" : ""}`].filter(Boolean).join("; ");
  audit(actor, { action: id ? "plan.updated" : "plan.created", target: ["plan", planId], summary: `${id ? "Changed" : "Added"} the plan ${input.name}: ₹${input.rate}/employee, minimum ₹${input.minAmount}${moves ? ` — ${moves}` : ""}` });
  return listPlans();
}

export async function savePayments(actor: Express.AuthUser, input: PaymentSettingsInput) {
  const { settings } = await getPlatformSettings();
  await savePlatformSettings(actor, { ...settings, ...input });
  return listPlans();
}

export async function closeCheckout(actor: Express.AuthUser, id: number, note: string) {
  const [c] = await db
    .update(billingCheckouts)
    .set({ status: "closed", note })
    .where(and(eq(billingCheckouts.id, id), eq(billingCheckouts.status, "review")))
    .returning({ company_id: billingCheckouts.company_id });
  if (!c) throw new BadRequestError("This payment has already been dealt with");
  audit(actor, { companyId: c.company_id, action: "billing.review_closed", target: ["company", c.company_id], summary: `Dealt with a payment: ${note}` });
  return listPlans();
}
