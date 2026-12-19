"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Users } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PersonAvatar } from "@/components/common/person-avatar";
import { StatusBadge } from "@/components/common/status-badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { run } from "@/lib/api/run";
import { fmtDate, fmtTime } from "@/lib/format";
import { teamService } from "@/lib/services/team";
import type { Id, MyTeam, TeamDayState } from "@/lib/types";
import { useLeaveTypes } from "@/stores/leave-types-store";
import { MemberSheet } from "./member-sheet";
import { DAY_STATE } from "./team-shared";

// A manager's team: everyone whose "Reports to" is me — today's attendance, who's on leave, and leave requests waiting for my decision.
export function MyTeamView() {
  const leaveTypes = useLeaveTypes();
  const [team, setTeam] = useState<MyTeam | null>(null);
  const [open, setOpen] = useState<Id | null>(null);

  useEffect(() => {
    run(teamService.members).then((r) => r.ok && setTeam(r.data));
  }, []);

  const showAttendance = team?.members.some((m) => m.today) ?? false;
  const showLeave = team?.pendingLeaves !== null && team?.pendingLeaves !== undefined;
  const count = (s: TeamDayState) => team?.members.filter((m) => m.today?.state === s).length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Team members"
        description="People who report to you. You approve their leave, and you get an email when their day is short or they forget to check out."
        className="mb-0"
      />

      {!team ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : team.members.length === 0 ? (
        <EmptyState icon={Users} title="Nobody reports to you" description="When someone's “Reports to” is set to you, they show up here." />
      ) : (
        <>
          <div className="flex flex-wrap gap-2 text-sm">
            <StatusBadge tone="neutral" className="normal-case">
              {team.members.length} {team.members.length === 1 ? "person" : "people"}
            </StatusBadge>
            {showAttendance &&
              (["in", "late", "out", "leave", "not_in"] as const).map((s) => (
                <StatusBadge key={s} tone={DAY_STATE[s].tone} className="normal-case">
                  {DAY_STATE[s].label}: {count(s)}
                </StatusBadge>
              ))}
            {!!team.pendingCorrections && (
              <Link href="/my-team/approvals" className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                {team.pendingCorrections} correction{team.pendingCorrections === 1 ? "" : "s"} to review <ArrowRight className="size-3.5" />
              </Link>
            )}
            {showLeave && !!team.pendingLeaves && (
              <Link href="/my-team/approvals" className="ml-auto flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                {team.pendingLeaves} leave request{team.pendingLeaves === 1 ? "" : "s"} waiting for you <ArrowRight className="size-3.5" />
              </Link>
            )}
          </div>

          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Designation</TableHead>
                  {showAttendance && <TableHead>Today</TableHead>}
                  {showAttendance && <TableHead>In / out</TableHead>}
                  {showLeave && <TableHead className="text-right">Leave to decide</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {team.members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">
                      <span className="flex items-center gap-2.5">
                        <PersonAvatar name={m.name} photoUrl={m.photo_url} />
                        <span className="min-w-0">
                          <button type="button" onClick={() => setOpen(m.id)} className="block max-w-full truncate text-left hover:text-primary hover:underline">
                            {m.name}
                          </button>
                          {m.status === "notice" && <span className="block text-xs text-warning">On notice · last day {fmtDate(m.exit_date)}</span>}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell>{[m.designation, m.department].filter(Boolean).join(" · ") || "—"}</TableCell>
                    {showAttendance && (
                      <TableCell>
                        {m.today && (
                          <StatusBadge tone={DAY_STATE[m.today.state].tone} className="normal-case">
                            {DAY_STATE[m.today.state].label}
                            {m.on_leave && ` · ${leaveTypes.short(m.on_leave.leave_type)} till ${fmtDate(m.on_leave.until)}`}
                          </StatusBadge>
                        )}
                      </TableCell>
                    )}
                    {showAttendance && (
                      <TableCell className="text-sm tabular-nums text-muted-foreground">
                        {m.today?.punch_in ? `${fmtTime(m.today.punch_in)} – ${m.today.punch_out ? fmtTime(m.today.punch_out) : "now"}` : "—"}
                      </TableCell>
                    )}
                    {showLeave && <TableCell className="text-right tabular-nums">{m.pending_leaves || "—"}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
      {open !== null && <MemberSheet key={open} id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
