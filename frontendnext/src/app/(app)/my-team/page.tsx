import type { Metadata } from "next";
import { PageGate } from "@/components/layout/page-gate";
import { MyTeamView } from "@/components/team/my-team-view";
import { TeamGate } from "@/components/team/team-gate";

export const metadata: Metadata = { title: "Team Members" };

export default function Page() {
  return (
    <PageGate>
      <TeamGate>
        <MyTeamView />
      </TeamGate>
    </PageGate>
  );
}
