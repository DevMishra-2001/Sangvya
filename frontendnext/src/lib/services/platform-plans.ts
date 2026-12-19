import { api } from "@/lib/api/client";
import type { BandPrices, Id, ISODateTime } from "@/lib/types";
import type { PlatformSettings } from "./platform-companies";

export interface PlatformPlan {
  id: Id;
  key: string;
  name: string;
  tagline: string | null;
  rate: number;
  min_amount: number;
  included_seats: number;
  band_prices: BandPrices;
  modules: string[];
  is_popular: boolean;
  is_active: boolean;
  companies: number;
}
export type PaymentSettings = Pick<PlatformSettings, "paymentsEnabled" | "graceDays" | "annualMonths" | "gstEnabled" | "gstPercent" | "seatMode" | "seatBands" | "trialDays" | "trialSeats">;
export interface PlatformCheckout {
  id: Id;
  company: string;
  kind: "start" | "upgrade" | "later";
  plan: string;
  seats: number;
  interval: "month" | "year";
  amount: number;
  cycle_amount: number;
  status: "paid" | "review" | "closed" | "expired";
  payment_id: string | null;
  note: string | null;
  paid_at: ISODateTime | null;
}
export interface PlansResponse {
  plans: PlatformPlan[];
  modules: { key: string; name: string; description: string; beta: boolean }[];
  payments: PaymentSettings;
  razorpay: { mode: "missing" | "test" | "live"; webhook: boolean };
  review: PlatformCheckout[];
  recent: PlatformCheckout[];
}
export interface PlanBody {
  name: string;
  tagline: string | null;
  rate: number;
  minAmount: number;
  includedSeats: number;
  bandPrices: BandPrices;
  modules: string[];
  isPopular: boolean;
  isActive: boolean;
  removeFromExisting?: boolean;
}

// Super Admin: plans, payment settings, payments that need a person
export const platformPlansService = {
  list: async () => (await api.get<PlansResponse>("/platform/plans")).data,
  save: async (id: Id | null, body: PlanBody) => (id ? await api.put<PlansResponse>(`/platform/plans/${id}`, body) : await api.post<PlansResponse>("/platform/plans", body)).data,
  savePayments: async (body: PaymentSettings) => (await api.put<PlansResponse>("/platform/plans/payments", body)).data,
  close: async (id: Id, note: string) => (await api.post<PlansResponse>(`/platform/plans/checkouts/${id}/close`, { note })).data,
};
