// Can a company use the app right now? Trial still running, plan paid, or within the paid period / grace.
// Checked on every company API call (scopeToCompany), so it's cached briefly and cleared on every billing change.
import { eq } from "drizzle-orm";
import { db } from "../config/db.js";
import { subscriptions } from "../db/schema.js";
import { platform } from "../modules/platform/platformSettings.service.js";

const CACHE_MS = 30_000;
const DAY = 86_400_000;

export type AccessReason = "trial_ended" | "payment_failed" | "cancelled";
export interface SubscriptionAccess {
  usable: boolean;
  status: string | null;
  reason: AccessReason | null;
  trialEndsAt: Date | null;
  periodEnd: Date | null;
}

type Row = Pick<typeof subscriptions.$inferSelect, "status" | "trial_ends_at" | "current_period_end">;

// graceDays: kept open after a renewal that failed or hasn't arrived, while Razorpay retries
export function accessOf(sub: Row | undefined, graceDays = platform().graceDays, now = Date.now()): SubscriptionAccess {
  // No billing record (older companies) → never locked out by billing
  if (!sub) return { usable: true, status: null, reason: null, trialEndsAt: null, periodEnd: null };
  const base = { status: sub.status, trialEndsAt: sub.trial_ends_at, periodEnd: sub.current_period_end };
  const end = sub.current_period_end?.getTime() ?? 0;
  switch (sub.status) {
    case "active": {
      const usable = !sub.current_period_end || end + graceDays * DAY > now;
      return { ...base, usable, reason: usable ? null : "payment_failed" };
    }
    case "trial": {
      const usable = !sub.trial_ends_at || sub.trial_ends_at.getTime() > now;
      return { ...base, usable, reason: usable ? null : "trial_ended" };
    }
    case "past_due": {
      const usable = end + graceDays * DAY > now;
      return { ...base, usable, reason: usable ? null : "payment_failed" };
    }
    default: {
      // Cancelled: keeps what was already paid for
      const usable = end > now;
      return { ...base, usable, reason: usable ? null : "cancelled" };
    }
  }
}

const cache = new Map<number, { access: SubscriptionAccess; at: number }>();

export async function subscriptionAccess(companyId: number): Promise<SubscriptionAccess> {
  const hit = cache.get(companyId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.access;
  const [sub] = await db
    .select({ status: subscriptions.status, trial_ends_at: subscriptions.trial_ends_at, current_period_end: subscriptions.current_period_end })
    .from(subscriptions)
    .where(eq(subscriptions.company_id, companyId));
  const access = accessOf(sub);
  cache.set(companyId, { access, at: Date.now() });
  return access;
}

export function forgetSubscriptionAccess(companyId: number) {
  cache.delete(companyId);
}
