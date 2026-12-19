// Everything waiting for one manager: leave, attendance corrections, expense claims and advances of their direct
// reports. Deciding uses each module's own API, which checks again who may decide.
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { db } from "../../config/db.js";
import { attendance, attendanceCorrections, employees, expenseAdvances, expenseClaims, leaveRequests, leaveTypes } from "../../db/schema.js";
import { disabledModules } from "../pages/access.service.js";

const person = { employee_id: employees.id, employee_name: employees.name, employee_photo: employees.photo_url };

// Filters shared by the list and the counts. People who have since left are included: their requests still need a decision.
const reportsTo = (companyId: number, managerId: number) => and(eq(employees.company_id, companyId), eq(employees.manager_id, managerId));
const waiting = {
  leaves: eq(leaveRequests.status, "pending"),
  corrections: eq(attendanceCorrections.status, "pending"),
  claims: inArray(expenseClaims.status, ["submitted", "on_hold"]),
  advances: inArray(expenseAdvances.status, ["pending", "on_hold"]),
};

// GET /api/team/approvals — null = that module is off for the company
export async function teamApprovals(companyId: number, managerId: number) {
  const off = await disabledModules(companyId);
  const mine = reportsTo(companyId, managerId);
  const [leaves, corrections, claims, advances] = await Promise.all([
    off.has("leave")
      ? null
      : db
          .select({
            ...person,
            id: leaveRequests.id,
            from_date: leaveRequests.from_date,
            to_date: leaveRequests.to_date,
            half_day: leaveRequests.half_day,
            reason: leaveRequests.reason,
            attachments: leaveRequests.attachments,
            type_name: leaveTypes.name,
            created_at: leaveRequests.created_at,
          })
          .from(leaveRequests)
          .innerJoin(employees, eq(employees.id, leaveRequests.employee_id))
          .leftJoin(leaveTypes, and(eq(leaveTypes.company_id, leaveRequests.company_id), eq(leaveTypes.code, leaveRequests.leave_type)))
          .where(and(mine, waiting.leaves))
          .orderBy(asc(leaveRequests.created_at)),
    off.has("attendance")
      ? null
      : db
          .select({
            ...person,
            id: attendanceCorrections.id,
            date: attendanceCorrections.date,
            punch_in: attendanceCorrections.punch_in,
            punch_out: attendanceCorrections.punch_out,
            current_in: attendance.punch_in,
            current_out: attendance.punch_out,
            reason: attendanceCorrections.reason,
            created_at: attendanceCorrections.created_at,
          })
          .from(attendanceCorrections)
          .innerJoin(employees, eq(employees.id, attendanceCorrections.employee_id))
          .leftJoin(attendance, and(eq(attendance.employee_id, attendanceCorrections.employee_id), eq(attendance.date, attendanceCorrections.date)))
          .where(and(mine, waiting.corrections))
          .orderBy(asc(attendanceCorrections.created_at)),
    off.has("expense")
      ? null
      : db
          .select({ ...person, id: expenseClaims.id, title: expenseClaims.trip_name, date: expenseClaims.claim_date, amount: expenseClaims.total, status: expenseClaims.status, created_at: expenseClaims.submitted_at })
          .from(expenseClaims)
          .innerJoin(employees, eq(employees.id, expenseClaims.employee_id))
          .where(and(mine, waiting.claims))
          .orderBy(asc(expenseClaims.submitted_at)),
    off.has("expense")
      ? null
      : db
          .select({ ...person, id: expenseAdvances.id, title: expenseAdvances.purpose, date: expenseAdvances.expected_date, amount: expenseAdvances.amount, status: expenseAdvances.status, created_at: expenseAdvances.created_at })
          .from(expenseAdvances)
          .innerJoin(employees, eq(employees.id, expenseAdvances.employee_id))
          .where(and(mine, waiting.advances))
          .orderBy(asc(expenseAdvances.created_at)),
  ]);
  return { leaves, corrections, claims, advances };
}

// How many of each are waiting (dashboard)
export async function approvalCounts(companyId: number, managerId: number) {
  const off = await disabledModules(companyId);
  const mine = reportsTo(companyId, managerId);
  const [leaves, corrections, claims, advances] = await Promise.all([
    off.has("leave") ? null : db.select({ n: count() }).from(leaveRequests).innerJoin(employees, eq(employees.id, leaveRequests.employee_id)).where(and(mine, waiting.leaves)),
    off.has("attendance") ? null : db.select({ n: count() }).from(attendanceCorrections).innerJoin(employees, eq(employees.id, attendanceCorrections.employee_id)).where(and(mine, waiting.corrections)),
    off.has("expense") ? null : db.select({ n: count() }).from(expenseClaims).innerJoin(employees, eq(employees.id, expenseClaims.employee_id)).where(and(mine, waiting.claims)),
    off.has("expense") ? null : db.select({ n: count() }).from(expenseAdvances).innerJoin(employees, eq(employees.id, expenseAdvances.employee_id)).where(and(mine, waiting.advances)),
  ]);
  return {
    leaves: leaves && leaves[0]!.n,
    corrections: corrections && corrections[0]!.n,
    expenses: claims && advances && claims[0]!.n + advances[0]!.n,
  };
}
