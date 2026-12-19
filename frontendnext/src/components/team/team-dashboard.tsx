"use client";

// A manager's dashboard: who's in today, what's waiting, late tickets and what's coming up
import { useEffect, useState } from "react";
import Link from "next/link";
import { AlarmClock, CalendarClock, ClipboardCheck, PartyPopper, Receipt, Ticket, UserCheck, UserMinus, Users } from "lucide-react";
import { FormHeading } from "@/components/common/form-layout";
import { PersonAvatar } from "@/components/common/person-avatar";
import { StatTile } from "@/components/common/stat-tile";
import { StatusBadge } from "@/components/common/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { run } from "@/lib/api/run";
import { fmtDate } from "@/lib/format";
import { teamService, type TeamOverview } from "@/lib/services/team";
import type { TeamDayState } from "@/lib/types";
import { DAY_STATE } from "./team-shared";

const Nothing = ({ children }: { children: React.ReactNode }) => <p className="p-4 text-center text-xs text-muted-foreground">{children}</p>;

export function TeamDashboard() {
  const [data, setData] = useState<TeamOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    run(teamService.overview, { silent: true }).then((r) => {
      if (cancelled) return;
      if (r.ok) setData(r.data);
      else setError(r.message);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <Skeleton className="h-72 w-full rounded-xl" />;

  const { members, approvals, overdueTickets: overdue, upcoming } = data;
  const attendanceOn = members.some((m) => m.today);
  const count = (...states: TeamDayState[]) => members.filter((m) => m.today && states.includes(m.today.state)).length;
  const waiting = [
    { label: "Leave requests", n: approvals.leaves, icon: CalendarClock },
    { label: "Attendance corrections", n: approvals.corrections, icon: ClipboardCheck },
    { label: "Expenses and advances", n: approvals.expenses, icon: Receipt },
  ].filter((w) => w.n !== null);
  const total = waiting.reduce((s, w) => s + (w.n ?? 0), 0);
  const events = [
    ...upcoming.probation.map((p) => ({ ...p, key: `p-${p.id}`, what: p.date < data.date ? "Probation was due" : "Probation ends", late: p.date < data.date })),
    ...upcoming.birthdays.map((b) => ({ ...b, key: `b-${b.id}`, what: "Birthday", late: false })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Users} value={members.length} label="Team members" />
        {attendanceOn && <StatTile icon={UserCheck} value={count("in", "late", "out")} label={`Present today${count("late") ? ` · ${count("late")} late now` : ""}`} tone="bg-success/15 text-success" />}
        {attendanceOn && (
          <StatTile
            icon={UserMinus}
            value={data.workingDay ? count("not_in") : "—"}
            label={data.workingDay ? `Not in yet · ${count("leave")} on leave` : (data.holiday ?? "Day off today")}
            tone="bg-info/15 text-info"
          />
        )}
        {waiting.length > 0 && <StatTile icon={CalendarClock} value={total} label="Waiting for you" tone="bg-warning/15 text-warning" />}
      </div>

      <div className="grid items-start gap-4 md:grid-cols-2">
        {attendanceOn && (
          <section className="overflow-hidden rounded-xl border bg-card">
            <FormHeading title="Today" icon={UserCheck} actions={<Link href="/my-team" className="text-xs font-medium text-primary hover:underline">Members</Link>} />
            <ul className="max-h-80 divide-y overflow-y-auto">
              {members.map((m) => (
                <li key={m.id} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                  <PersonAvatar name={m.name} photoUrl={m.photo_url} />
                  <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                  {m.today && (data.workingDay || m.today.state !== "not_in") && (
                    <StatusBadge tone={DAY_STATE[m.today.state].tone} className="normal-case">
                      {DAY_STATE[m.today.state].label}
                    </StatusBadge>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {waiting.length > 0 && (
          <section className="overflow-hidden rounded-xl border bg-card">
            <FormHeading title="Waiting for you" icon={CalendarClock} actions={<Link href="/my-team/approvals" className="text-xs font-medium text-primary hover:underline">Review</Link>} />
            <ul className="divide-y">
              {waiting.map((w) => (
                <li key={w.label} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                  <w.icon className="size-4 text-muted-foreground" />
                  <span className="flex-1">{w.label}</span>
                  <span className="font-semibold tabular-nums">{w.n}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {overdue && (
          <section className="overflow-hidden rounded-xl border bg-card">
            <FormHeading title={`Overdue tickets · ${overdue.total}`} icon={Ticket} />
            {overdue.total === 0 ? (
              <Nothing>No overdue tickets.</Nothing>
            ) : (
              <ul className="divide-y">
                {overdue.tickets.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{t.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {t.code} · {t.assignee}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 text-xs whitespace-nowrap text-destructive">
                      <AlarmClock className="size-3.5" /> {fmtDate(t.due_date)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="overflow-hidden rounded-xl border bg-card">
          <FormHeading title="Next 30 days" icon={PartyPopper} />
          {events.length === 0 ? (
            <Nothing>No birthdays or probation dates coming up.</Nothing>
          ) : (
            <ul className="divide-y">
              {events.map((e) => (
                <li key={e.key} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">{e.name}</span>
                  <span className={e.late ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                    {e.what} · {fmtDate(e.date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
