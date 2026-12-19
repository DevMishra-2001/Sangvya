import { api } from "@/lib/api/client";
import type { BillingQuote, BillingStatus, CheckoutInput, CheckoutResponse, Invoice } from "@/lib/types";

export const billingService = {
  status: async () => (await api.get<BillingStatus>("/billing/status")).data,
  invoices: async () => (await api.get<{ invoices: Invoice[] }>("/billing/invoices")).data.invoices,
  quote: async (input: CheckoutInput) => (await api.post<BillingQuote>("/billing/quote", input)).data,
  checkout: async (input: CheckoutInput) => (await api.post<CheckoutResponse>("/billing/checkout", input)).data,
  verify: async (body: { paymentId: string; subscriptionId: string; signature: string }) =>
    (await api.post<{ result: "pending" | "paid" | "review"; status: BillingStatus }>("/billing/verify", body)).data,
  cancel: async () => (await api.post<BillingStatus>("/billing/cancel")).data,
};
