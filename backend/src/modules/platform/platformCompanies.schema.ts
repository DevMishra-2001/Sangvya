import { z } from "zod";
import { PRICING_MODES } from "../../db/schema.js";

export const VERIFICATION_STATUSES = ["unverified", "pending", "verified", "rejected"] as const;
export const COMPANY_STATUSES = ["active", "suspended"] as const;

const note = z.preprocess((v) => (typeof v === "string" ? v.trim() : v) || undefined, z.string().max(1000, "At most 1000 characters").optional());

// Verify / reject / mark in review (a rejection must say why)
export const verificationSchema = z
  .object({
    status: z.enum(VERIFICATION_STATUSES, { errorMap: () => ({ message: `Status must be one of: ${VERIFICATION_STATUSES.join(", ")}` }) }),
    notes: note,
  })
  .refine((v) => v.status !== "rejected" || v.notes, { path: ["notes"], message: "Add a note saying why it's rejected" });

// Suspend / reactivate (a suspension must say why)
export const companyStatusSchema = z
  .object({
    status: z.enum(COMPANY_STATUSES, { errorMap: () => ({ message: "Status must be active or suspended" }) }),
    reason: note,
  })
  .refine((v) => v.status !== "suspended" || v.reason, { path: ["reason"], message: "Give a reason for the suspension" });

const amount = z.coerce.number().min(0, "Price can't be negative").max(10_000_000, "That's too much");

// Headcount bands: "up to N employees → ₹X a month"; the last band has no limit (upTo null)
const slabs = z
  .array(z.object({ upTo: z.coerce.number().int().min(1, "At least 1 employee").max(1_000_000).nullable(), amount }))
  .min(1, "Add at least one band")
  .max(12, "At most 12 bands")
  .superRefine((list, ctx) => {
    list.forEach((s, i) => {
      const last = i === list.length - 1;
      if (last && s.upTo !== null) ctx.addIssue({ code: "custom", path: [i, "upTo"], message: "The last band is for everyone above — leave its limit empty" });
      if (!last && s.upTo === null) ctx.addIssue({ code: "custom", path: [i, "upTo"], message: "Only the last band can have no limit" });
      const prev = list[i - 1]?.upTo;
      if (i > 0 && s.upTo !== null && prev != null && s.upTo <= prev) ctx.addIssue({ code: "custom", path: [i, "upTo"], message: "Each band must go higher than the one before" });
    });
  });

// Custom deal: move the trial end date, and / or set the price — per employee, or by headcount band
export const subscriptionSchema = z
  .object({
    trialEndsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date").optional(),
    pricingMode: z.enum(PRICING_MODES).optional(),
    pricePerEmployee: amount.optional(),
    minMonthly: amount.optional(), // per-employee pricing only; 0 = no minimum
    slabs: slabs.optional(),
    discountPercent: z.coerce.number().int().min(0).max(100, "At most 100%").optional(), // on its next plan purchase
    trialSeats: z.coerce.number().int().min(1).max(100_000).nullable().optional(), // null = the platform's limit
    // Paid outside Razorpay (bank transfer, cheque): gives the plan until a date
    manual: z
      .object({
        planId: z.coerce.number().int().positive("Pick a plan"),
        seats: z.coerce.number().int().min(1, "At least 1 employee").max(100_000),
        amount: amount, // ₹ a month before GST, as agreed
        paidUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
      })
      .optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Nothing to change")
  .refine((v) => v.pricingMode !== "slab" || v.slabs !== undefined, { path: ["slabs"], message: "Add the headcount bands" });

export const notesSchema = z.object({ notes: note.nullable() });
export const resetSchema = z.object({ userId: z.coerce.number().int().positive() });

export type SubscriptionInput = z.infer<typeof subscriptionSchema>;
export type VerificationInput = z.infer<typeof verificationSchema>;
export type CompanyStatusInput = z.infer<typeof companyStatusSchema>;
