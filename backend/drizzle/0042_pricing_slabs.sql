CREATE TABLE "billing_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"key_mode" varchar(4) NOT NULL,
	"amount_paise" integer NOT NULL,
	"razorpay_plan_id" varchar(100) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "billing_plans_mode_amount_key" UNIQUE("key_mode","amount_paise")
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "pricing_mode" varchar(15) DEFAULT 'per_employee' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "price_slabs" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "monthly_amount" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
-- What each company costs a month today (per employee for everyone so far)
UPDATE "subscriptions" SET "monthly_amount" = "quantity" * "price_per_employee";
