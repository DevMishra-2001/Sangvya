"use client";

import { Users } from "lucide-react";
import { EmptyState, NotLinkedState } from "@/components/common/empty-state";
import { useUser } from "@/stores/auth-store";

// Team pages opened by someone with no team (e.g. an old link). The server refuses the data too.
export function TeamGate({ children }: { children: React.ReactNode }) {
  const user = useUser();
  if (!user.employee_id) return <NotLinkedState />;
  if (!user.team_size) return <EmptyState icon={Users} title="Nobody reports to you" description="When someone's “Reports to” is set to you, your team shows up here." />;
  return children;
}
