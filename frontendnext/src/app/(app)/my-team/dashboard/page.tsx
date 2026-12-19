import type { Metadata } from "next";
import { PageGate } from "@/components/layout/page-gate";
import { TeamDashboard } from "@/components/team/team-dashboard";
import { TeamGate } from "@/components/team/team-gate";

export const metadata: Metadata = { title: "Team Dashboard" };

export default function Page() {
  return (
    <PageGate>
      <TeamGate>
        <TeamDashboard />
      </TeamGate>
    </PageGate>
  );
}
