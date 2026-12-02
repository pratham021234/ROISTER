import * as React from "react";
import { cn } from "@/lib/cn";

export type BadgeVariant = "neutral" | "clay" | "honey" | "success" | "warning" | "danger" | "info";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  dot?: boolean;
}

const badgeVariantClasses: Record<BadgeVariant, string> = {
  neutral: "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-default)]",
  clay: "bg-[var(--accent-primary-soft)] text-[var(--accent-primary-hover)] border-[var(--accent-primary)]/20",
  honey: "bg-[var(--accent-honey-soft)] text-[#7a4b0f] border-[var(--accent-honey)]/50",
  success:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  warning:
    "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  danger:
    "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
  info: "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
};

const dotClasses: Record<BadgeVariant, string> = {
  neutral: "bg-[var(--ink-muted)]",
  clay: "bg-[var(--accent-primary)]",
  honey: "bg-[#b97719]",
  success: "bg-[var(--status-success)]",
  warning: "bg-[var(--status-warning)]",
  danger: "bg-[var(--status-danger)]",
  info: "bg-[var(--status-info)]",
};

export function Badge({
  className,
  variant = "neutral",
  dot = false,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-4 whitespace-nowrap",
        badgeVariantClasses[variant],
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn("h-1.5 w-1.5 rounded-full shrink-0", dotClasses[variant])}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
