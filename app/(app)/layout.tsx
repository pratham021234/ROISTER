import { AppShell } from "@/components/navigation/app-shell";
import { requireWorkspaceContext } from "@/lib/auth";
import { getEnvironmentReadiness } from "@/lib/env";

export default async function AuthenticatedAppLayout({ children }: { children: React.ReactNode }) {
  const [{ session }, readiness] = await Promise.all([
    requireWorkspaceContext(),
    Promise.resolve(getEnvironmentReadiness()),
  ]);

  const envHealthy = readiness.databaseConfigured && readiness.geminiConfigured;

  return (
    <AppShell
      workspaceLabel={session?.workspaceName ?? "Outbound Workspace"}
      accountLabel={session?.displayName ?? "Workspace Owner"}
      accountSublabel={session?.email ?? "Auth integration ready"}
      environmentStatusLabel={envHealthy ? "Services Configured" : "Setup Pending"}
      environmentHealthy={envHealthy}
    >
      {children}
    </AppShell>
  );
}
