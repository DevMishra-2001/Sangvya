"use client";

// Super Admin: how one company is priced — per employee, or a fixed amount a month by headcount band
import { useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { SelectField } from "@/components/common/select-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { inr } from "@/lib/format";
import type { PriceSlab, PricingMode } from "@/lib/types";

type Row = { upTo: string; amount: string };
const STARTER: Row[] = [
  { upTo: "10", amount: "999" },
  { upTo: "50", amount: "2999" },
  { upTo: "", amount: "5999" },
];
export interface PricingInput {
  pricingMode: PricingMode;
  pricePerEmployee?: number;
  minMonthly?: number;
  slabs?: PriceSlab[];
}

export function CompanyPricing({
  mode,
  price,
  min,
  slabs,
  employees,
  busy,
  onSave,
}: {
  mode: PricingMode;
  price: number;
  min: number; // least a month, 0 = none
  slabs: PriceSlab[];
  employees: number;
  busy: boolean;
  onSave: (input: PricingInput) => void;
}) {
  const [m, setM] = useState<PricingMode>(mode);
  const [each, setEach] = useState(String(price));
  const [least, setLeast] = useState(String(min));
  const [rows, setRows] = useState<Row[]>(slabs.length ? slabs.map((s) => ({ upTo: s.upTo === null ? "" : String(s.upTo), amount: String(s.amount) })) : STARTER);

  const setRow = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const parsed: PriceSlab[] = rows.map((r, i) => ({ upTo: i === rows.length - 1 || r.upTo.trim() === "" ? null : Number(r.upTo), amount: Number(r.amount || 0) }));
  // Same checks as the server, shown while typing
  const problem =
    m === "slab"
      ? rows.some((r) => r.amount === "" || Number(r.amount) < 0)
        ? "Every band needs a price"
        : parsed.slice(0, -1).some((s, i) => !s.upTo || s.upTo < 1 || (i > 0 && s.upTo <= (parsed[i - 1]!.upTo ?? 0)))
          ? "Each band must go higher than the one before"
          : null
      : each === "" || Number(each) < 0
        ? "Enter the price per employee"
        : least === "" || Number(least) < 0
          ? "Enter the minimum (0 = none)"
          : null;
  const band = parsed.findIndex((s) => s.upTo === null || employees <= s.upTo);
  const today = m === "slab" ? (parsed[band]?.amount ?? 0) : Number(each) > 0 ? Math.max(Math.max(1, employees) * Number(each), Number(least || 0)) : 0;
  const from = (i: number) => (i === 0 ? 1 : (parsed[i - 1]!.upTo ?? 0) + 1);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">Pricing</span>
        <SelectField
          size="sm"
          className="w-48"
          aria-label="Pricing"
          value={m}
          onValueChange={(v) => setM(v as PricingMode)}
          options={[
            { value: "per_employee", label: "Per employee" },
            { value: "slab", label: "By team size (slabs)" },
          ]}
        />
      </div>

      {m === "per_employee" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">Price per employee (₹ a month)</span>
          <Input type="number" min={0} step="0.5" value={each} onChange={(e) => setEach(e.target.value)} className="h-8 w-24" aria-label="Price per employee" />
          <span className="text-muted-foreground">Minimum (₹ a month)</span>
          <Input type="number" min={0} value={least} onChange={(e) => setLeast(e.target.value)} className="h-8 w-24" aria-label="Minimum a month" title="0 = no minimum" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-md border">
          <div className="grid grid-cols-[1fr_1fr_2rem] gap-2 border-b bg-muted/50 px-2 py-1 text-2xs font-medium text-muted-foreground uppercase">
            <span>Employees</span>
            <span>₹ a month</span>
            <span />
          </div>
          {rows.map((r, i) => {
            const last = i === rows.length - 1;
            return (
              <div key={i} className={`grid grid-cols-[1fr_1fr_2rem] items-center gap-2 px-2 py-1 ${i === band ? "bg-primary/5" : ""}`}>
                <span className="flex items-center gap-1 text-xs">
                  {from(i)} –
                  {last ? (
                    <span className="text-muted-foreground">and above</span>
                  ) : (
                    <Input type="number" min={from(i)} value={r.upTo} onChange={(e) => setRow(i, { upTo: e.target.value })} className="h-7 w-20" aria-label={`Band ${i + 1} up to`} />
                  )}
                </span>
                <Input type="number" min={0} value={r.amount} onChange={(e) => setRow(i, { amount: e.target.value })} className="h-7" aria-label={`Band ${i + 1} price`} />
                <Button variant="ghost" size="icon-sm" aria-label="Remove band" disabled={rows.length === 1} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>
                  <Trash2 />
                </Button>
              </div>
            );
          })}
          <div className="border-t px-2 py-1">
            <Button
              size="xs"
              variant="ghost"
              disabled={rows.length >= 12}
              onClick={() =>
                setRows((x) => {
                  // A new band goes before the open-ended last one
                  const prev = Number(x.at(-2)?.upTo || 0);
                  return [...x.slice(0, -1), { upTo: String(prev + 50), amount: x.at(-1)?.amount ?? "" }, x.at(-1)!];
                })
              }
            >
              <Plus /> Add band
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">
          {problem ?? `Today: ${employees} employee${employees === 1 ? "" : "s"} → ${inr(today)} a month`}
        </span>
        <Button
          size="sm"
          className="ml-auto"
          disabled={busy || Boolean(problem)}
          onClick={() => onSave(m === "slab" ? { pricingMode: "slab", slabs: parsed } : { pricingMode: "per_employee", pricePerEmployee: Number(each), minMonthly: Number(least) })}
        >
          {busy ? <Spinner /> : <Save />} Save pricing
        </Button>
      </div>
    </div>
  );
}
