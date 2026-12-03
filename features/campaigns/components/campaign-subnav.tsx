import Link from "next/link";
import {
  FileSpreadsheet,
  BrainCircuit,
  Sparkles,
  Building2,
  UserCheck,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { cn } from "@/lib/cn";

export type CampaignSubnavTab =
  | "overview"
  | "intelligence"
  | "prompts"
  | "company_fit"
  | "title_fit"
  | "post_fit_validation"
  | "qualified_leads";

export function CampaignSubnav({
  campaignId,
  activeTab,
}: {
  campaignId: string;
  activeTab: CampaignSubnavTab;
}) {
  const tabs: Array<{
    key: CampaignSubnavTab;
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  }> = [
    {
      key: "overview",
      label: "Overview & Ingestion",
      href: `/campaigns/${campaignId}`,
      icon: FileSpreadsheet,
    },
    {
      key: "intelligence",
      label: "ICP Intelligence",
      href: `/campaigns/${campaignId}/intelligence`,
      icon: BrainCircuit,
    },
    {
      key: "prompts",
      label: "Prompt Studio",
      href: `/campaigns/${campaignId}/prompts`,
      icon: Sparkles,
    },
    {
      key: "company_fit",
      label: "Company Fit",
      href: `/campaigns/${campaignId}/qualification/company`,
      icon: Building2,
    },
    {
      key: "title_fit",
      label: "Title Fit",
      href: `/campaigns/${campaignId}/qualification/title`,
      icon: UserCheck,
    },
    {
      key: "post_fit_validation",
      label: "Post-Fit Checks",
      href: `/campaigns/${campaignId}/validation`,
      icon: ShieldCheck,
    },
    {
      key: "qualified_leads",
      label: "Qualified Leads",
      href: `/campaigns/${campaignId}/qualified`,
      icon: CheckCircle2,
    },
  ];

  return (
    <nav
      aria-label="Campaign sections"
      className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] pb-3"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = tab.key === activeTab;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-2 rounded-[var(--radius-md)] border px-3 py-1.5 text-xs font-medium transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]",
              active
                ? "border-[var(--accent-primary)]/30 bg-[var(--accent-primary-soft)] text-[var(--accent-primary-hover)]"
                : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden={true} />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
