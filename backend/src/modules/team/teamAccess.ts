// Who counts as a manager and whose data they may see: their direct reports, and nobody else.
// Every /api/team route goes through here. Being HR or Admin doesn't widen it (they have their own pages).
import type { NextFunction, Request, Response } from "express";
import { and, count, eq, ne } from "drizzle-orm";
import { db } from "../../config/db.js";
import { employees } from "../../db/schema.js";
import { ForbiddenError, NotFoundError } from "../../utils/httpErrors.js";

// Current employees who report straight to this manager
export const inTeam = (companyId: number, managerId: number) =>
  and(eq(employees.company_id, companyId), eq(employees.manager_id, managerId), ne(employees.status, "exited"));

// How many people report to this employee (0 = not a manager)
export async function teamSize(companyId: number | null, employeeId: number | null) {
  if (!companyId || !employeeId) return 0;
  const [{ n }] = await db.select({ n: count() }).from(employees).where(inTeam(companyId, employeeId));
  return n;
}

// Route guard: checked on every call, so access ends as soon as the team does
export async function requireTeam(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!(await teamSize(req.companyId ?? null, req.user?.employeeId ?? null))) throw new ForbiddenError("Only managers can open this — nobody reports to you", "NOT_A_MANAGER");
    next();
  } catch (err) {
    next(err);
  }
}

// Anyone outside my team looks like they don't exist
export async function assertInTeam(companyId: number, managerId: number, id: number) {
  const [row] = await db.select({ id: employees.id }).from(employees).where(and(inTeam(companyId, managerId), eq(employees.id, id)));
  if (!row) throw new NotFoundError("This person isn't in your team");
}
