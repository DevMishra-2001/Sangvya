// Prices on screen while choosing. The server works out the real amount (backend: billing/planPricing.ts)
import type { BillingInterval, PlanOffer } from "@/lib/types";

// Seats someone with `people` employees gets: the first band they fit in, or the exact number
export function seatsFor(people: number, plan: Pick<PlanOffer, "includedSeats">, mode: "bands" | "exact", bands: number[]) {
  const least = Math.max(plan.includedSeats, people, 1);
  return mode === "bands" ? (bands.find((b) => b >= least) ?? least) : least;
}

// ₹ for one cycle, before GST
export function planPrice(plan: Pick<PlanOffer, "rate" | "min" | "bandPrices">, seats: number, mode: "bands" | "exact", interval: BillingInterval, annualMonths: number, discountPercent = 0) {
  const month = (mode === "bands" ? plan.bandPrices[String(seats)] : undefined) ?? Math.max(plan.min, seats * plan.rate);
  return Math.round(month * (interval === "year" ? annualMonths : 1) * (100 - discountPercent)) / 100;
}

// "26 – 50 employees"
export const bandLabel = (bands: number[], i: number) => `${i === 0 ? 1 : bands[i - 1]! + 1} – ${bands[i]} employees`;
