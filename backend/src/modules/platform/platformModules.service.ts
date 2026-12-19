// Super Admin: switch modules on/off for a company.
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../config/db.js";
import { MODULES, modulesOff } from "../../config/modules.js";
import { companies, companyModules, subscriptions } from "../../db/schema.js";
import { audit } from "../../utils/audit.js";
import { NotFoundError } from "../../utils/httpErrors.js";
import { clearAccessCache, disabledModules } from "../pages/access.service.js";
import type { ModulesInput } from "./platform.schema.js";

// enabled now, and whether that's an exception to the company's plan
export async function companyModuleStates(companyId: number) {
  const [off, base, rows] = await Promise.all([disabledModules(companyId), withoutExceptions(companyId), db.select({ key: companyModules.module_key }).from(companyModules).where(eq(companyModules.company_id, companyId))]);
  const own = new Set(rows.map((r) => r.key));
  return MODULES.map(({ key, name, description, beta }) => ({ key, name, description, beta: Boolean(beta), enabled: !off.has(key), exception: own.has(key) && off.has(key) !== base.has(key) }));
}

// What the company would lack with no exceptions
async function withoutExceptions(companyId: number) {
  const [s] = await db.select({ plan_id: subscriptions.plan_id, modules: subscriptions.plan_modules, status: subscriptions.status }).from(subscriptions).where(eq(subscriptions.company_id, companyId));
  return modulesOff({ planModules: s?.plan_id ? (s.modules ?? []) : null, trial: !s || s.status === "trial", overrides: new Map() });
}

export async function setCompanyModules(actor: Express.AuthUser, companyId: number, { modules }: ModulesInput) {
  const [company] = await db.select({ id: companies.id, name: companies.name }).from(companies).where(eq(companies.id, companyId));
  if (!company) throw new NotFoundError("Company not found");

  const before = await disabledModules(companyId);
  const changed = Object.entries(modules).filter(([key, on]) => before.has(key) === on);
  if (changed.length) {
    const base = await withoutExceptions(companyId);
    const back = changed.filter(([key, on]) => base.has(key) !== on).map(([key]) => key); // same as the plan again
    if (back.length) await db.delete(companyModules).where(and(eq(companyModules.company_id, companyId), inArray(companyModules.module_key, back)));
    const exceptions = changed.filter(([key]) => !back.includes(key));
    if (exceptions.length) await db
      .insert(companyModules)
      .values(exceptions.map(([key, on]) => ({ company_id: companyId, module_key: key, is_enabled: on })))
      .onConflictDoUpdate({
        target: [companyModules.company_id, companyModules.module_key],
        set: { is_enabled: sql`excluded.is_enabled`, updated_at: new Date() },
      });
    clearAccessCache();
    const name = (k: string) => MODULES.find((m) => m.key === k)?.name ?? k;
    for (const [key, on] of changed) {
      audit(actor, {
        companyId,
        action: on ? "module.enabled" : "module.disabled",
        target: ["company", companyId],
        summary: `${on ? "Switched on" : "Switched off"} ${name(key)} for ${company.name}`,
        meta: { module: key },
      });
    }
  }
  return { modules: await companyModuleStates(companyId) };
}
