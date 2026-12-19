import { create } from "zustand";
import { toast } from "sonner";
import { errorMessage } from "@/lib/api/client";
import { run } from "@/lib/api/run";
import { openCheckout } from "@/lib/razorpay";
import { billingService } from "@/lib/services/billing";
import type { BillingStatus, CheckoutInput, Invoice } from "@/lib/types";
import { useAuthStore } from "@/stores/auth-store";

// All paid seats are in use: what the server said when someone was being added
export interface SeatsFull {
  limit: number;
  used: number;
  adding: number;
}

interface BillingState {
  status: BillingStatus | null;
  invoices: Invoice[];
  seatsFull: SeatsFull | null;
  setSeatsFull: (s: SeatsFull | null) => void;
  load: () => Promise<void>;
  loadStatus: () => Promise<void>;
  // Opens Razorpay and waits; true once the plan / seats are really there
  buy: (input: CheckoutInput) => Promise<boolean>;
  cancel: () => Promise<void>;
}

export const useBillingStore = create<BillingState>((set, get) => ({
  status: null,
  invoices: [],
  seatsFull: null,
  setSeatsFull: (seatsFull) => set({ seatsFull }),

  async load() {
    const [, invoices] = await Promise.all([get().loadStatus(), run(billingService.invoices)]);
    if (invoices.ok) set({ invoices: invoices.data });
  },
  async loadStatus() {
    const r = await run(billingService.status);
    if (r.ok) set({ status: r.data });
  },

  async buy(input) {
    try {
      const c = await billingService.checkout(input);
      if (!c.free) {
        const { user, company } = useAuthStore.getState();
        const reply = await openCheckout(c.razorpayKeyId!, c.razorpaySubscriptionId!, `${c.quote.plan.name} · ${c.quote.seats} employees`, {
          name: user?.name,
          email: user?.email,
          contact: company?.phone ?? undefined,
        });
        if (!reply) {
          toast.info("Checkout closed before completing payment");
          return false;
        }
        const v = await billingService.verify(reply);
        set({ status: v.status });
        if (v.result !== "paid") {
          if (v.result === "review") toast.error("Your plan had already changed, so this payment wasn't used. Workkind support will refund it.");
          else toast.info("Payment received. Your plan updates here as soon as Razorpay confirms it.");
          return false;
        }
      }
      toast.success(c.quote.kind === "later" ? `${c.quote.plan.name} starts when your current cycle ends` : `${c.quote.plan.name} is active for ${c.quote.seats} employees`);
      await Promise.all([get().load(), useAuthStore.getState().loadMe()]);
      return true;
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't start the payment"));
      return false;
    }
  },

  async cancel() {
    const r = await run(billingService.cancel, { success: "Your plan won't renew", error: "Couldn't cancel the subscription" });
    if (r.ok) set({ status: r.data });
  },
}));
