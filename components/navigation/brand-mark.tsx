import * as React from "react";
import { cn } from "@/lib/cn";

export function BrandMark({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]"
        aria-hidden="true"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M3.5 4.5H16.5L11.75 10.25V15.5L8.25 13.75V10.25L3.5 4.5Z"
            stroke="#2a170e"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="15" cy="14.5" r="2.25" fill="#c2622b" />
        </svg>
      </span>
      {!compact && (
        <span className="font-[family-name:var(--font-display)] text-[1.35rem] font-semibold tracking-[-0.02em] leading-none text-[var(--ink-primary)]">
          roister<span className="text-[var(--accent-primary)]">.</span>
        </span>
      )}
    </div>
  );
}
