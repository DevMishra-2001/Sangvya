CREATE TABLE "billing_checkouts" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_id" integer NOT NULL,
	"kind" varchar(10) NOT NULL,
	"plan_id" integer NOT NULL,
	"seats" integer NOT NULL,
	"billing_interval" varchar(5) NOT NULL,
	"rate" numeric(10, 2) NOT NULL,
	"min_amount" numeric(10, 2) NOT NULL,
	"included_seats" integer NOT NULL,
	"band_prices" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"annual_months" smallint NOT NULL,
	"now_base" integer NOT NULL,
	"now_gst" integer NOT NULL,
	"cycle_base" integer NOT NULL,
	"cycle_gst" integer NOT NULL,
	"starts_at" timestamp with time zone,
	"revision" integer NOT NULL,
	"status" varchar(10) DEFAULT 'pending' NOT NULL,
	"razorpay_subscription_id" varchar(100),
	"razorpay_payment_id" varchar(100),
	"cancels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" varchar(300),
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now(),
	"paid_at" timestamp with time zone,
	CONSTRAINT "billing_checkouts_rzp_sub_key" UNIQUE("razorpay_subscription_id")
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" varchar(30) NOT NULL,
	"name" varchar(60) NOT NULL,
	"tagline" varchar(160),
	"rate" numeric(10, 2) NOT NULL,
	"min_amount" numeric(10, 2) DEFAULT '0' NOT NULL,
	"included_seats" integer DEFAULT 25 NOT NULL,
	"band_prices" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"modules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_popular" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"created_by" integer,
	"updated_at" timestamp with time zone DEFAULT now(),
	"updated_by" integer,
	CONSTRAINT "plans_key_key" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "gst_amount" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "description" varchar(160);--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "plan_id" integer;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "plan_modules" jsonb;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "billing_interval" varchar(5) DEFAULT 'month' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "annual_months" smallint DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "included_seats" integer DEFAULT 25 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "band_prices" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "paid_seats" integer;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "trial_seats" integer;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "discount_percent" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "cycle_base_paise" integer;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "next_checkout_id" integer;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "next_razorpay_subscription_id" varchar(100);--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "cancel_at_period_end" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "current_period_start" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD CONSTRAINT "billing_checkouts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_checkouts" ADD CONSTRAINT "billing_checkouts_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_billing_checkouts_company" ON "billing_checkouts" USING btree ("company_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_billing_checkouts_status" ON "billing_checkouts" USING btree ("status");--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
INSERT INTO "plans" ("key", "name", "tagline", "rate", "min_amount", "included_seats", "modules", "is_popular", "sort_order") VALUES
  ('basic', 'Basic', 'Employee records, attendance and leave', 39, 999, 25, '["attendance","leave"]', false, 1),
  ('standard', 'Standard', 'Everything from joining to leaving, plus tickets', 59, 1499, 25, '["attendance","leave","onboarding","exits","probation","assets","tickets","letters"]', true, 2),
  ('pro', 'Pro', 'Payroll with PF and ESIC, expenses, hiring and reviews', 79, 1999, 25, '["attendance","leave","onboarding","exits","probation","assets","tickets","letters","payroll","expense","recruitment","performance"]', false, 3)
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
-- Platform → Plans & payments (Super Admin only)
INSERT INTO "app_pages" ("slug", "name", "url", "icon", "sort_order", "show_in_menu", "parent_id")
  SELECT 'platform-plans', 'Plans & payments', '/platform/plans', 'CreditCard', 2, true, g."id" FROM "app_pages" g WHERE g."slug" = 'grp-platform'
ON CONFLICT ("slug") DO NOTHING;
