"use client";

import { PunchCard } from "@/components/attendance/punch-card";
import { TeamDashboard } from "@/components/team/team-dashboard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlParams } from "@/hooks/use-url-params";
import { useCan, useModule, useUser } from "@/stores/auth-store";
import { AnnouncementsPanel } from "./announcements-panel";
import { BirthdayPanel } from "./birthday-panel";
import { CompanyOverview } from "./company-overview";
import { ProgressGraph } from "./progress-graph";
import { WelcomeCard } from "./welcome-card";

// My (everyone) / Team (people with a team) / Company (admin, HR). One person can have all three.
export function DashboardView() {
  const can = useCan();
  const user = useUser();
  const url = useUrlParams();
  const attendanceOn = useModule("attendance");
  const showCompany = can("dashboard.company");
  const showTeam = user.team_size > 0;
  const showPunch = attendanceOn && can("attendance.self") && Boolean(user.employee_id);

  const common = (
    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
      {user.employee_id && <ProgressGraph />}
      <AnnouncementsPanel />
      <BirthdayPanel />
    </div>
  );

  // Nobody reports to them: the dashboard as it always was
  if (!showTeam)
    return (
      <div className="flex flex-col gap-4">
        {showCompany ? <CompanyOverview welcome={<WelcomeCard />} /> : <WelcomeCard />}
        {common}
        {showPunch && <PunchCard />}
      </div>
    );

  const tabs = [{ key: "my", label: "My" }, { key: "team", label: "Team" }, ...(showCompany ? [{ key: "company", label: "Company" }] : [])];
  const first = showCompany ? "company" : "my";
  const tab = tabs.find((t) => t.key === url.get("tab"))?.key ?? first;

  return (
    <Tabs value={tab} onValueChange={(v) => url.set({ tab: v === first ? null : v })} className="gap-4">
      <TabsList aria-label="Dashboard">
        {tabs.map((t) => (
          <TabsTrigger key={t.key} value={t.key} className="px-4">
            {t.label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="my" className="flex flex-col gap-4">
        <WelcomeCard />
        {common}
        {showPunch && <PunchCard />}
      </TabsContent>
      <TabsContent value="team">
        <TeamDashboard />
      </TabsContent>
      {showCompany && (
        <TabsContent value="company" className="flex flex-col gap-4">
          <CompanyOverview welcome={<WelcomeCard />} />
          <div className="grid gap-4 md:grid-cols-2">
            <AnnouncementsPanel />
            <BirthdayPanel />
          </div>
        </TabsContent>
      )}
    </Tabs>
  );
}
