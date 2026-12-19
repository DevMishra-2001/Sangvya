import { asyncHandler } from "../../utils/asyncHandler.js";
import { HttpStatus } from "../../utils/httpStatus.js";
import { tenant } from "../../utils/requestContext.js";
import type { CheckoutInput, VerifyInput } from "./billing.schema.js";
import { getBillingStatus, handleWebhook, listInvoices } from "./billing.service.js";
import { cancelRenewal, createCheckout, quote, verifyCheckout } from "./checkout.service.js";

// GET /api/billing/status
export const billingStatusHandler = asyncHandler(async (req, res) => {
  res.json(await getBillingStatus(tenant(req).companyId));
});

// POST /api/billing/quote — what a plan / seat change costs, now and later
export const quoteHandler = asyncHandler(async (req, res) => {
  res.json(await quote(tenant(req).companyId, req.body as CheckoutInput));
});

// POST /api/billing/checkout — creates the Razorpay subscription to approve
export const checkoutHandler = asyncHandler(async (req, res) => {
  const { companyId, user } = tenant(req);
  res.status(HttpStatus.CREATED).json(await createCheckout(companyId, user, req.body as CheckoutInput));
});

// POST /api/billing/verify
export const verifyPaymentHandler = asyncHandler(async (req, res) => {
  const { companyId } = tenant(req);
  const result = await verifyCheckout(companyId, req.body as VerifyInput);
  res.json({ result, status: await getBillingStatus(companyId) });
});

// GET /api/billing/invoices
export const listInvoicesHandler = asyncHandler(async (req, res) => {
  res.json(await listInvoices(tenant(req).companyId));
});

// POST /api/billing/cancel
export const cancelSubscriptionHandler = asyncHandler(async (req, res) => {
  const { companyId, user } = tenant(req);
  await cancelRenewal(companyId, user);
  res.json(await getBillingStatus(companyId));
});

// POST /api/billing/webhook — body is a raw Buffer (see billing.route.ts)
export const webhookHandler = asyncHandler(async (req, res) => {
  res.json(await handleWebhook(req.body, req.get("x-razorpay-signature"), req.get("x-razorpay-event-id")));
});
