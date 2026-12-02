import { Suspense } from "react";
import { connection } from "next/server";
import { AppShell } from "@/components/navigation/app-shell";
import { Badge } from "@/components/ui/badge";
import { requireWorkspaceContext } from "@/lib/auth";
import { checkDatabaseConnection } from "@/lib/db";
import { getEnvironmentReadiness } from "@/lib/env";

async function EnvironmentStatusBadge() {
  await connection();
  const [readiness, dbStatus] = await Promise.all([
    Promise.resolve(getEnvironmentReadiness()),
    checkDatabaseConnection(),
  ]);

  if (!readiness.requiredConfigured) {
    return (
      <Badge variant="warning" dot>
        Setup Pending
      </Badge>
    );
  }

  if (!dbStatus.connected) {
    return (
      <Badge variant="warning" dot>
        Database Unreachable
      </Badge>
    );
  }

  return (
    <Badge variant="success" dot>
      Services Ready
    </Badge>
  );
}

export default async function AuthenticatedAppLayout({ children }: { children: React.ReactNode }) {
  const { session } = await requireWorkspaceContext();

  return (
    <AppShell
      workspaceLabel={session?.workspaceName ?? "Outbound Workspace"}
      accountLabel={session?.displayName ?? "Local Workspace"}
      accountSublabel={session?.email ?? "Authentication not enabled"}
      statusIndicator={
        <Suspense
          fallback={
            <Badge variant="neutral" dot>
              Checking Setup
            </Badge>
          }
        >
          <EnvironmentStatusBadge />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}
