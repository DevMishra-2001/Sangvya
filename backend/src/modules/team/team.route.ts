import { Router } from "express";
import { authenticate, requireEmployeeLink, requirePermission } from "../../middlewares/auth.middleware.js";
import { scopeToCompany } from "../../middlewares/tenant.middleware.js";
import { validate } from "../../middlewares/validate.js";
import { idParams } from "../../utils/zod.js";
import { approvalsHandler, calendarHandler, memberHandler, membersHandler, overviewHandler } from "./team.controller.js";
import { teamMonthQuery } from "./team.schema.js";
import { requireTeam } from "./teamAccess.js";

// A manager's own team (direct reports only)
const router = Router();
router.use(authenticate, scopeToCompany, requireEmployeeLink, requireTeam);

router.get("/overview", overviewHandler);
router.get("/members", membersHandler);
router.get("/members/:id", validate({ params: idParams }), memberHandler);
router.get("/approvals", approvalsHandler);
// Goes with the Leave module
router.get("/calendar", requirePermission("leave.apply"), validate({ query: teamMonthQuery }), calendarHandler);

export const teamRoutes = router;
