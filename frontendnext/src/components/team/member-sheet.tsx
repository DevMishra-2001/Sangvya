"use client";

// One team member's work details: no salary, bank, IDs or documents (the API never sends them)
import { useEffect, useState } from "react";
import { FieldSeparator } from "@/components/common/form-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { run } from "@/lib/api/run";
import { fmtDate } from "@/lib/format";
import { teamService, type TeamMemberDetail } from "@/lib/services/team";
import type { Id } from "@/lib/types";

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value || "—"}</span>
    </div>
  );
}
const words = (s: string | null) => (s ? (s[0]!.toUpperCase() + s.slice(1)).replace(/_/g, " ") : null);

export function MemberSheet({ id, onClose }: { id: Id; onClose: () => void }) {
  const [data, setData] = useState<TeamMemberDetail | null>(null);

  useEffect(() => {
    let cancelled = false;
    run(() => teamService.member(id)).then((r) => {
      if (cancelled) return;
      if (r.ok) setData(r.data);
      else onClose();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per member (the sheet is keyed by id)
  }, [id]);

  const m = data?.member;
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{m?.name ?? "Team member"}</SheetTitle>
          <SheetDescription>{m ? [m.designation, m.department].filter(Boolean).join(" · ") || "Work details" : "Loading…"}</SheetDescription>
        </SheetHeader>
        {!data || !m ? (
          <Skeleton className="mx-4 h-72" />
        ) : (
          <div className="flex flex-col gap-3 px-4 pb-6">
            <div className="divide-y rounded-lg border px-3">
              <Row label="Employee code" value={m.employee_code} />
              <Row label="Work email" value={m.email} />
              <Row label="Branch" value={m.branch} />
              <Row label="Shift" value={m.shift ?? "Company default"} />
              <Row label="Employment" value={words(m.employment_type)} />
              <Row label="Joined" value={m.join_date && fmtDate(m.join_date)} />
              {m.probation_status && <Row label="Probation" value={[words(m.probation_status), m.probation_end_date && `till ${fmtDate(m.probation_end_date)}`].filter(Boolean).join(" ")} />}
              {m.status === "notice" && <Row label="On notice" value={`Last day ${fmtDate(m.exit_date)}`} />}
            </div>
            {data.month && (
              <>
                <FieldSeparator label="Attendance this month" />
                <div className="divide-y rounded-lg border px-3">
                  <Row label="Present" value={String(data.month.present)} />
                  <Row label="Half days" value={String(data.month.half)} />
                  <Row label="Late" value={String(data.month.late)} />
                </div>
              </>
            )}
            {!!data.balances?.length && (
              <>
                <FieldSeparator label="Leave balance" />
                <div className="divide-y rounded-lg border px-3">
                  {data.balances.map((b) => (
                    <Row key={b.code} label={b.name} value={b.unlimited ? `${b.used} used` : `${b.available} left · ${b.used} used`} />
                  ))}
                </div>
              </>
            )}
            {data.leaves && (
              <>
                <FieldSeparator label="Leave in the next 90 days" />
                {data.leaves.length === 0 ? (
                  <p className="text-xs text-muted-foreground">None planned.</p>
                ) : (
                  <ul className="divide-y rounded-lg border px-3">
                    {data.leaves.map((l) => (
                      <li key={l.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span>
                          {l.from_date === l.to_date ? fmtDate(l.from_date) : `${fmtDate(l.from_date)} – ${fmtDate(l.to_date)}`}
                          <span className="block text-xs text-muted-foreground">
                            {l.type_name ?? "Leave"}
                            {l.half_day && ` · ${l.half_day} half`}
                          </span>
                        </span>
                        <StatusBadge status={l.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
