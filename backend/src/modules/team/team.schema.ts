import { z } from "zod";

// GET /api/team/calendar?month=YYYY-MM
export const teamMonthQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must look like 2026-11") });
export type TeamMonthQuery = z.infer<typeof teamMonthQuery>;
