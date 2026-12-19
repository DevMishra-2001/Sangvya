import { inr } from "@/lib/format";
import type { PlatformCompany } from "@/lib/types";

// "20 employees × ₹39", or "3 employees, minimum" when the minimum is more than that
export function priceText(c: Pick<PlatformCompany, "seats" | "price_per_employee" | "min_monthly">) {
  const seats = Math.max(1, c.seats ?? 0);
  const price = Number(c.price_per_employee ?? 0);
  const people = `${seats} employee${seats === 1 ? "" : "s"}`;
  return price > 0 && seats * price < Number(c.min_monthly ?? 0) ? `${people}, minimum` : `${people} × ${inr(price)}`;
}
