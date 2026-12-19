import { boolean, index, integer, jsonb, numeric, pgTable, smallint, unique, varchar } from "drizzle-orm/pg-core";
import { auditColumns, auditFks } from "../auditColumns.js";
import { createdAt, fk, id, timestamptz } from "../columns.js";
import { companies } from "./company.schema.js";

// ---- Plans (Basic / Standard / Pro …): price and modules, edited in Platform → Plans & payments ----
export const BILLING_INTERVALS = ["month", "year"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export type BandPrices = Record<string, number>;

export const plans = pgTable(
  "plans",
  {
    id: id(),
    key: varchar("key", { length: 30 }).notNull().unique("plans_key_key"),
    name: varchar("name", { length: 60 }).notNull(),
    tagline: varchar("tagline", { length: 160 }),
    rate: numeric("rate", { precision: 10, scale: 2 }).notNull(), // ₹ per employee a month
    min_amount: numeric("min_amount", { precision: 10, scale: 2 }).notNull().default("0"), // ₹ a month, covers included_seats
    included_seats: integer("included_seats").notNull().default(25), // least a company pays for
    // Own monthly price for a band, by its size: {"50": 1800}. A band not here costs its size × rate
    band_prices: jsonb("band_prices").$type<BandPrices>().notNull().default({}),
    modules: jsonb("modules").$type<string[]>().notNull().default([]),
    is_popular: boolean("is_popular").notNull().default(false),
    is_active: boolean("is_active").notNull().default(true), // off = nobody new can pick it
    sort_order: smallint("sort_order").notNull().default(0),
    ...auditColumns(),
  },
  (t) => [...auditFks("plans", t)],
);

// ---- Pricing from before plans (companies that haven't picked one) ----
// per_employee = employees × price_per_employee, never below min_monthly; slab = a fixed monthly amount for the headcount band
export const PRICING_MODES = ["per_employee", "slab"] as const;
export type PricingMode = (typeof PRICING_MODES)[number];
// A headcount band: up to `upTo` employees (null = and above) for `amount` ₹ a month
export interface PriceSlab {
  upTo: number | null;
  amount: number;
}

// One subscription per company, priced per employee or by headcount slab (Super Admin sets it).
// Razorpay's plan and quantity on the subscription are kept in sync with the
// headcount, so the next auto-charge always reflects the current employee count.
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    company_id: integer("company_id").notNull().unique("subscriptions_company_id_key"),
    razorpay_customer_id: varchar("razorpay_customer_id", { length: 100 }),
    razorpay_subscription_id: varchar("razorpay_subscription_id", { length: 100 }),
    razorpay_plan_id: varchar("razorpay_plan_id", { length: 100 }),
    pricing_mode: varchar("pricing_mode", { length: 15 }).$type<PricingMode>().notNull().default("per_employee"),
    price_per_employee: numeric("price_per_employee", { precision: 10, scale: 2 }).notNull().default("15.00"),
    min_monthly: numeric("min_monthly", { precision: 10, scale: 2 }).notNull().default("0"), // least a per-employee company pays a month (0 = no minimum)
    price_slabs: jsonb("price_slabs").$type<PriceSlab[]>().notNull().default([]),
    monthly_amount: numeric("monthly_amount", { precision: 12, scale: 2 }).notNull().default("0"), // what the current headcount costs a month
    quantity: integer("quantity").notNull().default(0), // our headcount
    razorpay_quantity: integer("razorpay_quantity"), // units on the Razorpay subscription (1 for a slab or the minimum)
    status: varchar("status", { length: 20 }).notNull().default("trial"), // trial | active | past_due | cancelled
    // The plan and what was agreed when it was bought: later price changes don't touch it
    plan_id: integer("plan_id"), // null = trial, or a company from before plans
    plan_modules: jsonb("plan_modules").$type<string[]>(),
    billing_interval: varchar("billing_interval", { length: 5 }).$type<BillingInterval>().notNull().default("month"),
    annual_months: smallint("annual_months").notNull().default(10), // a year costs this many months
    included_seats: integer("included_seats").notNull().default(25),
    band_prices: jsonb("band_prices").$type<BandPrices>().notNull().default({}),
    paid_seats: integer("paid_seats"), // employees paid for in this cycle; null = no limit (before plans)
    trial_seats: integer("trial_seats"), // this company's own trial limit; null = Platform settings
    discount_percent: smallint("discount_percent").notNull().default(0), // on its next purchase
    cycle_base_paise: integer("cycle_base_paise"), // paid for this cycle before GST (what an upgrade is measured against)
    next_checkout_id: integer("next_checkout_id"), // what starts when this cycle ends
    next_razorpay_subscription_id: varchar("next_razorpay_subscription_id", { length: 100 }),
    cancel_at_period_end: boolean("cancel_at_period_end").notNull().default(false),
    revision: integer("revision").notNull().default(0), // +1 on every plan / seat change, so a late payment can't apply to an old quote
    trial_ends_at: timestamptz("trial_ends_at"),
    current_period_start: timestamptz("current_period_start"),
    current_period_end: timestamptz("current_period_end"),
    created_at: createdAt(),
    updated_at: timestamptz("updated_at").defaultNow(),
  },
  (t) => [
    fk("subscriptions", t.company_id, companies.id, "cascade"),
    fk("subscriptions", t.plan_id, plans.id, "restrict"),
    index("idx_subscriptions_razorpay_sub").on(t.razorpay_subscription_id),
  ],
);

// Every charge, successful or failed — feeds the "Billing history" screen.
// Populated from Razorpay webhook events, the source of truth for payment status.
export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    company_id: integer("company_id").notNull(),
    razorpay_payment_id: varchar("razorpay_payment_id", { length: 100 }),
    razorpay_invoice_id: varchar("razorpay_invoice_id", { length: 100 }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    employee_count: integer("employee_count").notNull(),
    gst_amount: numeric("gst_amount", { precision: 12, scale: 2 }), // part of amount; null = before GST was recorded
    description: varchar("description", { length: 160 }), // e.g. "Standard · 35 employees"
    status: varchar("status", { length: 20 }).notNull(), // paid | failed | pending
    billing_month: integer("billing_month"),
    billing_year: integer("billing_year"),
    created_at: createdAt(),
  },
  (t) => [
    fk("invoices", t.company_id, companies.id, "cascade"),
    index("idx_invoices_company").on(t.company_id, t.created_at.desc().nullsFirst()),
  ],
);

// Raw webhook events from Razorpay, kept for idempotency (Razorpay can
// redeliver the same event) and for debugging billing state.
export const webhookEvents = pgTable("webhook_events", {
  id: id(),
  razorpay_event_id: varchar("razorpay_event_id", { length: 150 }).unique("webhook_events_razorpay_event_id_key"),
  event_type: varchar("event_type", { length: 100 }).notNull(),
  payload: jsonb("payload").notNull(),
  processed_at: timestamptz("processed_at").defaultNow(),
});

// One Razorpay plan per monthly unit price (₹39 per employee, the ₹499 minimum, a slab…), reused by every company at that price.
// Test and live keys have separate plans.
export const billingPlans = pgTable(
  "billing_plans",
  {
    id: id(),
    key_mode: varchar("key_mode", { length: 4 }).notNull(), // test | live
    amount_paise: integer("amount_paise").notNull(),
    razorpay_plan_id: varchar("razorpay_plan_id", { length: 100 }).notNull(),
    created_at: createdAt(),
  },
  (t) => [unique("billing_plans_mode_amount_key").on(t.key_mode, t.amount_paise)],
);

// Every plan / seat purchase, from the quote to the payment. Amounts are fixed here by the server.
//   start   = a plan begins now · upgrade = more seats or a bigger plan now (pay the difference for the days left)
//   later   = takes over when this cycle ends (smaller plan, fewer seats, month ↔ year)
export const CHECKOUT_KINDS = ["start", "upgrade", "later"] as const;
export type CheckoutKind = (typeof CHECKOUT_KINDS)[number];
// A Razorpay subscription to stop once this checkout is paid; retried until Razorpay confirms
export interface PendingCancel {
  id: string;
  atCycleEnd: boolean;
  done: boolean;
}

export const billingCheckouts = pgTable(
  "billing_checkouts",
  {
    id: id(),
    company_id: integer("company_id").notNull(),
    kind: varchar("kind", { length: 10 }).$type<CheckoutKind>().notNull(),
    plan_id: integer("plan_id").notNull(),
    seats: integer("seats").notNull(),
    billing_interval: varchar("billing_interval", { length: 5 }).$type<BillingInterval>().notNull(),
    rate: numeric("rate", { precision: 10, scale: 2 }).notNull(),
    min_amount: numeric("min_amount", { precision: 10, scale: 2 }).notNull(),
    included_seats: integer("included_seats").notNull(),
    band_prices: jsonb("band_prices").$type<BandPrices>().notNull().default({}),
    annual_months: smallint("annual_months").notNull(),
    // Paise. now = due today; cycle = every renewal
    now_base: integer("now_base").notNull(),
    now_gst: integer("now_gst").notNull(),
    cycle_base: integer("cycle_base").notNull(),
    cycle_gst: integer("cycle_gst").notNull(),
    starts_at: timestamptz("starts_at"), // when the new autopay takes over; null = now
    revision: integer("revision").notNull(), // subscriptions.revision the quote was made for
    // pending | paid (applied) | review (paid but out of date: refund or fix by hand) | closed (dealt with) | expired
    status: varchar("status", { length: 10 }).notNull().default("pending"),
    razorpay_subscription_id: varchar("razorpay_subscription_id", { length: 100 }).unique("billing_checkouts_rzp_sub_key"),
    razorpay_payment_id: varchar("razorpay_payment_id", { length: 100 }),
    cancels: jsonb("cancels").$type<PendingCancel[]>().notNull().default([]),
    note: varchar("note", { length: 300 }),
    created_by: integer("created_by"),
    created_at: createdAt(),
    paid_at: timestamptz("paid_at"),
  },
  (t) => [
    fk("billing_checkouts", t.company_id, companies.id, "cascade"),
    fk("billing_checkouts", t.plan_id, plans.id, "restrict"),
    index("idx_billing_checkouts_company").on(t.company_id, t.created_at),
    index("idx_billing_checkouts_status").on(t.status),
  ],
);
