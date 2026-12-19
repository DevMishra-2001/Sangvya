ALTER TABLE "subscriptions" ADD COLUMN "min_monthly" numeric(10, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "razorpay_quantity" integer;--> statement-breakpoint
-- Per-employee companies: Razorpay has their headcount. Slab ones stay empty, so the next sync sends the right quantity
UPDATE "subscriptions" SET "razorpay_quantity" = GREATEST("quantity", 1) WHERE "razorpay_subscription_id" IS NOT NULL AND "pricing_mode" = 'per_employee';
