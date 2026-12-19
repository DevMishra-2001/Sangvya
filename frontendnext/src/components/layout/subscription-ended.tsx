"use client";

// Shown instead of the app when the company's trial or plan has run out: admins get the Billing page
// to pay (the app opens as soon as it goes through), everyone else a notice. Other companies stay a click away.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, LogOut } from "lucide-react";
import { BillingView } from "@/components/billing/billing-view";
import { CompanyLogo } from "@/components/companies/company-logo";
import { Button } from "@/components/ui/button";
import { run } from "@/lib/api/run";
import { companiesService } from "@/lib/services/companies";
import type { CompanyListItem, SubscriptionAccess } from "@/lib/types";
import { useAuthStore, useCan } from "@/stores/auth-store";

const REASON: Record<NonNullable<SubscriptionAccess["reason"]>, string> = {
  trial_ended: "The free trial has ended",
  payment_failed: "The last payment didn't go through",
  cancelled: "The subscription was cancelled",
};

function OtherCompanies() {
  const switchCompany = useAuthStore((s) => s.switchCompany);
  const [others, setOthers] = useState<CompanyListItem[]>([]);
  useEffect(() => {
    run(companiesService.mine, { silent: true }).then((r) => r.ok && setOthers(r.data.filter((c) => !c.current)));
  }, []);
  if (!others.length) return null;
  return (
    <div className="text-left">
      <p className="mb-2 text-xs font-medium text-muted-foreground">Open another of your companies</p>
      <div className="flex flex-col gap-2">
        {others.map((c) => (
          <Button
            key={c.id}
            variant="outline"
            className="justify-start"
            onClick={async () => {
              if (await switchCompany(c.id)) window.location.replace(new URL("/", window.location.origin));
            }}
          >
            <CompanyLogo name={c.name} logoUrl={c.logo_url} className="size-5 rounded text-xs" /> {c.name}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function SubscriptionEnded({ companyName, access }: { companyName: string; access: SubscriptionAccess }) {
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const canPay = useCan()("billing.manage");
  const reason = access.reason ? REASON[access.reason] : "The subscription has ended";
  const logoutButton = (
    <Button
      variant="ghost"
      onClick={async () => {
        await logout();
        router.replace("/login");
      }}
    >
      <LogOut /> Log out
    </Button>
  );

  if (canPay)
    return (
      <main className="min-h-screen bg-muted/40 px-3 py-6 sm:px-6">
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3">
            <CreditCard className="size-5 text-warning" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">
                {reason} — {companyName} is paused
              </p>
              <p className="text-xs text-muted-foreground">Subscribe below and Workkind opens again for you and your employees right away. Nothing has been deleted.</p>
            </div>
            {logoutButton}
          </div>
          <BillingView />
          <OtherCompanies />
        </div>
      </main>
    );

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <div className="w-full max-w-md rounded-2xl border bg-card p-8 text-center shadow-sm">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-warning/10 text-warning">
          <CreditCard className="size-6" />
        </span>
        <h1 className="mt-4 text-xl font-semibold">{companyName} is paused</h1>
        <p className="mt-2 text-sm text-muted-foreground">{reason}, so Workkind can&apos;t be used right now. Please ask your company admin to renew the subscription — your data is safe.</p>
        <div className="mt-6 flex flex-col gap-4">
          <OtherCompanies />
          <div>{logoutButton}</div>
        </div>
      </div>
    </main>
  );
}
