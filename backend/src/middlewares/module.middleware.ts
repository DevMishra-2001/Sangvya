import type { NextFunction, Request, Response } from "express";
import { disabledModules } from "../modules/pages/access.service.js";
import { ForbiddenError } from "../utils/httpErrors.js";

// For routes everyone in the company may use (no permission of their own), e.g. "my reviews":
// refused when the company's plan doesn't have the module. After scopeToCompany.
export function requireModule(key: string) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user?.isSuperadmin && (await disabledModules(req.companyId)).has(key)) throw new ForbiddenError("This feature isn't in your company's plan", "NOT_IN_PLAN");
      next();
    } catch (err) {
      next(err);
    }
  };
}
