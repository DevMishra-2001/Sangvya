import { z } from "zod";
import { MODULE_KEYS } from "../../config/modules.js";
import { settingsSchema } from "./platformSettings.service.js";

const money = z.coerce.number().min(0, "Price can't be negative").max(10_000_000, "That's too much");

// POST /api/platform/plans, PUT /api/platform/plans/:id
export const planSchema = z.object({
  name: z.string().trim().min(2, "Name the plan").max(60),
  tagline: z.preprocess((v) => (typeof v === "string" ? v.trim() || null : v), z.string().max(160).nullable().default(null)),
  rate: money,
  minAmount: money,
  includedSeats: z.coerce.number().int().min(1, "At least 1 employee").max(100_000),
  bandPrices: z.record(z.string().regex(/^\d{1,6}$/, "Invalid band"), money).default({}),
  modules: z
    .array(z.string())
    .refine((m) => m.every((k) => MODULE_KEYS.includes(k)), "Unknown module")
    .transform((m) => MODULE_KEYS.filter((k) => m.includes(k))),
  isPopular: z.boolean().default(false),
  isActive: z.boolean().default(true),
  // Companies already on the plan always get modules that are added. Taking one away from them needs this
  removeFromExisting: z.boolean().default(false),
});

// PUT /api/platform/plans/payments — the payment part of the platform settings
export const paymentSettingsSchema = settingsSchema.pick({ paymentsEnabled: true, graceDays: true, annualMonths: true, gstEnabled: true, gstPercent: true, seatMode: true, seatBands: true, trialDays: true, trialSeats: true });

// POST /api/platform/plans/checkouts/:id/close — refunded, or fixed by hand
export const closeSchema = z.object({ note: z.string().trim().min(3, "Say what you did, e.g. refunded").max(300) });

export type PlanInput = z.infer<typeof planSchema>;
export type PaymentSettingsInput = z.infer<typeof paymentSettingsSchema>;
