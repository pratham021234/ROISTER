import * as React from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, hasError = false, type = "text", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        aria-invalid={hasError || undefined}
        className={cn(
          "flex h-9 w-full rounded-[var(--radius-md)] border bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--ink-primary)] transition-colors",
          "placeholder:text-[var(--ink-subtle)] shadow-[var(--shadow-xs)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/30 focus-visible:border-[var(--accent-primary)]",
          "disabled:cursor-not-allowed disabled:bg-[var(--bg-subtle)] disabled:opacity-60",
          hasError
            ? "border-[var(--status-danger)] focus-visible:ring-[var(--status-danger)]/25 focus-visible:border-[var(--status-danger)]"
            : "border-[var(--border-default)] hover:border-[var(--border-strong)]",
          className
        )}
        {...props}
      />
    );
  }
);

Input.displayName = "Input";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, hasError = false, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        aria-invalid={hasError || undefined}
        className={cn(
          "flex min-h-[96px] w-full rounded-[var(--radius-md)] border bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] transition-colors",
          "placeholder:text-[var(--ink-subtle)] shadow-[var(--shadow-xs)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/30 focus-visible:border-[var(--accent-primary)]",
          "disabled:cursor-not-allowed disabled:bg-[var(--bg-subtle)] disabled:opacity-60",
          hasError
            ? "border-[var(--status-danger)] focus-visible:ring-[var(--status-danger)]/25 focus-visible:border-[var(--status-danger)]"
            : "border-[var(--border-default)] hover:border-[var(--border-strong)]",
          className
        )}
        {...props}
      />
    );
  }
);

Textarea.displayName = "Textarea";

export interface FormFieldProps {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: FormFieldProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={htmlFor}
        className="block text-xs font-medium tracking-wide text-[var(--ink-secondary)]"
      >
        {label}
        {required && (
          <span className="ml-0.5 text-[var(--accent-primary)]" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-[var(--status-danger)]" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-[var(--ink-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}
