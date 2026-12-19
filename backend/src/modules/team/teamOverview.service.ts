// The manager's dashboard, one member's work profile, and the team calendar
import { and, eq, gte, inArray, isNotNull, lt, lte, sql } from "drizzle-orm";
import { db } from "../../config/db.js";
import { attendance, employees, leaveRequests, leaveTypes, tickets, ticketStatuses } from "../../db/schema.js";
import { localDate, monthBounds } from "../../utils/workday.js";
import { workCalendar } from "../companies/workCalendar.js";
import { getEmployeeById } from "../employees/employees.service.js";
import { findDayOffHoliday, findHolidaysInRange } from "../holidays/holidays.service.js";
import { getBalances } from "../leaves/leaveBalance.service.js";
import { disabledModules } from "../pages/access.service.js";
import { isFinished } from "../tickets/tickets.service.js";
import { approvalCounts } from "./teamApprovals.service.js";
import { assertInTeam, inTeam } from "./teamAccess.js";
import { myTeam } from "./team.service.js";

const UPCOMING_DAYS = 30;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// The next date a birthday falls on, without the birth year (29 Feb → 1 Mar in other years)
function nextBirthday(dob: string, today: string) {
  const onYear = (y: number) => new Date(Date.UTC(y, Number(dob.slice(5, 7)) - 1, Number(dob.slice(8, 10)))).toISOString().slice(0, 10);
  const year = Number(today.slice(0, 4));
  return onYear(year) >= today ? onYear(year) : onYear(year + 1);
}

// GET /api/team/overview
export async function teamOverview(companyId: number, managerId: number) {
  const today = localDate();
  const until = addDays(today, UPCOMING_DAYS);
  const off = await disabledModules(companyId);
  const [team, approvals, cal, holiday, dates, overdue] = await Promise.all([
    myTeam(companyId, managerId),
    approvalCounts(companyId, managerId),
    workCalendar(companyId),
    findDayOffHoliday(companyId, today),
    db
      .select({ id: employees.id, name: employees.name, dob: employees.date_of_birth, probation_end: employees.probation_end_date, probation_status: employees.probation_status })
      .from(employees)
      .where(inTeam(companyId, managerId)),
    off.has("tickets")
      ? null
      : db
          .select({ id: tickets.id, code: tickets.code, title: tickets.title, due_date: tickets.due_date, assignee: employees.name })
          .from(tickets)
          .innerJoin(employees, and(eq(employees.id, tickets.assigned_to), inTeam(companyId, managerId)))
          .innerJoin(ticketStatuses, eq(ticketStatuses.id, tickets.status_id))
          .where(and(eq(tickets.company_id, companyId), isNotNull(tickets.due_date), lt(tickets.due_date, today), sql`not ${isFinished}`))
          .orderBy(tickets.due_date),
  ]);
  const birthdays = dates
    .flatMap((d) => (d.dob ? [{ id: d.id, name: d.name, date: nextBirthday(d.dob, today) }] : []))
    .filter((b) => b.date <= until)
    .sort((a, b) => a.date.localeCompare(b.date));
  // Overdue probation shows too: it still needs a decision
  const probation = dates
    .filter((d) => d.probation_end && d.probation_end <= until && (d.probation_status === "on_probation" || d.probation_status === "extended"))
    .map((d) => ({ id: d.id, name: d.name, date: d.probation_end! }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    date: today,
    workingDay: !holiday && !cal.isWeeklyOff(today),
    holiday: holiday?.name ?? null,
    members: team.members,
    approvals,
    overdueTickets: overdue && { total: overdue.length, tickets: overdue.slice(0, 5) },
    upcoming: { birthdays, probation },
  };
}

// GET /api/team/members/:id — work details only. Columns are listed one by one so salary, bank,
// PAN / Aadhaar, personal contact, address and documents can never slip in.
export async function teamMemberDetail(companyId: number, managerId: number, id: number) {
  await assertInTeam(companyId, managerId, id);
  const e = await getEmployeeById(companyId, id);
  const off = await disabledModules(companyId);
  const today = localDate();
  const { from } = monthBounds(today.slice(0, 7));
  const [month, leaves, balances] = await Promise.all([
    off.has("attendance")
      ? null
      : db
          .select({
            present: sql<number>`(count(*) filter (where ${attendance.status} = 'present'))::int`,
            half: sql<number>`(count(*) filter (where ${attendance.status} = 'half'))::int`,
            late: sql<number>`(count(*) filter (where coalesce(${attendance.late_minutes}, 0) > 0))::int`,
          })
          .from(attendance)
          .where(and(eq(attendance.company_id, companyId), eq(attendance.employee_id, id), gte(attendance.date, from), lte(attendance.date, today))),
    off.has("leave") ? null : leavesBetween(companyId, [id], today, addDays(today, 90)),
    off.has("leave") ? null : getBalances(companyId, e, today),
  ]);
  return {
    member: {
      id: e.id,
      name: e.name,
      employee_code: e.employee_code,
      photo_url: e.photo_url,
      email: e.email,
      designation: e.designation,
      department: e.department,
      branch: e.branch,
      shift: e.shift,
      employment_type: e.employment_type,
      status: e.status,
      join_date: e.join_date,
      exit_date: e.exit_date,
      probation_status: e.probation_status,
      probation_end_date: e.probation_end_date,
    },
    month: month && month[0],
    balances: balances && balances.types.map((b) => ({ code: b.code, name: b.name, unlimited: b.unlimited, used: b.used, available: b.available })),
    leaves,
  };
}

// Approved and waiting leave of these people that touches the dates
function leavesBetween(companyId: number, ids: number[], from: string, to: string) {
  return db
    .select({
      id: leaveRequests.id,
      employee_id: leaveRequests.employee_id,
      from_date: leaveRequests.from_date,
      to_date: leaveRequests.to_date,
      half_day: leaveRequests.half_day,
      status: leaveRequests.status,
      type_name: leaveTypes.name,
      color: leaveTypes.color,
    })
    .from(leaveRequests)
    .leftJoin(leaveTypes, and(eq(leaveTypes.company_id, leaveRequests.company_id), eq(leaveTypes.code, leaveRequests.leave_type)))
    .where(
      and(
        eq(leaveRequests.company_id, companyId),
        inArray(leaveRequests.employee_id, ids),
        inArray(leaveRequests.status, ["approved", "pending"]),
        lte(leaveRequests.from_date, to),
        gte(leaveRequests.to_date, from),
      ),
    )
    .orderBy(leaveRequests.from_date);
}

// GET /api/team/calendar?month=
export async function teamCalendar(companyId: number, managerId: number, month: string) {
  const { from, to } = monthBounds(month);
  const members = await db.select({ id: employees.id, name: employees.name, photo_url: employees.photo_url }).from(employees).where(inTeam(companyId, managerId)).orderBy(employees.name);
  const [cal, holidays, leaves] = await Promise.all([workCalendar(companyId), findHolidaysInRange(companyId, from, to), leavesBetween(companyId, members.map((m) => m.id), from, to)]);
  // Warn when at least 2 people and a third of the team are away (approved or asked for) on a working day
  const limit = Math.max(2, Math.ceil(members.length / 3));
  const days = Array.from({ length: Number(to.slice(8)) }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, "0")}`;
    const holiday = holidays.find((h) => h.date === date);
    const dayOff = cal.isWeeklyOff(date) || Boolean(holiday && !holiday.is_optional);
    const away = dayOff ? 0 : new Set(leaves.filter((l) => l.from_date <= date && l.to_date >= date).map((l) => l.employee_id)).size;
    return { date, dayOff, holiday: holiday ? { name: holiday.name, optional: holiday.is_optional } : null, away, crowded: away >= limit };
  });
  return { month, today: localDate(), members, days, leaves };
}
