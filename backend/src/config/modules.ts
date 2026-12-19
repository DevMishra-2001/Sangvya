// Everything that can be sold: plans pick from this list (Platform → Plans & payments), and the Super Admin
// can add or block one for a single company. A module a company doesn't have loses its pages (Page Master
// slugs) and permissions, so its menu items disappear and its API calls are refused.
// Everything not listed here is core: every company always has it.
// A NEW module reaches nobody until it's put in a plan or given to a company.
import type { Permission } from "./permissions.js";

export interface ModuleDef {
  key: string;
  name: string;
  description: string;
  pages: string[];
  permissions: Permission[];
  beta?: boolean; // not in trials either: only companies the Super Admin gives it to
}

// What companies from before plans keep until they pick one
const BEFORE_PLANS = new Set(["attendance", "leave", "payroll", "recruitment", "performance", "expense", "tickets", "letters", "onboarding", "exits", "probation", "assets"]);

export const MODULES: ModuleDef[] = [
  {
    key: "attendance",
    name: "Attendance",
    description: "Check in/out, shifts, late marks, corrections, team attendance and reports",
    pages: ["attendance", "my-attendance-today", "my-attendance-calendar", "my-attendance-report", "my-attendance-corrections", "shifts", "reports-attendance-register", "reports-late-arrivals", "attendance-settings"],
    permissions: ["attendance.self", "attendance.view", "attendance.mark", "shifts.manage", "reports.attendance", "attendance.settings"],
  },
  {
    key: "leave",
    name: "Leave",
    description: "Leave requests, approvals and leave policy",
    pages: ["leave", "leave-policy", "my-attendance-leaves", "my-attendance-holidays", "reports-leave-requests", "reports-leave-balances", "leave-settings", "team-calendar"],
    permissions: ["leave.apply", "leave.applyForOthers", "leave.viewAll", "leave.approve", "leave.approveUnassigned", "leavePolicy.manage", "reports.leave", "leave.settings"],
  },
  {
    key: "payroll",
    name: "Payroll",
    description: "Salary structures, payroll runs and payslips",
    pages: ["payroll", "my-payslips", "reports-payroll-register"],
    permissions: ["payroll.self", "payroll.view", "payroll.manage", "reports.payroll"],
  },
  {
    key: "recruitment",
    name: "Recruitment",
    description: "Job postings and candidates",
    pages: ["recruitment", "my-interviews"],
    permissions: ["recruitment.view", "recruitment.candidates", "recruitment.manage"],
  },
  {
    key: "performance",
    name: "Performance",
    description: "Review cycles and performance reviews",
    pages: ["performance", "my-performance"],
    permissions: ["performance.view", "performance.review", "performance.manageCycles"],
  },
  {
    key: "expense",
    name: "Expenses",
    description: "Advance requests, expense claims, approvals and reimbursement",
    pages: ["expense-advance", "expense-submit", "expense-view"],
    permissions: ["expense.self", "expense.manage"],
  },
  {
    key: "tickets",
    name: "Tickets",
    description: "Tickets with projects, categories, statuses, task tracker, calendar and time log",
    pages: ["tickets", "ticket-new", "ticket-board", "ticket-calendar", "ticket-settings"],
    permissions: ["tasks.assign", "tasks.assignAnyone", "tickets.viewAll", "tickets.settings"],
  },
  {
    key: "onboarding",
    name: "Onboarding",
    description: "Share a link so new joiners fill in their own details and documents",
    pages: [],
    permissions: ["onboarding.manage"],
  },
  {
    key: "exits",
    name: "Exit process",
    description: "Clearance checklist, full and final settlement and exit interview (marking someone as left is always possible)",
    pages: ["exits"],
    permissions: ["exits.manage"],
  },
  {
    key: "probation",
    name: "Probation",
    description: "Probation list, reminders, confirm and extend",
    pages: ["probation"],
    permissions: ["probation.manage"],
  },
  {
    key: "assets",
    name: "Assets",
    description: "Laptops, phones and other items given to employees",
    pages: ["assets"],
    permissions: ["assets.manage"],
  },
  {
    key: "letters",
    name: "HR Letters",
    description: "Letter templates on the company letterhead; offer, appointment, experience… letters for employees",
    pages: ["letters", "letter-templates", "my-letters"],
    permissions: ["letters.manage", "letters.self"],
  },
];

export const MODULE_KEYS = MODULES.map((m) => m.key);

export interface ModuleGrant {
  planModules: string[] | null; // null = no plan yet
  trial: boolean;
  overrides: Map<string, boolean>; // the Super Admin's own choice for this company
}
// Modules a company does NOT have: (its plan, or the trial / before-plans set) + added − blocked
export function modulesOff({ planModules, trial, overrides }: ModuleGrant) {
  const base = planModules ? new Set(planModules) : new Set(MODULES.filter((m) => (trial ? !m.beta : BEFORE_PLANS.has(m.key))).map((m) => m.key));
  return new Set(MODULE_KEYS.filter((k) => !(overrides.get(k) ?? base.has(k))));
}
