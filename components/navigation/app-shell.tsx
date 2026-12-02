"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FolderKanban, Settings, Menu, X, UserCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { BrandMark } from "./brand-mark";
import { Breadcrumbs } from "./breadcrumbs";
import { Badge } from "@/components/ui/badge";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  matchPrefix: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/campaigns",
    label: "Campaigns",
    icon: FolderKanban,
    matchPrefix: "/campaigns",
  },
  {
    href: "/settings",
    label: "Settings",
    icon: Settings,
    matchPrefix: "/settings",
  },
];

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary navigation" className="space-y-1">
      <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-subtle)]">
        Qualification
      </p>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.matchPrefix}/`);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group flex items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-sm font-medium transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]",
              active
                ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)] border border-[var(--border-subtle)]"
                : "text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--bg-muted)]/60 hover:text-[var(--ink-primary)]"
            )}
          >
            <Icon
              className={cn(
                "h-4 w-4 shrink-0 transition-colors",
                active
                  ? "text-[var(--accent-primary)]"
                  : "text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)]"
              )}
              aria-hidden={true}
            />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export interface AppShellProps {
  children: React.ReactNode;
  workspaceLabel?: string;
  accountLabel?: string;
  accountSublabel?: string;
  environmentStatusLabel?: string;
  environmentHealthy?: boolean;
  statusIndicator?: React.ReactNode;
}

export function AppShell({
  children,
  workspaceLabel = "Outbound Workspace",
  accountLabel = "Local Workspace",
  accountSublabel = "Authentication not enabled",
  environmentStatusLabel = "Setup Pending",
  environmentHealthy = false,
  statusIndicator,
}: AppShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);

  const closeMobileNav = () => setMobileNavOpen(false);

  React.useEffect(() => {
    if (!mobileNavOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileNavOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileNavOpen]);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[var(--bg-subtle)]/75">
      <div className="space-y-6 p-4">
        <div className="flex items-center justify-between px-1.5 pt-1">
          <Link
            href="/campaigns"
            onClick={closeMobileNav}
            className="rounded-[var(--radius-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <BrandMark />
          </Link>
          <button
            type="button"
            onClick={closeMobileNav}
            aria-label="Close navigation menu"
            className="rounded-[var(--radius-md)] p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--ink-primary)] lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 shadow-[var(--shadow-xs)]">
          <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-subtle)]">
            Workspace
          </p>
          <p className="mt-0.5 truncate text-sm font-medium text-[var(--ink-primary)]">
            {workspaceLabel}
          </p>
        </div>

        <React.Suspense
          fallback={
            <nav aria-label="Primary navigation" className="space-y-1">
              <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-subtle)]">
                Qualification
              </p>
            </nav>
          }
        >
          <SidebarNav onNavigate={closeMobileNav} />
        </React.Suspense>
      </div>

      <div className="border-t border-[var(--border-subtle)] p-4">
        <div className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary-soft)] text-[var(--accent-primary-hover)]">
            <UserCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-[var(--ink-primary)]">{accountLabel}</p>
            <p className="truncate text-xs text-[var(--ink-muted)]">{accountSublabel}</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[var(--border-subtle)] lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile navigation drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-[var(--ink-primary)]/35 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 border-r border-[var(--border-default)] bg-[var(--bg-canvas)] shadow-[var(--shadow-md)]">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 px-4 backdrop-blur-sm sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <React.Suspense
              fallback={<span className="text-sm text-[var(--ink-muted)]">Workspace</span>}
            >
              <Breadcrumbs />
            </React.Suspense>
          </div>

          <div className="flex items-center gap-2.5">
            <Link href="/settings">
              {statusIndicator ?? (
                <Badge variant={environmentHealthy ? "success" : "warning"} dot>
                  {environmentStatusLabel}
                </Badge>
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 py-8 sm:px-8">
          <div className="mx-auto w-full max-w-[1160px] animate-page-enter">{children}</div>
        </main>
      </div>
    </div>
  );
}
