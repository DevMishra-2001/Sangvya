// Renewals, payments whose browser closed, and cancellations to retry: asks Razorpay even when a webhook was missed
import { syncBilling } from "../modules/billing/checkout.service.js";
import { trackJob } from "./trackJob.js";

const RUN_EVERY_MS = 30 * 60 * 1000;

export function startBillingJob() {
  const run = () => trackJob("Billing sync", syncBilling, (n) => (n ? `${n} compan${n === 1 ? "y" : "ies"} checked` : null));
  const firstRun = setTimeout(run, 20 * 1000);
  const interval = setInterval(run, RUN_EVERY_MS);
  return () => {
    clearTimeout(firstRun);
    clearInterval(interval);
  };
}
