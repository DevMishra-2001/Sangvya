"use client";

// Who's away this month: one row per person, one column per day; busy days are marked
import { useEffect, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { MonthPicker } from "@/components/common/month-picker";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useUrlParams } from "@/hooks/use-url-params";
import { run } from "@/lib/api/run";
import { fmtDate, shiftMonth, toMonth, weekday } from "@/lib/format";
import { teamService, type TeamCalendar } from "@/lib/services/team";
import { cn } from "@/lib/utils";
import { useModule } from "@/stores/auth-store";

export function TeamCalendarView() {
  const url = useUrlParams();
  const leaveOn = useModule("leave");
  const param = url.get("month");
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(param) ? param : toMonth(new Date());
  const [result, setResult] = useState<{ month: string; data: TeamCalendar | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!leaveOn) return;
    let cancelled = false;
    run(() => teamService.calendar(month), { silent: true }).then((r) => !cancelled && setResult({ month, data: r.ok ? r.data : null, error: r.ok ? null : r.message }));
    return () => {
      cancelled = true;
    };
  }, [month, leaveOn]);

  if (!leaveOn) return <EmptyState title="This page isn't available" />;
  const current = result?.month === month ? result : null;
  const data = current?.data;
  const go = (m: string) => url.set({ month: m === toMonth(new Date()) ? null : m });
  const crowded = data?.days.filter((d) => d.crowded) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Team Calendar"
        description="Approved and requested leave of people who report to you."
        className="mb-0"
        actions={
          <>
            <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => go(shiftMonth(month, -1))}>
              <ChevronLeft />
            </Button>
            <MonthPicker value={month} onChange={go} allowFuture aria-label="Month" className="w-40" />
            <Button variant="outline" size="icon" aria-label="Next month" onClick={() => go(shiftMonth(month, 1))}>
              <ChevronRight />
            </Button>
          </>
        }
      />

      {current?.error && <p className="text-sm text-destructive">{current.error}</p>}
      {!current && <Skeleton className="h-64 w-full rounded-xl" />}
      {data && (
        <>
          {crowded.length > 0 && (
            <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>Many people away (including requests): {crowded.map((d) => `${fmtDate(d.date)} (${d.away})`).join(", ")}</span>
            </p>
          )}
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full border-collapse text-xs">
              <caption className="sr-only">Team leave for {month}</caption>
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-10 min-w-36 border-r border-b bg-card px-3 py-2 text-left font-medium">
                    Name
                  </th>
                  {data.days.map((d) => (
                    <th
                      key={d.date}
                      scope="col"
                      title={d.holiday ? `${d.holiday.name}${d.holiday.optional ? " (optional)" : ""}` : undefined}
                      className={cn("min-w-8 border-b px-1 py-1 text-center font-normal", d.dayOff && "bg-muted text-muted-foreground", d.crowded && "bg-warning/20", d.date === data.today && "font-semibold text-primary")}
                    >
                      <span className="block text-2xs">{weekday(d.date, "short").slice(0, 2)}</span>
                      {Number(d.date.slice(8))}
                      {d.holiday && <span className="block text-2xs text-info">H</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.members.map((m) => (
                  <tr key={m.id}>
                    <th scope="row" className="sticky left-0 z-10 max-w-40 truncate border-r border-b bg-card px-3 py-2 text-left font-medium">
                      {m.name}
                    </th>
                    {data.days.map((d) => {
                      const leave = data.leaves.find((l) => l.employee_id === m.id && l.from_date <= d.date && l.to_date >= d.date);
                      const label = leave && `${leave.type_name ?? "Leave"}${leave.half_day ? ` (${leave.half_day} half)` : ""} · ${leave.status}`;
                      return (
                        <td key={d.date} className={cn("border-b p-0.5 text-center", d.dayOff && "bg-muted")}>
                          {leave && !d.dayOff && (
                            <span
                              title={label}
                              className={cn("flex h-6 items-center justify-center rounded text-2xs font-semibold", leave.status === "pending" ? "border border-dashed border-warning text-warning" : "bg-info/20 text-info")}
                            >
                              <span aria-hidden>{leave.status === "pending" ? "?" : leave.half_day ? "½" : "L"}</span>
                              <span className="sr-only">{label}</span>
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">L = approved leave · ½ = half day · ? = waiting for a decision · H = holiday · grey = day off</p>
        </>
      )}
    </div>
  );
}
