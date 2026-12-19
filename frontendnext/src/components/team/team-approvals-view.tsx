"use client";

// Everything waiting for this manager in one place. Each decision goes to its own module's API, which checks who may decide.
import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Check, CheckCircle2, ClipboardCheck, Eye, Paperclip, Receipt, X, type LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { FormHeading } from "@/components/common/form-layout";
import { PageHeader } from "@/components/common/page-header";
import { PersonAvatar } from "@/components/common/person-avatar";
import { StatusBadge } from "@/components/common/status-badge";
import { ExpenseDetailSheet } from "@/components/expenses/expense-detail-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { run } from "@/lib/api/run";
import { fmtDate, fmtTime, inr } from "@/lib/format";
import { correctionsService } from "@/lib/services/corrections";
import { leavesService } from "@/lib/services/leaves";
import { teamService, type TeamApprovals } from "@/lib/services/team";
import type { Id } from "@/lib/types";

type Decision = "approved" | "rejected";
const times = (a: string | null, b: string | null) => (a ? `${fmtTime(a)} – ${b ? fmtTime(b) : "no check-out"}` : "No check-in");

function Section({ title, icon, children }: { title: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <FormHeading title={title} icon={icon} />
      <ul className="divide-y">{children}</ul>
    </section>
  );
}

function Item({ name, photo, what, detail, children }: { name: string; photo: string | null; what: React.ReactNode; detail?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-2 px-3 py-2.5 text-sm lg:flex-row lg:items-center lg:gap-4">
      <span className="flex min-w-0 flex-1 items-start gap-2.5">
        <PersonAvatar name={name} photoUrl={photo} />
        <span className="min-w-0">
          <span className="block font-medium">{name}</span>
          <span className="block">{what}</span>
          {detail && <span className="block text-xs break-words text-muted-foreground">{detail}</span>}
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-2">{children}</span>
    </li>
  );
}

function Decide({ name, onDecide }: { name: string; onDecide: (d: Decision, note?: string) => Promise<void> }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function decide(d: Decision) {
    setBusy(true);
    await onDecide(d, note.trim() || undefined);
    setBusy(false);
  }
  return (
    <>
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="h-8 w-40" aria-label={`Note for ${name}`} maxLength={500} />
      <Button size="sm" variant="outline" className="border-success/40 text-success hover:bg-success/10" disabled={busy} onClick={() => decide("approved")}>
        <Check /> Approve
      </Button>
      <Button size="sm" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" disabled={busy} onClick={() => decide("rejected")}>
        <X /> Reject
      </Button>
    </>
  );
}

export function TeamApprovalsView() {
  const [data, setData] = useState<TeamApprovals | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ kind: "claim" | "advance"; id: Id } | null>(null);

  const load = useCallback(async () => {
    const r = await run(teamService.approvals, { silent: true });
    if (r.ok) setData(r.data);
    else setError(r.message);
  }, []);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);

  async function decided(what: string, d: Decision, fn: () => Promise<unknown>) {
    await run(fn, { success: `${what} ${d}` });
    await load(); // also after a failure: someone may have decided or withdrawn it already
  }

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <Skeleton className="h-64 w-full rounded-xl" />;

  const { leaves, corrections, claims, advances } = data;
  const expenses = [...(claims ?? []).map((c) => ({ ...c, kind: "claim" as const })), ...(advances ?? []).map((a) => ({ ...a, kind: "advance" as const }))];
  const total = (leaves?.length ?? 0) + (corrections?.length ?? 0) + expenses.length;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Approvals" description="Requests from people who report to you, oldest first." className="mb-0" />
      {total === 0 && <EmptyState icon={CheckCircle2} title="Nothing is waiting for you" description="New requests from your team show up here." />}

      {!!leaves?.length && (
        <Section title={`Leave · ${leaves.length}`} icon={CalendarClock}>
          {leaves.map((l) => (
            <Item
              key={l.id}
              name={l.employee_name}
              photo={l.employee_photo}
              what={`${l.type_name ?? "Leave"} · ${l.from_date === l.to_date ? fmtDate(l.from_date) : `${fmtDate(l.from_date)} – ${fmtDate(l.to_date)}`}${l.half_day ? ` · ${l.half_day} half` : ""}`}
              detail={l.reason}
            >
              {l.attachments.map((f, i) => (
                <Button
                  key={f.path}
                  size="sm"
                  variant="ghost"
                  title={f.name}
                  onClick={async () => {
                    const r = await run(() => leavesService.file(l.id, i));
                    if (r.ok) window.open(r.data, "_blank", "noopener");
                  }}
                >
                  <Paperclip /> <span className="max-w-32 truncate">{f.name}</span>
                </Button>
              ))}
              <Decide name={l.employee_name} onDecide={(d, note) => decided("Leave", d, () => leavesService.decide(l.id, d, note))} />
            </Item>
          ))}
        </Section>
      )}

      {!!corrections?.length && (
        <Section title={`Attendance corrections · ${corrections.length}`} icon={ClipboardCheck}>
          {corrections.map((c) => (
            <Item
              key={c.id}
              name={c.employee_name}
              photo={c.employee_photo}
              what={`${fmtDate(c.date)} · ${times(c.punch_in, c.punch_out)}`}
              detail={`Now: ${times(c.current_in, c.current_out)} · ${c.reason}`}
            >
              <Decide name={c.employee_name} onDecide={(d, note) => decided("Correction", d, () => correctionsService.decide(c.id, d, note))} />
            </Item>
          ))}
        </Section>
      )}

      {expenses.length > 0 && (
        <Section title={`Expenses and advances · ${expenses.length}`} icon={Receipt}>
          {expenses.map((x) => (
            <Item
              key={`${x.kind}-${x.id}`}
              name={x.employee_name}
              photo={x.employee_photo}
              what={
                <>
                  {x.kind === "claim" ? "Expense" : "Advance"} · <span className="font-medium tabular-nums">{inr(x.amount)}</span>
                  {x.date && ` · ${fmtDate(x.date)}`}
                </>
              }
              detail={x.title}
            >
              {x.status === "on_hold" && <StatusBadge tone="warning">On hold</StatusBadge>}
              {/* Amounts and bills need a look first, so the decision is made in the details */}
              <Button size="sm" variant="outline" onClick={() => setOpen({ kind: x.kind, id: x.id })}>
                <Eye /> Review
              </Button>
            </Item>
          ))}
        </Section>
      )}

      <ExpenseDetailSheet target={open} onClose={() => setOpen(null)} onChanged={() => void load()} />
    </div>
  );
}
