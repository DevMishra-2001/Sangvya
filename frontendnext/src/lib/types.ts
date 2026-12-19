// Shapes of the backend's responses. Rows come straight from the database, so
// their fields are snake_case; computed / composed objects are camelCase.
import type { Permission } from "./permissions";

export type Id = number;
export type ISODate = string; // "YYYY-MM-DD"
export type ISODateTime = string; // ISO timestamp

// ---- Auth ----
export type RoleKey = "superadmin" | "admin" | "hr" | "accountant" | "employee";

// The user's role in the current company — it decides what they can open and do
export interface UserRole {
  id: Id;
  key: RoleKey;
  name: string;
  level: number; // higher = more senior (Super Admin 5 … Employee 1)
}

export interface User {
  id: Id;
  company_id: Id | null; // null until they create (or join) a company
  employee_id: Id | null;
  name: string;
  email: string;
  font_size: number;
  theme: "light" | "dark" | "system";
  accent: string;
  menu_layout: "vertical" | "horizontal";
  created_at: ISODateTime;
  role: UserRole | null;
  is_superadmin: boolean; // the platform developer: sees every page
  permissions: Permission[];
  team_size: number; // people who report to me (0 = not a manager)
  modules?: string[]; // modules on for this company (attendance, leave, payroll, recruitment, performance)
  must_change_password: boolean; // logging in with a temporary password set by their admin
}

// A page the user can open (Page Master). url null = a menu group.
export interface AppPage {
  id: Id;
  name: string;
  slug: string;
  url: string | null;
  icon: string | null;
  parent_id: Id | null;
  sort_order: number;
  show_in_menu: boolean;
}

// A page as the Page Master edits it
export interface PageRow extends AppPage {
  is_active: boolean;
  role_ids: Id[];
}

// My own employee record (profile panel)
export interface MyProfile {
  id: Id;
  name: string;
  email: string | null;
  code: string | null;
  designation: string | null;
  department: string | null;
  joinDate: ISODate | null;
  dateOfBirth: ISODate | null;
  photoUrl: string | null;
  manager: { id: Id; name: string } | null;
}

export interface SessionInfo {
  accessTtlMin: number;
  idleMin: number;
}

export interface Company {
  id: Id;
  name: string;
  industry: string | null;
  logo_url: string | null;
  employee_range?: string | null;
  website?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postal_code?: string | null;
  status?: "active" | "suspended";
  verification_status?: VerificationStatus;
  // Full details (Company settings page)
  legal_name?: string | null;
  business_type?: string | null;
  year_established?: number | null;
  office_locations?: string | null;
  timezone?: string | null;
  pan?: string | null;
  gstin?: string | null;
  cin_llpin?: string | null;
  tan?: string | null;
  billing_address?: string | null;
  work_days?: string | null;
  office_start?: string | null;
  office_end?: string | null;
  attendance_mode?: string | null;
  leave_year?: string | null;
  fiscal_year_start?: number | null;
  currency?: string | null;
  employee_id_prefix?: string | null;
  employee_code_format?: string;
  employee_code_digits?: number;
}

// A company office / branch; office check-ins must be inside its radius
// Who added / last changed a record (Created By / Updated By)
export interface AuditNames {
  created_at?: ISODateTime | null;
  created_by_name?: string | null;
  updated_at?: ISODateTime | null;
  updated_by_name?: string | null;
}

export interface Branch extends AuditNames {
  id: Id;
  name: string;
  code: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  phone: string | null;
  email: string | null;
  latitude: number | null;
  longitude: number | null;
  radius_m: number;
  geofence_enabled: boolean;
  is_head_office: boolean;
  is_active: boolean;
  employee_count: number;
}

// ---- Platform companies (Super Admin) ----
export type VerificationStatus =
  | "unverified"
  | "pending"
  | "verified"
  | "rejected";
export type CompanyStatus = "active" | "suspended";

export interface PlatformCompany {
  id: Id;
  name: string;
  legal_name: string | null;
  logo_url: string | null;
  industry: string | null;
  business_type: string | null;
  employee_range: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  created_at: ISODateTime;
  verification_status: VerificationStatus;
  status: CompanyStatus;
  employee_count: number;
  user_count: number;
  owners: { name: string; email: string }[];
  subscription_status: string | null; // trial | active | past_due | cancelled
  trial_ends_at: ISODateTime | null;
  current_period_end: ISODateTime | null;
  pricing_mode: PricingMode | null;
  price_per_employee: string | null;
  min_monthly: string | null; // 0 = no minimum
  price_slabs: PriceSlab[] | null;
  monthly_amount: string | null;
  plan_id: Id | null;
  plan_name: string | null;
  paid_seats: number | null;
  trial_seats: number | null;
  discount_percent: number | null;
  billing_interval: BillingInterval | null;
  cancel_at_period_end: boolean | null;
  has_autopay: boolean | null;
  seats: number | null;
  active_users_7d: number;
  last_active_at: ISODateTime | null;
  checkins_today: number;
}

// Everything about one company, tax IDs included
export interface PlatformCompanyDetail extends PlatformCompany {
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  postal_code: string | null;
  year_established: number | null;
  office_locations: string | null;
  timezone: string | null;
  pan: string | null;
  gstin: string | null;
  cin_llpin: string | null;
  tan: string | null;
  billing_address: string | null;
  verification_notes: string | null;
  verified_at: ISODateTime | null;
  status_reason: string | null;
  status_changed_at: ISODateTime | null;
  work_days: string | null;
  office_start: string | null;
  office_end: string | null;
  attendance_mode: string | null;
  leave_year: string | null;
  fiscal_year_start: number | null;
  currency: string | null;
  employee_id_prefix: string | null;
  admin_notes: string | null;
}

export interface CompanyListItem extends Pick<
  Company,
  "id" | "name" | "industry" | "logo_url"
> {
  current: boolean;
}

export interface AuthResponse {
  user: User;
  company: Company | null;
  pages: AppPage[]; // loaded once with login / me — the sidebar and page guard use it
  session: SessionInfo;
  platform?: PlatformInfo;
  subscription?: SubscriptionAccess | null;
}

// Can the company use the app? (trial running / plan paid) — when not, only Billing works
export interface SubscriptionAccess {
  usable: boolean;
  status: string | null;
  reason: "trial_ended" | "payment_failed" | "cancelled" | null;
  trialEndsAt: string | null;
  periodEnd: string | null;
}

// Super Admin's banner + support contact, sent with login / me
export interface PlatformInfo {
  banner: { text: string; tone: "info" | "warning" | "danger" } | null;
  supportEmail: string | null;
  supportPhone: string | null;
}

// ---- Designations ----
// ---- Roles (access) ----
export interface Role {
  id: Id;
  key: RoleKey;
  name: string;
  level: number;
  is_active: boolean; // inactive = can't be given to anyone new
  employee_count: number; // in the current company
  company_id: Id | null; // null = built-in role; set = this company's custom role
  description: string | null;
}

// Custom roles page: the company's roles, bases to start from, pages to pick
export interface CustomRole {
  id: Id;
  name: string;
  description: string | null;
  base: "hr" | "accountant" | "employee";
  is_active: boolean;
  employee_count: number;
  page_ids: number[];
}

export interface CustomRolesData {
  roles: CustomRole[];
  bases: { key: CustomRole["base"]; name: string; page_ids: number[] }[];
  pages: { id: number; name: string; slug: string; group: string | null }[];
}

// A company's job title — shown on profiles, no effect on access
export interface Designation extends AuditNames {
  id: Id;
  name: string;
  is_active: boolean; // inactive = not offered for new employees
  employee_count: number;
}

export interface Department extends AuditNames {
  id: Id;
  name: string;
  code: string | null; // short code, e.g. ENG
  head_id: Id | null; // the employee who heads it
  head_name: string | null;
  is_active: boolean; // inactive = not offered for new employees
  employee_count: number;
}

// ---- Admins (Super Admin) ----
// A company owner's login:
//   invited → link sent, not activated yet · expired → link expired, resend it
//   setup → activated, setting up their company · active → has a company
export interface AdminRow {
  id: Id;
  name: string;
  email: string;
  created_at: ISODateTime;
  activated_at: ISODateTime | null;
  companies: { id: Id; name: string }[];
  status: "invited" | "expired" | "setup" | "active";
  invite_expires_at: ISODateTime | null;
}

// ---- Users & roles ----
export interface UserRow {
  id: Id;
  company_id: Id;
  employee_id: Id | null;
  name: string;
  email: string;
  is_superadmin: boolean;
  created_at: ISODateTime;
  employee_name: string | null;
  role: string | null; // from the linked employee — decides their access
  role_level: number | null;
}

// ---- Employees ----
export interface Employee extends AuditNames {
  id: Id;
  company_id: Id;
  name: string;
  designation_id: Id | null;
  designation: string | null; // job title
  role_id: Id | null;
  role: string | null; // role name — decides their access
  department_id: Id | null;
  department: string | null; // department name
  shift_id: Id | null; // null = the company's default shift
  shift: string | null;
  email: string | null;
  join_date: ISODate | null;
  salary: string | null;
  manager_id: Id | null;
  date_of_birth: ISODate | null;
  ol_quota: string | null;
  employee_code: string | null;
  photo_url: string | null;
  phone: string | null;
  gender: "male" | "female" | "other" | null;
  address: string | null;
  has_login: boolean; // can log in (Users page / password in the employee form)
  login_blocked: boolean;
  employment_type: EmploymentType;
  status: EmployeeStatus; // active | notice (leaving on exit_date) | exited
  exit_date: ISODate | null; // last working day
  exit_reason: ExitReason | null;
  exit_notes: string | null;
  exited_at: ISODateTime | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relation: string | null;
  personal_email: string | null;
  marital_status: "single" | "married" | "divorced" | "widowed" | null;
  blood_group: string | null;
  nationality: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  branch_id: Id | null;
  branch: string | null;
  manager_name?: string | null;
  business_unit: string | null;
  work_mode: "office" | "remote" | "hybrid" | "field" | null;
  probation_end_date: ISODate | null;
  probation_status:
    | "on_probation"
    | "extended"
    | "confirmed"
    | "not_confirmed"
    | null;
  confirmed_on: ISODate | null;
  created_at: ISODateTime;
}

// Statutory IDs + bank (HR / Admin only)
export interface EmployeePrivate {
  pan: string | null;
  aadhaar: string | null;
  uan: string | null;
  pf_number: string | null;
  esi_number: string | null;
  passport_number: string | null;
  bank_name: string | null;
  bank_branch: string | null;
  ifsc: string | null;
  account_number: string | null;
  account_holder: string | null;
  account_type: "savings" | "current" | "salary" | null;
}

export interface OnboardingLinkStatus {
  id: Id;
  expires_at: ISODateTime;
  submitted_at: ISODateTime | null;
  revoked_at: ISODateTime | null;
  created_at: ISODateTime;
}

// The public self-onboarding form
export interface OnboardingForm {
  company: { name: string; logo_url: string | null } | null;
  expiresAt: ISODateTime;
  employee: {
    name: string;
    email: string | null;
    designation: string | null;
    department: string | null;
    join_date: ISODate | null;
    employee_code: string | null;
  };
  details: Record<string, string | null>;
  privateOnFile: Record<string, boolean>;
  privateValues?: Record<string, string | null>;
  privateMasked?: Record<string, string | null>;
  documents: {
    id: Id;
    name: string;
    category: DocumentCategory;
    file_name: string;
    created_at: ISODateTime;
  }[];
}

export type EmploymentType = "full_time" | "part_time" | "contract" | "intern";
export type EmployeeStatus = "active" | "notice" | "exited";
export type ExitReason =
  | "resigned"
  | "terminated"
  | "retired"
  | "contract_end"
  | "absconded"
  | "other";
export type DocumentCategory =
  | "pan_card"
  | "aadhaar"
  | "passport"
  | "photo"
  | "id_proof"
  | "address_proof"
  | "education"
  | "experience"
  | "previous_payslip"
  | "bank_proof"
  | "offer_letter"
  | "contract"
  | "payslip"
  | "other";

// A file on an employee's record (opened through a short-lived link)
export interface EmployeeDocument {
  id: Id;
  employee_id: Id;
  name: string;
  category: DocumentCategory;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by_name: string | null;
  created_at: ISODateTime;
}

// ---- Attendance (HR) ----
export type AttendanceStatus = "present" | "absent" | "half";

export interface AttendanceRow {
  id: Id;
  employee_id: Id;
  date: ISODate;
  status: AttendanceStatus;
  employee_name?: string;
}

// ---- Self-service attendance ----
// Where a punch happened, from the browser's GPS (null if not shared)
export interface PunchGeo {
  lat: number;
  lng: number;
  accuracy: number | null;
}

export interface WorkSession {
  in: ISODateTime;
  inLocation: string | null;
  inRemarks: string | null;
  inGeo: PunchGeo | null;
  inPhoto: string | null;
  out: ISODateTime | null;
  outLocation: string | null;
  outRemarks: string | null;
  outGeo: PunchGeo | null;
  outPhoto: string | null;
}

export interface AttendanceDay {
  id: Id;
  date: ISODate;
  status: string;
  punchIn: ISODateTime | null;
  punchOut: ISODateTime | null;
  punchInLocation: string | null;
  punchInRemarks: string | null;
  punchOutLocation: string | null;
  punchOutRemarks: string | null;
  breaks: { start: ISODateTime; end: ISODateTime | null }[];
  sessions: WorkSession[];
  totalMinutes: number;
  breakMinutes: number;
  workMinutes: number;
  onBreak: boolean;
  shortDay: boolean;
  longBreak: boolean;
  overtimeMinutes?: number; // beyond the required time, when the company counts overtime
  lateMinutes: number | null; // minutes late at the first check-in (0 = on time)
}

// From the employee's shift
export interface WorkRules {
  requiredMinutes: number;
  maxBreakMinutes: number;
  shiftName?: string;
  start?: string; // "09:00"
  end?: string;
  graceMinutes?: number;
}

export interface Holiday extends AuditNames {
  id: Id;
  date: ISODate;
  name: string;
  is_optional?: boolean; // optional holiday: a working day unless taken with OL
}

// A leave type code from the company's Leave Settings (cl, sl, ol, el, comp_off, lop or its own)
export type LeaveType = string;
export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface Leave {
  id: Id;
  employee_id: Id;
  from_date: ISODate;
  to_date: ISODate;
  reason: string | null;
  status: LeaveStatus;
  leave_type: LeaveType;
  created_at: ISODateTime;
  reviewed_at: ISODateTime | null;
  employee_name?: string;
  reviewed_by_name?: string | null;
  half_day?: "first" | "second" | null; // a half-day leave (counts 0.5)
  review_note?: string | null; // the approver's note
  cancelled_at?: ISODateTime | null;
  manager_id?: Id | null;
  manager_name?: string | null; // their reporting manager
  approver?: "manager" | "hr"; // who decides: the manager, or HR when there's none (or they left)
  can_decide?: boolean; // can I approve / reject it
  leave_type_name?: string | null; // the company's own name / short name / colour for the type
  leave_type_short?: string | null;
  leave_type_color?: string | null;
  attachments?: { path: string; name: string }[];
}

export interface Balance {
  quota: number;
  used: number;
  available: number;
  code?: string;
  name?: string;
  short?: string;
  color?: string;
  kind?: "quota" | "comp_off" | "unpaid";
  period?: "year" | "month" | "none";
  unlimited?: boolean; // no quota: only the days used are shown
  carriedForward?: number;
  month?: string;
  earnedDates?: ISODate[];
  validDays?: number;
}

// Keyed by leave type code (cl, sl, …) + the same list in the company's order
export type Balances = {
  financialYear: { start: ISODate; end: ISODate };
  leaveYear?: { start: ISODate; end: ISODate; kind: "calendar" | "financial" };
  types: Balance[];
} & { [code: string]: Balance | undefined };

export interface TodayResponse {
  date: ISODate;
  isWeeklyOff?: boolean;
  isSunday: boolean; // = isWeeklyOff (kept for older code)
  holiday: Holiday | null;
  day: AttendanceDay | null;
  rules: WorkRules;
  // What check-in / check-out must include (Attendance Settings)
  checkIn?: { photo: "required" | "optional" | "off"; location: "required" | "optional" };
}

export interface CalendarResponse {
  month: string;
  today: ISODate;
  employee: { id: Id; name: string };
  days: AttendanceDay[];
  holidays: Holiday[];
  leaves: Leave[];
  balances: Balances;
  rules: WorkRules;
  weeklyOffs?: number[]; // day numbers, 0 = Sunday
  offSaturdays?: number[]; // Saturdays off by week of the month, e.g. [2, 4]
}

export type DayFlag =
  | "online"
  | "offline"
  | "leave_off"
  | "missing"
  | "short"
  | "forced_short"
  | "long_break"
  | "forced_long_break";

export interface AttendanceDayResponse {
  date: ISODate;
  today: ISODate;
  employee: { id: Id; name: string; code: string | null };
  day: AttendanceDay | null;
  holiday: Holiday | null;
  leaves: Leave[];
  flags: DayFlag[];
  status: DayFlag | "none";
  locations: string[];
  rules: WorkRules;
}

export interface MonthLeave extends Leave {
  days: number;
  monthFrom: ISODate;
  monthTo: ISODate;
}

export interface MyLeavesResponse {
  month: string;
  employee: { id: Id; name: string };
  leaves: MonthLeave[];
}

export interface LeavePolicy {
  cl_per_year: number;
  sl_per_year: number;
  ol_per_year: number;
  el_per_month: number;
  comp_off_valid_days: number;
}

// ---- Announcements ----
export interface Announcement {
  id: Id;
  title: string;
  message: string | null;
  created_by: Id | null;
  created_by_name: string | null;
  created_at: ISODateTime;
  canDelete: boolean;
}

export interface Birthday {
  employeeId: Id;
  name: string;
  designation: string | null;
}

// ---- Payroll ----
export interface PayLine {
  label: string;
  amount: number;
}
export interface PayItemLine extends PayLine {
  category: string;
  loanId?: number;
}

export interface SalaryStructure {
  id: Id;
  employee_id: Id;
  basic: string;
  hra: string;
  allowances: string;
  components: PayLine[];
  ctc_annual: string | null;
  note: string | null;
  effective_from: ISODate;
  employee_name?: string;
  created_by_name?: string | null;
  created_at?: ISODateTime;
}

export interface PayrollRun {
  id: Id;
  month: number;
  year: number;
  status: "draft" | "finalized"; // draft: can recalculate / delete
  run_at: ISODateTime;
  finalized_at: ISODateTime | null;
  finalized_by_name: string | null;
  employee_count: number;
  total_gross: string;
  total_net: string;
}

export interface CtcTemplate {
  basicPct: number;
  hraPctOfBasic: number;
  conveyance: number;
  medical: number;
}

export interface PayrollSettings {
  pfEnabled: boolean;
  esiEnabled: boolean;
  ptEnabled: boolean;
  tdsEnabled: boolean;
  pfCeiling: boolean;
  ctcTemplate: CtcTemplate;
}

export type PayrollItemCategory = "bonus" | "incentive" | "arrears" | "overtime" | "reimbursement" | "other_earning" | "advance_recovery" | "fine" | "other_deduction";

export interface PayrollAdjustment {
  id: Id;
  employee_id: Id;
  employee_name: string;
  kind: "earning" | "deduction";
  category: PayrollItemCategory;
  label: string;
  amount: string;
  source_type: string | null;
  created_by_name: string | null;
}

export interface LopOverride {
  employee_id: Id;
  employee_name: string;
  lop_days: string;
  note: string | null;
}

export interface PayrollRunTotals {
  gross: number;
  net: number;
  additions: number;
  reimbursements: number;
  pfEmployee: number;
  pfEmployer: number;
  esiEmployee: number;
  esiEmployer: number;
  pt: number;
  tds: number;
  otherDeductions: number;
  lopDays: number;
  employerCost: number;
}

export interface EmployeeLoan {
  id: Id;
  employee_id: Id;
  employee_name: string;
  employee_code: string | null;
  kind: "loan" | "salary_advance";
  principal: string;
  emi: string;
  start_month: string;
  recovered: string;
  balance: string;
  status: "active" | "closed" | "cancelled";
  reason: string | null;
  source_type: string | null;
  created_at: ISODateTime;
}

// GET /me/payslips
export interface MyPayslip {
  id: Id;
  month: number;
  year: number;
  gross: string;
  total_deductions: string;
  net_pay: string;
  paid_days: string;
  lop_days: string;
  total_days: number;
  basic: string;
  hra: string;
  allowances: string;
  pf_employee: string;
  esi_employee: string;
  professional_tax: string;
  tds: string;
  earnings: PayLine[];
  addition_lines: PayItemLine[];
  deduction_lines: PayItemLine[];
  additions: string;
  reimbursements: string;
  other_deductions: string;
}

export interface Payslip {
  id: Id;
  employee_id: Id;
  employee_name: string;
  designation: string | null;
  paid_days: string;
  lop_days: string;
  total_days: number;
  gross: string;
  pf_employee: string;
  pf_employer: string;
  esi_employee: string;
  esi_employer: string;
  professional_tax: string;
  tds: string;
  total_deductions: string;
  net_pay: string;
  earnings: PayLine[];
  addition_lines: PayItemLine[];
  deduction_lines: PayItemLine[];
  additions: string;
  reimbursements: string;
  other_deductions: string;
}

// ---- Recruitment ----
export type CandidateStage = "applied" | "screening" | "interview" | "offer" | "hired" | "rejected";
export type JobStatus = "draft" | "open" | "on_hold" | "closed";
export type CandidateSource = "referral" | "linkedin" | "naukri" | "website" | "walk_in" | "agency" | "other";

export interface JobPosting {
  id: Id;
  title: string;
  department: string | null;
  location: string | null;
  description: string | null;
  status: JobStatus;
  employment_type: EmploymentType | null;
  experience_min: number | null;
  experience_max: number | null;
  salary_min: string | null;
  salary_max: string | null;
  openings: number;
  skills: string | null;
  hiring_manager_id: Id | null;
  hiring_manager_name: string | null;
  closes_on: ISODate | null;
  created_at: ISODateTime;
  candidate_count: number;
  hired_count: number;
  stage_counts: Partial<Record<CandidateStage, number>>;
}

export interface Candidate {
  id: Id;
  job_posting_id: Id;
  job_title: string;
  name: string;
  email: string | null;
  phone: string | null;
  stage: CandidateStage;
  notes: string | null;
  applied_date: ISODate;
  source: CandidateSource | null;
  current_company: string | null;
  experience_years: string | null;
  current_ctc: string | null;
  expected_ctc: string | null;
  notice_days: number | null;
  location: string | null;
  rating: number | null;
  rejection_reason: string | null;
  stage_changed_at: ISODateTime;
  resume_name: string | null;
  hired_employee_id: Id | null;
  next_interview: ISODateTime | null;
  interviews_done: number;
  avg_score: string | null;
  offer_status: OfferStatus | null;
}

export type InterviewMode = "in_person" | "video" | "phone";
export type Recommendation = "strong_yes" | "yes" | "no" | "strong_no";

export interface Interview {
  id: Id;
  candidate_id: Id;
  round_name: string;
  scheduled_at: ISODateTime;
  duration_min: number;
  mode: InterviewMode;
  location: string | null;
  interviewer_id: Id;
  interviewer_name: string;
  status: "scheduled" | "completed" | "cancelled" | "no_show";
  rating: number | null;
  recommendation: Recommendation | null;
  feedback: string | null;
  feedback_at: ISODateTime | null;
  candidate_name?: string;
  job_title?: string;
}

export type OfferStatus = "draft" | "sent" | "accepted" | "declined" | "withdrawn";

export interface Offer {
  id: Id;
  designation: string;
  department: string | null;
  ctc_annual: string;
  joining_date: ISODate;
  expires_on: ISODate | null;
  work_location: string | null;
  probation_months: number | null;
  notes: string | null;
  status: OfferStatus;
  sent_at: ISODateTime | null;
  responded_at: ISODateTime | null;
}

export interface CandidateEvent {
  id: Id;
  kind: "note" | "stage" | "interview" | "offer";
  text: string;
  from_stage: string | null;
  to_stage: string | null;
  created_at: ISODateTime;
  by: string | null;
}

export interface CandidateDetail {
  candidate: Candidate;
  events: CandidateEvent[];
  interviews: Interview[];
  offer: Offer | null;
}

export interface RecruitmentOverview {
  stats: { openJobs: number; openPositions: number; active: number; interviewsWeek: number; pendingFeedback: number; offersOut: number; hiredMonth: number; avgDaysToHire: number | null };
  funnel: { stage: CandidateStage; n: number }[];
  sources: { source: string; n: number; hired: number }[];
  upcoming: Interview[];
}

// ---- Performance ----
export type ReviewStatus = "pending_self" | "pending_manager" | "pending_hr" | "finalized" | "acknowledged";
export type GoalStatus = "on_track" | "at_risk" | "off_track" | "done";

export interface ReviewCycle {
  id: Id;
  name: string;
  description: string | null;
  start_date: ISODate;
  end_date: ISODate;
  status: "draft" | "active" | "closed";
  self_review: boolean;
  self_due: ISODate | null;
  manager_due: ISODate | null;
  goals_weight: number;
  competencies: string[];
  launched_at: ISODateTime | null;
  review_count: number;
  by_status: Partial<Record<ReviewStatus, number>>;
}

export interface ReviewRow {
  id: Id;
  cycle_id: Id;
  cycle_name: string;
  cycle_status: ReviewCycle["status"];
  employee_id: Id;
  employee_name: string;
  photo_url: string | null;
  designation: string | null;
  department: string | null;
  manager_id: Id | null;
  manager_name: string | null;
  status: ReviewStatus;
  self_rating: number | null;
  rating: number | null;
  score: string | null;
  final_rating: number | null;
  goal_count: number;
  self_due: ISODate | null;
  manager_due: ISODate | null;
}

export interface Goal {
  id: Id;
  title: string;
  description: string | null;
  target: string | null;
  weight: number;
  progress: number;
  status: GoalStatus;
  self_rating: number | null;
  manager_rating: number | null;
  checkins: { id: Id; progress: number; status: GoalStatus; note: string | null; created_at: ISODateTime; by: string | null }[];
}

export interface ReviewDetail {
  review: ReviewRow & {
    self_comments: string | null;
    strengths: string | null;
    improvements: string | null;
    goals_next_cycle: string | null;
    manager_comments: string | null;
    hr_comments: string | null;
    competency_ratings: Record<string, { self?: number; manager?: number }>;
    self_submitted_at: ISODateTime | null;
    manager_submitted_at: ISODateTime | null;
    finalized_at: ISODateTime | null;
    acknowledged_at: ISODateTime | null;
    employee_comment: string | null;
  };
  cycle: Pick<ReviewCycle, "id" | "name" | "status" | "self_review" | "goals_weight" | "competencies" | "self_due" | "manager_due" | "start_date" | "end_date">;
  goals: Goal[];
  you: { isSelf: boolean; isManager: boolean; isHr: boolean };
  ratingLabels: string[];
}

// ---- Billing ----
// per_employee = employees × price; slab = a fixed amount a month for the headcount band
export type PricingMode = "per_employee" | "slab";
export interface PriceSlab {
  upTo: number | null; // null = and above
  amount: number;
}

export type BillingInterval = "month" | "year";
export type BandPrices = Record<string, number>; // a band's own monthly price, by its size

// A plan as offered to this company
export interface PlanOffer {
  id: Id;
  name: string;
  tagline: string | null;
  rate: number; // ₹ per employee a month
  min: number; // ₹ a month
  includedSeats: number;
  bandPrices: BandPrices;
  isPopular: boolean;
  modules: string[]; // names
}

export interface BillingStatus {
  status: "trial" | "active" | "past_due" | "cancelled";
  access: SubscriptionAccess;
  employeeCount: number;
  seatLimit: number | null; // null = no limit
  trialDaysLeft: number;
  isTrialExpired: boolean;
  periodStart: ISODateTime | null;
  periodEnd: ISODateTime | null;
  cancelAtPeriodEnd: boolean;
  discountPercent: number;
  autoRenews: boolean;
  plan: { id: Id; name: string; seats: number | null; interval: BillingInterval; rate: number; amount: number } | null;
  legacy: { monthlyAmount: number } | null; // from before plans
  next: { planId: Id; planName: string; seats: number; interval: BillingInterval; amount: number; gst: number; startsAt: ISODateTime | null; isChange: boolean } | null;
  plans: PlanOffer[];
  seatMode: "bands" | "exact";
  seatBands: number[];
  annualMonths: number; // 0 = no yearly plan
  gstPercent: number;
  paymentsEnabled: boolean;
}

export interface CheckoutInput {
  planId: Id;
  seats: number;
  interval: BillingInterval;
}

// Worked out by the server, in paise
export interface BillingQuote {
  kind: "start" | "upgrade" | "later";
  plan: { id: Id; name: string };
  seats: number;
  seatsUsed: number;
  interval: BillingInterval;
  discountPercent: number;
  gstPercent: number;
  now: { base: number; gst: number; total: number };
  cycle: { base: number; gst: number; total: number };
  days: { total: number; left: number } | null;
  startsAt: ISODateTime | null;
  upiAvailable: boolean;
  replacesScheduled: boolean;
}

export interface CheckoutResponse {
  free: boolean; // nothing to pay: already applied
  razorpayKeyId: string | null;
  razorpaySubscriptionId: string | null;
  quote: BillingQuote;
}

export interface Invoice {
  id: Id;
  amount: string;
  gst_amount: string | null;
  description: string | null;
  employee_count: number;
  status: "paid" | "failed" | "pending";
  razorpay_invoice_id: string | null;
  created_at: ISODateTime;
}

// A module the Super Admin can switch on/off for a company
export interface CompanyModule {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
  exception?: boolean; // the Super Admin's own choice, different from the plan
}

export interface AuditEntry {
  id: Id;
  action: string;
  summary: string;
  actor_email: string | null;
  company_id: Id | null;
  company_name?: string | null;
  target_type?: string | null;
  target_id?: Id | null;
  meta?: Record<string, unknown> | null;
  created_at: string;
}

export interface PlatformOverview {
  companies: {
    total: number;
    active: number;
    suspended: number;
    verified: number;
    toReview: number;
  };
  employees: number;
  logins: number;
  activeUsers30d: number;
  subscriptions: {
    trial: number;
    active: number;
    pastDue: number;
    cancelled: number;
    mrr: number;
  };
  growth: { month: string; companies: number }[];
  toReview: {
    id: Id;
    name: string;
    verification_status: VerificationStatus;
    created_at: string;
  }[];
  recent: AuditEntry[];
}

// Company Admin / HR dashboard (GET /dashboard/overview). A section is null
// when its module is switched off for the company.
export interface CompanyOverview {
  date: ISODate;
  workingDay: { isWorkingDay: boolean; holiday: string | null };
  headcount: { total: number; newThisMonth: number; onNotice: number };
  attendance: {
    present: number;
    late: number;
    onLeave: number;
    notIn: number;
    rate: number;
  } | null;
  leave: {
    pendingCount: number;
    pending: {
      id: Id;
      employee_name: string;
      leave_type: LeaveType;
      from_date: ISODate;
      to_date: ISODate;
      days: number;
      approver_name: string | null;
    }[];
  } | null;
  alerts: {
    missingPunchOutCount: number;
    missingPunchOuts: { employee_name: string; date: ISODate }[];
  } | null;
  corrections: { pendingCount: number } | null;
  upcoming: {
    birthdays: {
      id: Id;
      name: string;
      photo_url: string | null;
      date: ISODate;
    }[];
    anniversaries: {
      id: Id;
      name: string;
      photo_url: string | null;
      date: ISODate;
      years: number;
    }[];
    holidays: { date: ISODate; name: string; is_optional?: boolean }[];
  };
  departments: { name: string; count: number }[];
  setup: { key: string; label: string; done: boolean; url: string | null }[];
}

// GET /me/team — a manager's team today
export type TeamDayState = "in" | "late" | "out" | "leave" | "not_in";
export interface TeamMember {
  id: Id;
  name: string;
  photo_url: string | null;
  designation: string | null;
  department: string | null;
  status: EmployeeStatus;
  exit_date: ISODate | null;
  today: {
    state: TeamDayState;
    punch_in: ISODateTime | null;
    punch_out: ISODateTime | null;
  } | null; // null = attendance off
  on_leave: { leave_type: LeaveType; until: ISODate } | null;
  pending_leaves: number | null; // null = leave off
}
export interface MyTeam {
  date: ISODate;
  members: TeamMember[];
  pendingLeaves: number | null;
  pendingCorrections: number | null;
}

// A company shift (working hours)
export interface Shift extends AuditNames {
  id: Id;
  name: string;
  start_time: string; // "09:00"
  end_time: string; // earlier than start = overnight
  grace_minutes: number;
  break_minutes: number;
  is_default: boolean;
  is_active: boolean;
  employee_count: number;
  hours_minutes: number;
}

// A request to fix a past day's check-in / check-out
export interface AttendanceCorrection {
  id: Id;
  employee_id: Id;
  employee_name: string;
  employee_photo: string | null;
  date: ISODate;
  punch_in: ISODateTime;
  punch_out: ISODateTime;
  reason: string;
  status: "pending" | "approved" | "rejected";
  review_note: string | null;
  reviewed_at: ISODateTime | null;
  reviewed_by_name: string | null;
  created_at: ISODateTime;
  current_in: ISODateTime | null; // what the day shows now
  current_out: ISODateTime | null;
  manager_id: Id | null;
  manager_name: string | null;
  approver: "manager" | "hr";
  can_decide: boolean;
}

// GET /leaves/balances — everyone's balances (HR)
export interface EmployeeBalances {
  employee: {
    id: Id;
    name: string;
    photo_url: string | null;
    department: string | null;
    join_date: ISODate | null;
  };
  balances: Balances;
}

// The bell
export interface AppNotification {
  id: Id;
  type: string; // e.g. "leave.requested"
  title: string;
  body: string | null;
  link: string | null; // app path opened on click
  entity_type: string | null;
  entity_id: Id | null;
  actor_name: string | null;
  read_at: ISODateTime | null;
  created_at: ISODateTime;
}

// ---- Reports ----
export type ReportCell = string | number | null;
export interface ReportColumn {
  key: string;
  label: string;
  type?: "text" | "number" | "money" | "date" | "code";
  width?: number;
}
export interface ReportFilter {
  key: string;
  label: string;
  type: "month" | "date" | "select";
  required?: boolean;
  options?: { value: string; label: string }[];
  default: string | null;
}
export interface ReportResponse {
  report: { key: string; title: string; description: string; group: string };
  filters: ReportFilter[];
  applied: Record<string, string>;
  result: {
    title: string;
    subtitle?: string;
    columns: ReportColumn[];
    rows: Record<string, ReportCell>[];
    totals?: Record<string, ReportCell>;
    landscape?: boolean;
    fileName: string;
  };
}

// Employee import (CSV / Excel)
export interface EmployeeImportRow {
  line: number;
  name: string;
  code: string;
  email: string;
  designation: string;
  department: string;
  manager: string;
  login: boolean;
  errors: string[];
  notes: string[];
}

export interface EmployeeImportCheck {
  summary: { total: number; ready: number; invalid: number };
  ignoredColumns: string[];
  rows: EmployeeImportRow[];
}

export interface EmployeeImportResult {
  imported: number;
  skipped: number;
  logins: number;
  loginFailures: { line: number; name: string; message: string }[];
}
