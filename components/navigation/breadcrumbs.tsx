"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

const SEGMENT_LABELS: Record<string, string> = {
  campaigns: "Campaigns",
  settings: "Settings",
  intelligence: "ICP Intelligence",
  prompts: "Prompt Studio",
  qualification: "Qualification",
  company: "Company Fit",
  title: "Title Fit",
  validation: "Post-Fit Checks",
  qualified: "Qualified Leads",
};

function resolveSegmentLabel(segment: string, previousSegment?: string): string {
  if (SEGMENT_LABELS[segment]) {
    return SEGMENT_LABELS[segment];
  }
  if (previousSegment === "campaigns") {
    return "Campaign Workspace";
  }
  return segment;
}

export function Breadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  const crumbs = segments.map((segment, index) => {
    const href = "/" + segments.slice(0, index + 1).join("/");
    const label = resolveSegmentLabel(segment, segments[index - 1]);
    const isLast = index === segments.length - 1;
    return { href, label, isLast };
  });

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
      <Link
        href="/campaigns"
        className="text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
      >
        Workspace
      </Link>
      {crumbs.map((crumb) => (
        <span key={crumb.href} className="inline-flex items-center gap-1.5">
          <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-subtle)]" aria-hidden="true" />
          {crumb.isLast ? (
            <span className="font-medium text-[var(--ink-primary)]" aria-current="page">
              {crumb.label}
            </span>
          ) : (
            <Link
              href={crumb.href}
              className="text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
            >
              {crumb.label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}
