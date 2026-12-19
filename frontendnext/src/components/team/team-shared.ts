import type { TeamDayState } from "@/lib/types";

export const DAY_STATE: Record<TeamDayState, { label: string; tone: "success" | "warning" | "info" | "neutral" }> = {
  in: { label: "In", tone: "success" },
  late: { label: "Late", tone: "warning" },
  out: { label: "Checked out", tone: "neutral" },
  leave: { label: "On leave", tone: "info" },
  not_in: { label: "Not in yet", tone: "neutral" },
};
