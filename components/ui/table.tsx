import * as React from "react";
import { cn } from "@/lib/cn";

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]">
      <table className={cn("w-full border-collapse text-left text-sm", className)} {...props} />
    </div>
  );
}

export function TableHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn(
        "border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]",
        className
      )}
      {...props}
    />
  );
}

export function TableBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn("divide-y divide-[var(--border-subtle)]", className)} {...props} />;
}

export function TableRow({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr className={cn("transition-colors hover:bg-[var(--bg-subtle)]/45", className)} {...props} />
  );
}

export function TableHead({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn("px-4 py-3 font-semibold whitespace-nowrap", className)} {...props} />;
}

export function TableCell({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn("px-4 py-3.5 text-sm text-[var(--ink-primary)] align-middle", className)}
      {...props}
    />
  );
}

export function TableEmpty({
  colSpan,
  icon,
  title,
  description,
  action,
}: {
  colSpan: number;
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-6 py-16 text-center">
        <div className="mx-auto flex max-w-md flex-col items-center gap-3">
          {icon && (
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
              {icon}
            </div>
          )}
          <div className="space-y-1">
            <p className="font-[family-name:var(--font-display)] text-base font-semibold text-[var(--ink-primary)]">
              {title}
            </p>
            <p className="text-sm text-[var(--ink-muted)] leading-relaxed">{description}</p>
          </div>
          {action && <div className="pt-1">{action}</div>}
        </div>
      </td>
    </tr>
  );
}
