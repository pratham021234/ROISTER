export interface WorkspaceSession {
  userId: string;
  email: string;
  displayName: string;
  role: "owner" | "admin" | "member";
  workspaceId: string;
  workspaceName: string;
  isAuthenticated: boolean;
}

/**
 * Authentication-ready session resolver.
 * Returns null until an identity provider or session middleware is connected.
 * Downstream modules should authorize against this boundary rather than reading cookies directly.
 */
export async function getCurrentSession(): Promise<WorkspaceSession | null> {
  return null;
}

/**
 * Guard helper for server actions and route handlers once authentication is enabled.
 */
export async function requireWorkspaceContext(): Promise<{
  session: WorkspaceSession | null;
  workspaceScope: string;
}> {
  const session = await getCurrentSession();
  return {
    session,
    workspaceScope: session?.workspaceId ?? "default-workspace",
  };
}
