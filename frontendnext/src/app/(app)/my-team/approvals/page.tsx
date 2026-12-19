import type { Metadata } from "next";
import { PageGate } from "@/components/layout/page-gate";
import { TeamApprovalsView } from "@/components/team/team-approvals-view";
import { TeamGate } from "@/components/team/team-gate";

export const metadata: Metadata = { title: "Team Approvals" };

export default function Page() {
  return (
    <PageGate>
      <TeamGate>
        <TeamApprovalsView />
      </TeamGate>
    </PageGate>
  );
}
