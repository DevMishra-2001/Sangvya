import { z } from "zod";
import { BILLING_INTERVALS } from "../../db/schema.js";

const rzpId = (prefix: string) => z.string().trim().regex(new RegExp(`^${prefix}_[A-Za-z0-9]{6,40}$`), "Invalid Razorpay id");

// POST /api/billing/quote and /checkout — amounts are never taken from the browser
export const checkoutSchema = z.object({
  planId: z.number().int().positive("Pick a plan"),
  seats: z.number().int().min(1, "At least 1 employee").max(100_000, "Contact us for a company this large"),
  interval: z.enum(BILLING_INTERVALS).default("month"),
});

// POST /api/billing/verify — what Razorpay Checkout hands back
export const verifySchema = z.object({
  paymentId: rzpId("pay"),
  subscriptionId: rzpId("sub"),
  signature: z.string().trim().regex(/^[a-f0-9]{64}$/, "Invalid signature"),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type VerifyInput = z.infer<typeof verifySchema>;
