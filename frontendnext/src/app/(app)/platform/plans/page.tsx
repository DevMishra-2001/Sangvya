import type { Metadata } from "next";
import { PageGate } from "@/components/layout/page-gate";
import { PlansView } from "@/components/platform/plans-view";

export const metadata: Metadata = { title: "Plans & payments" };

export default function Page() {
  return (
    <PageGate>
      <PlansView />
    </PageGate>
  );
}
