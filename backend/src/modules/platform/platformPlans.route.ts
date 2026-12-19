import { Router } from "express";
import { authenticate, requirePermission } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.js";
import { idParams } from "../../utils/zod.js";
import { closeCheckoutHandler, createPlanHandler, listPlansHandler, paymentSettingsHandler, updatePlanHandler } from "./platformPlans.controller.js";
import { closeSchema, paymentSettingsSchema, planSchema } from "./platformPlans.schema.js";

// Super Admin: plans and payments
const router = Router();
router.use(authenticate, requirePermission("platform.plans"));

router.get("/", listPlansHandler);
router.post("/", validate({ body: planSchema }), createPlanHandler);
router.put("/payments", validate({ body: paymentSettingsSchema }), paymentSettingsHandler);
router.put("/:id", validate({ params: idParams, body: planSchema }), updatePlanHandler);
router.post("/checkouts/:id/close", validate({ params: idParams, body: closeSchema }), closeCheckoutHandler);

export const platformPlanRoutes = router;
