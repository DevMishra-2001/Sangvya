// What a company pays a month: employees × price with a minimum (per employee), or the amount for its headcount band (slab)
import type { PriceSlab, PricingMode } from "../../db/schema.js";

export interface Charge {
  mode: PricingMode;
  amount: number; // ₹ a month
  unitPrice: number; // ₹ per Razorpay unit: the price per employee, the minimum, or the slab amount
  quantity: number; // Razorpay quantity: employees (at least 1), or 1 for the minimum / a slab
  slabIndex: number | null;
  minimumApplies: boolean; // employees × price came to less than the minimum
}

// Bands in order; the last one has no upper limit
export const sortSlabs = (slabs: PriceSlab[]) => [...slabs].sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));

export function chargeFor(sub: { pricing_mode: PricingMode; price_per_employee: string | number; min_monthly: string | number; price_slabs: PriceSlab[] }, employees: number): Charge {
  if (sub.pricing_mode === "slab" && sub.price_slabs.length) {
    const slabs = sortSlabs(sub.price_slabs);
    const i = slabs.findIndex((s) => s.upTo === null || employees <= s.upTo);
    const slabIndex = i === -1 ? slabs.length - 1 : i;
    const amount = slabs[slabIndex]!.amount;
    return { mode: "slab", amount, unitPrice: amount, quantity: 1, slabIndex, minimumApplies: false };
  }
  const price = Number(sub.price_per_employee);
  const quantity = Math.max(1, employees); // Razorpay needs at least 1, so that's what we show too
  const amount = Math.round(quantity * price * 100) / 100;
  const min = Number(sub.min_monthly);
  // ₹0 per employee is a free deal: no minimum either
  if (price > 0 && amount < min) return { mode: "per_employee", amount: min, unitPrice: min, quantity: 1, slabIndex: null, minimumApplies: true };
  return { mode: "per_employee", amount, unitPrice: price, quantity, slabIndex: null, minimumApplies: false };
}
