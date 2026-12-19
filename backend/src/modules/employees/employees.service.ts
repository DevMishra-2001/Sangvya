// Every query takes companyId and includes it in the WHERE clause. This is what
// enforces multi-tenancy at the data layer — even if a stray id got through,
// these queries never touch another company's rows.
import { stamp } from "../../utils/stamp.js";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  ilike,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../../config/db.js";
import {
  branches,
  departments,
  designations,
  employees,
  roles,
  shifts,
  users,
} from "../../db/schema.js";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "../../utils/httpErrors.js";
import { syncSubscriptionQuantity } from "../billing/billing.service.js";
import { withSeats } from "../billing/seats.service.js";
import {
  assertDepartmentUsable,
  findOrCreateDepartment,
} from "../departments/departments.service.js";
import { assertShiftUsable } from "../shifts/shifts.service.js";
import { assertBranchUsable } from "../branches/branches.service.js";
import {
  assertDesignationUsable,
  findOrCreateDesignation,
} from "../designations/designations.service.js";
import { roleByKey } from "../pages/access.service.js";
import { assertRoleAssignable } from "../roles/roles.service.js";
import type { EmployeeInput, ListQuery } from "./employees.schema.js";
import { offsetOf, pageMeta } from "../../utils/pagination.js";
import { audit } from "../../utils/audit.js";

// Employee rows as the API returns them: every column + their job title and role names
const employeeColumns = {
  ...getTableColumns(employees),
  designation: designations.name,
  department: departments.name,
  shift: shifts.name,
  role: roles.name,
  branch: branches.name,
  manager_name: sql<
    string | null
  >`(select m.name from employees m where m.id = ${employees.manager_id})`,
  // Their login (if any): exists / blocked
  has_login: sql<boolean>`exists(select 1 from company_members m where m.employee_id = ${employees.id})`,
  login_blocked: sql<boolean>`coalesce((select u.is_blocked from company_members m join users u on u.id = m.user_id where m.employee_id = ${employees.id} limit 1), false)`,
};

function selectEmployees() {
  return db
    .select(employeeColumns)
    .from(employees)
    .leftJoin(designations, eq(designations.id, employees.designation_id))
    .leftJoin(departments, eq(departments.id, employees.department_id))
    .leftJoin(shifts, eq(shifts.id, employees.shift_id))
    .leftJoin(roles, eq(roles.id, employees.role_id))
    .leftJoin(branches, eq(branches.id, employees.branch_id));
}

export type Employee = typeof employees.$inferSelect & {
  designation: string | null;
  department: string | null;
  shift: string | null;
  role: string | null;
  branch: string | null;
  manager_name: string | null;
  has_login: boolean;
  login_blocked: boolean;
};

// ---- Lookups shared with other modules ----

export async function findEmployeeById(
  companyId: number,
  id: number,
): Promise<Employee | undefined> {
  const [employee] = await selectEmployees().where(
    and(eq(employees.company_id, companyId), eq(employees.id, id)),
  );
  return employee;
}

export async function getEmployeeById(
  companyId: number,
  id: number,
): Promise<Employee> {
  const employee = await findEmployeeById(companyId, id);
  if (!employee) throw new NotFoundError("Employee not found");
  return employee;
}

export function findAllEmployees(companyId: number) {
  return selectEmployees()
    .where(eq(employees.company_id, companyId))
    .orderBy(desc(employees.created_at));
}

export async function countEmployees(companyId: number) {
  // Billed seats: everyone who hasn't left
  const [row] = await db
    .select({ n: count() })
    .from(employees)
    .where(
      and(eq(employees.company_id, companyId), ne(employees.status, "exited")),
    );
  return row.n;
}

// Employees whose "Reports to" is the given employee (a manager's team)
export function findReports(companyId: number, managerId: number) {
  return selectEmployees()
    .where(
      and(
        eq(employees.company_id, companyId),
        eq(employees.manager_id, managerId),
      ),
    )
    .orderBy(asc(employees.name));
}

// Employee plus whoever they report to. Manager email falls back to the
// manager's login email when their employee record has none.
export async function findEmployeeWithManager(companyId: number, id: number) {
  const manager = alias(employees, "m");
  const [row] = await db
    .select({
      name: employees.name,
      manager_name: manager.name,
      manager_email: sql<
        string | null
      >`coalesce(${manager.email}, ${users.email})`,
    })
    .from(employees)
    .leftJoin(manager, eq(manager.id, employees.manager_id))
    .leftJoin(users, eq(users.employee_id, manager.id))
    .where(and(eq(employees.company_id, companyId), eq(employees.id, id)));
  return row;
}

// Inserts the employee if a paid seat is free, and keeps billing in step with the new headcount
export async function insertEmployee(
  companyId: number,
  values: Omit<typeof employees.$inferInsert, "company_id">,
) {
  const [created] = await withSeats(companyId, 1, (tx) =>
    tx
      .insert(employees)
      .values({ ...values, company_id: companyId })
      .returning({ id: employees.id }),
  );
  await syncSubscriptionQuantity(companyId);
  return getEmployeeById(companyId, created.id);
}

// ---- Employees page ----

// The "reports to" manager must be a current employee of this company, and not someone below this employee
// (A → B → A would leave both without anyone above them). An exited manager already set can stay until changed.
async function assertValidManager(
  companyId: number,
  managerId: number | null | undefined,
  employee: { id: number; manager_id: number | null } | null = null,
) {
  if (!managerId || managerId === employee?.manager_id) return;
  if (managerId === employee?.id)
    throw new BadRequestError("An employee can't report to themselves");
  const manager = await findEmployeeById(companyId, managerId);
  if (!manager) throw new BadRequestError("Manager not found");
  if (manager.status === "exited")
    throw new BadRequestError(`${manager.name} has left the company — pick another manager`);
  if (employee && (await reportsUpTo(companyId, managerId, employee.id)))
    throw new BadRequestError(`${manager.name} already reports to this employee (directly or through others) — pick another manager`);
}

// Is `targetId` somewhere above `employeeId`? UNION (not UNION ALL) stops on loops already in the data
async function reportsUpTo(companyId: number, employeeId: number, targetId: number) {
  const { rows } = await db.execute(sql`
    with recursive up as (
      select id, manager_id from employees where id = ${employeeId} and company_id = ${companyId}
      union
      select e.id, e.manager_id from employees e join up on e.id = up.manager_id where e.company_id = ${companyId}
    )
    select 1 from up where id = ${targetId} limit 1`);
  return rows.length > 0;
}

// Job title: an id from this company's list, or (older clients) a name, added if new
async function resolveDesignation(
  companyId: number,
  input: EmployeeInput,
  currentId: number | null,
): Promise<number | null> {
  if (input.designationId) {
    await assertDesignationUsable(companyId, input.designationId, currentId);
    return input.designationId;
  }
  if (input.designation)
    return (await findOrCreateDesignation(companyId, input.designation)).id;
  return null;
}

// Department: an id from this company's list, or (older clients) a name, added if new
async function resolveDepartment(
  companyId: number,
  input: EmployeeInput,
  currentId: number | null,
): Promise<number | null> {
  if (input.departmentId) {
    await assertDepartmentUsable(companyId, input.departmentId, currentId);
    return input.departmentId;
  }
  if (input.department)
    return (await findOrCreateDepartment(companyId, input.department)).id;
  return null;
}

// Role: nobody gives a role above their own (assertRoleAssignable).
// Not sent → keep the current one (a new employee starts as Employee).
async function resolveRole(
  companyId: number,
  actor: Express.AuthUser,
  input: EmployeeInput,
  currentId: number | null,
  isNew: boolean,
): Promise<number | null> {
  if (input.roleId === undefined)
    return isNew ? ((await roleByKey("employee"))?.id ?? null) : currentId;
  const id = input.roleId;
  if (id) await assertRoleAssignable(actor, companyId, id, currentId);
  return id;
}

interface Current {
  branchId: number | null;
  designationId: number | null;
  departmentId: number | null;
  shiftId: number | null;
  roleId: number | null;
}

// Form values → columns. Missing optional fields are stored as NULL.
async function toColumns(
  companyId: number,
  actor: Express.AuthUser,
  input: EmployeeInput,
  current: Current | null = null,
) {
  return {
    name: input.name,
    designation_id: await resolveDesignation(
      companyId,
      input,
      current?.designationId ?? null,
    ),
    role_id: await resolveRole(
      companyId,
      actor,
      input,
      current?.roleId ?? null,
      current === null,
    ),
    department_id: await resolveDepartment(
      companyId,
      input,
      current?.departmentId ?? null,
    ),
    shift_id: input.shiftId
      ? (await assertShiftUsable(
          companyId,
          input.shiftId,
          current?.shiftId ?? null,
        ),
        input.shiftId)
      : null,
    email: input.email ?? null,
    join_date: input.joinDate ?? null,
    salary: input.salary == null ? null : String(input.salary),
    manager_id: input.managerId ?? null,
    date_of_birth: input.dateOfBirth ?? null,
    ol_quota: input.olQuota == null ? null : String(input.olQuota),
    employee_code: input.employeeCode || null,
    photo_url: input.photoUrl ?? null,
    phone: input.phone?.trim() || null,
    gender: input.gender ?? null,
    address: input.address?.trim() || null,
    employment_type: input.employmentType,
    emergency_contact_name: input.emergencyContactName?.trim() || null,
    emergency_contact_phone: input.emergencyContactPhone?.trim() || null,
    emergency_contact_relation: input.emergencyContactRelation ?? null,
    personal_email: input.personalEmail ?? null,
    marital_status: input.maritalStatus ?? null,
    blood_group: input.bloodGroup ?? null,
    nationality: input.nationality ?? null,
    address_line2: input.addressLine2 ?? null,
    city: input.city ?? null,
    state: input.state ?? null,
    postal_code: input.postalCode ?? null,
    country: input.country ?? null,
    branch_id: input.branchId
      ? (await assertBranchUsable(
          companyId,
          input.branchId,
          current?.branchId ?? null,
        ),
        input.branchId)
      : null,
    business_unit: input.businessUnit ?? null,
    work_mode: input.workMode ?? null,
    probation_end_date: input.probationEndDate ?? null,
  };
}

export async function setEmployeePhoto(
  companyId: number,
  id: number,
  photoUrl: string | null,
) {
  await db
    .update(employees)
    .set({ photo_url: photoUrl })
    .where(and(eq(employees.company_id, companyId), eq(employees.id, id)));
}

export async function listEmployees(companyId: number) {
  return { employees: await findAllEmployees(companyId) };
}

// One page of the Employees table: search (name / code / email / designation), status, department
export async function listEmployeesPage(
  companyId: number,
  q: ListQuery & { page: number },
) {
  const filters = [eq(employees.company_id, companyId)];
  if (q.status === "current") filters.push(ne(employees.status, "exited"));
  else if (q.status !== "all") filters.push(eq(employees.status, q.status));
  if (q.department === "none") filters.push(isNull(employees.department_id));
  else if (q.department)
    filters.push(eq(employees.department_id, q.department));
  if (q.search) {
    const like = `%${q.search.replace(/[%_\\]/g, "\\$&")}%`;
    filters.push(
      or(
        ilike(employees.name, like),
        ilike(employees.employee_code, like),
        ilike(employees.email, like),
        ilike(designations.name, like),
      )!,
    );
  }
  const where = and(...filters);
  const [rows, [{ n }]] = await Promise.all([
    selectEmployees()
      .where(where)
      .orderBy(asc(employees.name), asc(employees.id))
      .limit(q.limit)
      .offset(offsetOf(q.page, q.limit)),
    db
      .select({ n: count() })
      .from(employees)
      .leftJoin(designations, eq(designations.id, employees.designation_id))
      .where(where),
  ]);
  return { employees: rows, ...pageMeta(q.page, q.limit, n) };
}

function assertDates(input: EmployeeInput) {
  if (
    input.probationEndDate &&
    input.joinDate &&
    input.probationEndDate <= input.joinDate
  )
    throw new BadRequestError("Probation end must be after the joining date");
}

export async function createEmployee(
  companyId: number,
  actor: Express.AuthUser,
  input: EmployeeInput,
) {
  assertDates(input);
  await assertValidManager(companyId, input.managerId);
  const employee = await insertEmployee(companyId, {
    ...(await toColumns(companyId, actor, input)),
    ...stamp.created(actor),
  });
  audit(actor, {
    companyId,
    action: "employee.created",
    target: ["employee", employee.id],
    summary: `Added the employee ${employee.name}`,
  });
  return { employee };
}

export async function updateEmployee(
  companyId: number,
  actor: Express.AuthUser,
  id: number,
  input: EmployeeInput,
) {
  const existing = await getEmployeeById(companyId, id);
  assertDates(input);
  await assertValidManager(companyId, input.managerId, existing);
  // Changing your own role could lock you out — someone above you does it
  if (
    id === actor.employeeId &&
    !actor.isSuperadmin &&
    input.roleId !== undefined &&
    input.roleId !== existing.role_id
  ) {
    throw new BadRequestError("You can't change your own role");
  }
  // Nobody edits someone ranked above them (their role could be changed)
  if (!actor.isSuperadmin && existing.role_id) {
    const [current] = await db
      .select({ level: roles.level })
      .from(roles)
      .where(eq(roles.id, existing.role_id));
    if (current && current.level > actor.level)
      throw new ForbiddenError("You can't edit someone with a higher role");
  }

  await db
    .update(employees)
    .set(
      {
        ...(await toColumns(companyId, actor, input, {
          branchId: existing.branch_id,
          designationId: existing.designation_id,
          departmentId: existing.department_id,
          shiftId: existing.shift_id,
          roleId: existing.role_id,
        })),
        ...stamp.updated(actor),
      },
    )
    .where(and(eq(employees.company_id, companyId), eq(employees.id, id)));
  const employee = await getEmployeeById(companyId, id);
  audit(actor, {
    companyId,
    action: "employee.updated",
    target: ["employee", id],
    summary: `Updated ${employee.name}'s details`,
  });
  if (employee.role_id !== existing.role_id) {
    const names = await db
      .select({ id: roles.id, name: roles.name })
      .from(roles);
    const roleName = (rid: number | null) =>
      names.find((r) => r.id === rid)?.name ?? "none";
    audit(actor, {
      companyId,
      action: "employee.role_changed",
      target: ["employee", id],
      summary: `Changed ${employee.name}'s role from ${roleName(existing.role_id)} to ${roleName(employee.role_id)}`,
      meta: { from: existing.role_id, to: employee.role_id },
    });
  }
  return { employee };
}

export async function deleteEmployee(
  companyId: number,
  actor: Express.AuthUser,
  id: number,
) {
  const [deleted] = await db
    .delete(employees)
    .where(and(eq(employees.company_id, companyId), eq(employees.id, id)))
    .returning({ id: employees.id, name: employees.name });
  if (!deleted) throw new NotFoundError("Employee not found");
  audit(actor, {
    companyId,
    action: "employee.removed",
    target: ["employee", id],
    summary: `Removed the employee ${deleted.name}`,
  });
  await syncSubscriptionQuantity(companyId);
}
