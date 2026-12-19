// The money maths for plans, all in paise. No database, no Razorpay: easy to test.
import type { BandPrices, BillingInterval } from "../../db/schema.js";

export interface PlanPrice {
  rate: number; // ₹ per employee a month
  min: number; // ₹ a month
  includedSeats: number; // least that's billed; the minimum covers these
  bandPrices: BandPrices; // own monthly price (₹) for a band size
  interval: BillingInterval;
  annualMonths: number; // a year costs this many months
  discountPercent: number;
}
const DAY = 86_400_000;

// How seats are sold: in bands (up to 25, 50, 100 …) or any exact number
export interface SeatRule {
  mode: "bands" | "exact";
  bands: number[]; // sizes, smallest first
}

// The seats someone with `seats` employees buys: the first band they fit in (past the last band, the exact number).
// Never fewer than the minimum covers
export function billedSeats(p: Pick<PlanPrice, "includedSeats">, seats: number, rule: SeatRule) {
  const least = Math.max(p.includedSeats, seats, 1);
  return rule.mode === "bands" ? (rule.bands.find((b) => b >= least) ?? least) : least;
}

// One cycle (a month or a year) before GST, for seats from billedSeats()
export function cyclePaise(p: PlanPrice, seats: number, rule: SeatRule) {
  const own = rule.mode === "bands" ? p.bandPrices[String(seats)] : undefined;
  const month = own !== undefined ? Math.round(own * 100) : Math.max(Math.round(p.min * 100), Math.round(seats * p.rate * 100));
  const cycle = p.interval === "year" ? month * p.annualMonths : month;
  return Math.round((cycle * (100 - p.discountPercent)) / 100);
}

// Days of the cycle: its real length (28–31, or a year), and how many are left counting today
export function cycleDays(start: Date, end: Date, now: Date) {
  const total = Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY));
  const left = Math.min(total, Math.max(0, Math.ceil((end.getTime() - now.getTime()) / DAY)));
  return { total, left };
}

// The part of a price difference that's due for the days left
export const prorate = (diffPaise: number, days: { total: number; left: number }) => Math.max(0, Math.round((diffPaise * days.left) / days.total));

export const gstPaise = (basePaise: number, percent: number) => Math.round((basePaise * percent) / 100);
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
