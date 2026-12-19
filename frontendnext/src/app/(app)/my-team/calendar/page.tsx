import type { Metadata } from "next";
import { PageGate } from "@/components/layout/page-gate";
import { TeamCalendarView } from "@/components/team/team-calendar-view";
import { TeamGate } from "@/components/team/team-gate";

export const metadata: Metadata = { title: "Team Calendar" };

export default function Page() {
  return (
    <PageGate>
      <TeamGate>
        <TeamCalendarView />
      </TeamGate>
    </PageGate>
  );
}
