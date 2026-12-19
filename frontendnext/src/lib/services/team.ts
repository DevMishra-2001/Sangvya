import { api } from "@/lib/api/client";
import type { EmployeeStatus, Id, ISODate, ISODateTime, MyTeam, TeamMember } from "@/lib/types";

// null anywhere below = that module is off for the company
export interface TeamOverview {
  date: ISODate;
  workingDay: boolean;
  holiday: string | null;
  members: TeamMember[];
  approvals: { leaves: number | null; corrections: number | null; expenses: number | null };
  overdueTickets: { total: number; tickets: { id: Id; code: string; title: string; due_date: ISODate; assignee: string }[] } | null;
  upcoming: { birthdays: TeamDate[]; probation: TeamDate[] };
}
export interface TeamDate {
  id: Id;
  name: string;
  date: ISODate;
}

export interface TeamLeave {
  id: Id;
  employee_id: Id;
  from_date: ISODate;
  to_date: ISODate;
  half_day: "first" | "second" | null;
  status: "approved" | "pending";
  type_name: string | null;
  color: string | null;
}

// Work details only: the API never sends salary, bank, IDs, documents or personal contact
export interface TeamMemberDetail {
  member: {
    id: Id;
    name: string;
    employee_code: string | null;
    photo_url: string | null;
    email: string | null;
    designation: string | null;
    department: string | null;
    branch: string | null;
    shift: string | null;
    employment_type: string;
    status: EmployeeStatus;
    join_date: ISODate | null;
    exit_date: ISODate | null;
    probation_status: string | null;
    probation_end_date: ISODate | null;
  };
  month: { present: number; half: number; late: number } | null;
  balances: { code: string; name: string; unlimited: boolean; used: number; available: number }[] | null;
  leaves: TeamLeave[] | null;
}

interface Request {
  id: Id;
  employee_id: Id;
  employee_name: string;
  employee_photo: string | null;
  created_at: ISODateTime | null;
}
export interface LeaveApproval extends Request {
  from_date: ISODate;
  to_date: ISODate;
  half_day: "first" | "second" | null;
  reason: string | null;
  attachments: { path: string; name: string }[];
  type_name: string | null;
}
export interface CorrectionApproval extends Request {
  date: ISODate;
  punch_in: ISODateTime;
  punch_out: ISODateTime;
  current_in: ISODateTime | null;
  current_out: ISODateTime | null;
  reason: string;
}
export interface ExpenseApproval extends Request {
  title: string;
  date: ISODate | null;
  amount: string;
  status: string;
}
export interface TeamApprovals {
  leaves: LeaveApproval[] | null;
  corrections: CorrectionApproval[] | null;
  claims: ExpenseApproval[] | null;
  advances: ExpenseApproval[] | null;
}

export interface TeamCalendar {
  month: string;
  today: ISODate;
  members: { id: Id; name: string; photo_url: string | null }[];
  days: { date: ISODate; dayOff: boolean; holiday: { name: string; optional: boolean } | null; away: number; crowded: boolean }[];
  leaves: TeamLeave[];
}

// A manager's own team (/api/team): direct reports only, checked by the server on every call
export const teamService = {
  overview: async () => (await api.get<TeamOverview>("/team/overview")).data,
  members: async () => (await api.get<MyTeam>("/team/members")).data,
  member: async (id: Id) => (await api.get<TeamMemberDetail>(`/team/members/${id}`)).data,
  approvals: async () => (await api.get<TeamApprovals>("/team/approvals")).data,
  calendar: async (month: string) => (await api.get<TeamCalendar>("/team/calendar", { params: { month } })).data,
};
