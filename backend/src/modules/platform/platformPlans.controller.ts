import { asyncHandler } from "../../utils/asyncHandler.js";
import { HttpStatus } from "../../utils/httpStatus.js";
import { currentUser } from "../../utils/requestContext.js";
import { closeCheckout, listPlans, savePayments, savePlan } from "./platformPlans.service.js";

export const listPlansHandler = asyncHandler(async (_req, res) => res.json(await listPlans()));
export const createPlanHandler = asyncHandler(async (req, res) => res.status(HttpStatus.CREATED).json(await savePlan(currentUser(req), null, req.body)));
export const updatePlanHandler = asyncHandler(async (req, res) => res.json(await savePlan(currentUser(req), Number(req.params.id), req.body)));
export const paymentSettingsHandler = asyncHandler(async (req, res) => res.json(await savePayments(currentUser(req), req.body)));
export const closeCheckoutHandler = asyncHandler(async (req, res) => res.json(await closeCheckout(currentUser(req), Number(req.params.id), req.body.note)));
