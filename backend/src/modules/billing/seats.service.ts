// Seats: a company can have as many employees as it has paid for (people who left don't count)
import { and, count, eq, ne } from "drizzle-orm";
import { db, type Database, type Transaction } from "../../config/db.js";
import { employees, subscriptions } from "../../db/schema.js";
import { PaymentRequiredError } from "../../utils/httpErrors.js";
import { platform } from "../platform/platformSettings.service.js";

type Sub = Pick<typeof subscriptions.$inferSelect, "status" | "plan_id" | "paid_seats" | "trial_seats">;

// null = no limit (companies from before plans)
export function seatLimit(sub: Sub | undefined): number | null {
  if (!sub) return null;
  if (sub.plan_id) return sub.paid_seats;
  return sub.status === "trial" ? (sub.trial_seats ?? platform().trialSeats) : null;
}

export async function seatsUsed(companyId: number, executor: Database | Transaction = db) {
  const [row] = await executor
    .select({ n: count() })
    .from(employees)
    .where(and(eq(employees.company_id, companyId), ne(employees.status, "exited")));
  return row!.n;
}

// Runs `add` only if `adding` more people fit. The subscription row is locked until it's done, so two people
// adding the last seat at once can't both get it.
export function withSeats<T>(companyId: number, adding: number, add: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const [sub] = await tx
      .select({ status: subscriptions.status, plan_id: subscriptions.plan_id, paid_seats: subscriptions.paid_seats, trial_seats: subscriptions.trial_seats })
      .from(subscriptions)
      .where(eq(subscriptions.company_id, companyId))
      .for("update");
    const limit = seatLimit(sub);
    if (limit !== null) {
      const used = await seatsUsed(companyId, tx);
      if (used + adding > limit) {
        const left = Math.max(0, limit - used);
        const what = sub!.plan_id ? `Your plan covers ${limit} employees` : `The free trial covers ${limit} employees`;
        // The app reads these numbers to offer the right number of seats
        throw new PaymentRequiredError(`${what} and ${left ? `only ${left} ${left === 1 ? "seat is" : "seats are"} free` : "all seats are in use"}.`, "SEATS_FULL", [
          { field: "limit", message: String(limit) },
          { field: "used", message: String(used) },
          { field: "adding", message: String(adding) },
        ]);
      }
    }
    return add(tx);
  });
}
