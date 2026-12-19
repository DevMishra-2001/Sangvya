"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePreferenceSync } from "@/hooks/use-preference-sync";
import { useSessionKeepAlive } from "@/hooks/use-session-keep-alive";
import { FONT_SIZE, applyFontSize } from "@/lib/appearance";
import { ONBOARDING_ROUTE, canVisit } from "@/lib/permissions";
import { useAuthStore } from "@/stores/auth-store";
import { Header } from "./header";
import { pageUrls } from "./nav-items";
import { Sidebar } from "./sidebar";
import { TopNav } from "./top-nav";
import { PlatformBanner } from "./platform-banner";
import { CompanySuspended } from "./company-suspended";
import { SubscriptionEnded } from "./subscription-ended";
import { ForcePasswordChange } from "@/components/auth/force-password-change";
import { onCompanySuspended, onSeatsFull, onSubscriptionEnded } from "@/lib/api/client";
import { SeatsFullDialog } from "@/components/billing/seats-full-dialog";
import { useBillingStore } from "@/stores/billing-store";
import { CommandPalette } from "./command-palette";
import { ShortcutsHelp, useKeyboardShortcuts } from "./keyboard-shortcuts";

// Sidebar + header around every logged-in page. proxy.ts already made sure the
// visitor is logged in and allowed on this page; here we load who they are.
// Page content waits for the user inside <PageGate> (see page-gate.tsx).
export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const checked = useAuthStore((s) => s.checked);
  const loadMe = useAuthStore((s) => s.loadMe);
  const fontSize = user?.font_size;

  useSessionKeepAlive();
  usePreferenceSync();
  useKeyboardShortcuts();
  const horizontal = user?.menu_layout === "horizontal";

  useEffect(() => {
    if (!checked) loadMe();
  }, [checked, loadMe]);

  // The cookie was there but the session is gone (e.g. revoked) → log in again
  useEffect(() => {
    if (checked && !user)
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [checked, user, router, pathname]);

  // No company yet → set one up first (proxy.ts does the same on page loads).
  // A Super Admin can work on the platform pages without one.
  const needsCompany = Boolean(user && !user.company_id && !user.is_superadmin);
  useEffect(() => {
    if (needsCompany) router.replace(ONBOARDING_ROUTE);
  }, [needsCompany, router]);

  // Second line of defense behind proxy.ts (e.g. access changed since the token was issued)
  const pages = useAuthStore((s) => s.pages);
  const allowed =
    !user || !user.company_id || canVisit(pageUrls(pages), pathname);
  useEffect(() => {
    if (!allowed)
      router.replace(`/forbidden?from=${encodeURIComponent(pathname)}`);
  }, [allowed, router, pathname]);

  // The user's own font size (logged out → default)
  useEffect(() => {
    applyFontSize(fontSize ?? FONT_SIZE.default);
  }, [fontSize]);

  // Suspended by the Super Admin: an API call said so → reload who I am (company.status)
  const company = useAuthStore((s) => s.company);
  const subscription = useAuthStore((s) => s.subscription);
  useEffect(() => {
    onCompanySuspended(() => void loadMe());
    // Trial / plan ran out while the app was open → reload who I am (subscription)
    onSubscriptionEnded(() => void loadMe());
    onSeatsFull((s) => useBillingStore.getState().setSeatsFull(s));
    return () => {
      onCompanySuspended(() => {});
      onSubscriptionEnded(() => {});
      onSeatsFull(() => {});
    };
  }, [loadMe]);
  if (user?.must_change_password)
    return <ForcePasswordChange name={user.name} />;
  if (user && company?.status === "suspended" && !user.is_superadmin)
    return <CompanySuspended companyName={company.name} />;
  if (user && company && subscription && !subscription.usable && !user.is_superadmin)
    return <SubscriptionEnded companyName={company.name} access={subscription} />;

  return (
    <div className="flex min-h-screen">
      {/* Keyboard users jump past the menu */}
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      {!horizontal && <Sidebar />}
      <div className="flex min-w-0 flex-1 flex-col">
        <Header brand={horizontal} />
        {horizontal && <TopNav />}
        <PlatformBanner />
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1920px] flex-1 px-3 py-3 outline-none sm:px-4 sm:py-4"
        >
          {children}
        </main>
      </div>
      {user && (
        <>
          <CommandPalette />
          <ShortcutsHelp />
          <SeatsFullDialog />
        </>
      )}
    </div>
  );
}
