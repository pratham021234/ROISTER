import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--accent-primary)] text-[#fffdf9] border border-transparent shadow-[var(--shadow-xs)] hover:bg-[var(--accent-primary-hover)] active:translate-y-[0.5px]",
  secondary:
    "bg-[var(--bg-subtle)] text-[var(--ink-primary)] border border-[var(--border-default)] hover:bg-[var(--bg-muted)]",
  outline:
    "bg-[var(--bg-surface)] text-[var(--ink-primary)] border border-[var(--border-default)] shadow-[var(--shadow-xs)] hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]",
  ghost:
    "bg-transparent text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]",
  danger:
    "bg-[var(--status-danger)] text-[#fffdf9] border border-transparent shadow-[var(--shadow-xs)] hover:opacity-95",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs font-medium gap-1.5 rounded-[var(--radius-md)]",
  md: "h-9 px-4 text-sm font-medium gap-2 rounded-[var(--radius-md)]",
  lg: "h-10 px-5 text-sm font-semibold gap-2 rounded-[var(--radius-lg)]",
  icon: "h-9 w-9 p-0 rounded-[var(--radius-md)]",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      loading = false,
      disabled,
      children,
      type = "button",
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(
          "inline-flex items-center justify-center whitespace-nowrap transition-all duration-150 select-none cursor-pointer",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]",
          "disabled:pointer-events-none disabled:opacity-50",
          variantClasses[variant],
          sizeClasses[size],
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
