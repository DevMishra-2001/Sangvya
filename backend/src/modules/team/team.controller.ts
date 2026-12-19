import type { Request } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { tenant } from "../../utils/requestContext.js";
import type { TeamMonthQuery } from "./team.schema.js";
import { myTeam } from "./team.service.js";
import { teamApprovals } from "./teamApprovals.service.js";
import { teamCalendar, teamMemberDetail, teamOverview } from "./teamOverview.service.js";

// The manager is always the logged-in person, never an id from the request
function manager(req: Request): [companyId: number, managerId: number] {
  const { companyId, user } = tenant(req);
  return [companyId, user.employeeId!];
}

export const overviewHandler = asyncHandler(async (req, res) => res.json(await teamOverview(...manager(req))));
export const membersHandler = asyncHandler(async (req, res) => res.json(await myTeam(...manager(req))));
export const memberHandler = asyncHandler(async (req, res) => res.json(await teamMemberDetail(...manager(req), Number(req.params.id))));
export const approvalsHandler = asyncHandler(async (req, res) => res.json(await teamApprovals(...manager(req))));
export const calendarHandler = asyncHandler(async (req, res) => {
  const { month } = req.query as unknown as TeamMonthQuery;
  res.json(await teamCalendar(...manager(req), month));
});
