"use client";

import * as React from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";

export type ToastVariant = "neutral" | "success" | "warning" | "danger";

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastMessage, "id">) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastMessage[]>([]);

  const dismissToast = React.useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = React.useCallback((toast: Omit<ToastMessage, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => {
          const variant = toast.variant ?? "neutral";
          return (
            <div
              key={toast.id}
              role="status"
              className={cn(
                "pointer-events-auto flex items-start gap-3 rounded-[var(--radius-lg)] border bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-md)] animate-page-enter",
                variant === "success" && "border-[var(--status-success-border)]",
                variant === "warning" && "border-[var(--status-warning-border)]",
                variant === "danger" && "border-[var(--status-danger-border)]",
                variant === "neutral" && "border-[var(--border-default)]"
              )}
            >
              <span className="mt-0.5 shrink-0">
                {variant === "success" && (
                  <CheckCircle2
                    className="h-4 w-4 text-[var(--status-success)]"
                    aria-hidden="true"
                  />
                )}
                {(variant === "warning" || variant === "danger") && (
                  <AlertCircle
                    className={cn(
                      "h-4 w-4",
                      variant === "danger"
                        ? "text-[var(--status-danger)]"
                        : "text-[var(--status-warning)]"
                    )}
                    aria-hidden="true"
                  />
                )}
                {variant === "neutral" && (
                  <Info className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                )}
              </span>
              <div className="flex-1 space-y-0.5">
                <p className="text-sm font-medium text-[var(--ink-primary)]">{toast.title}</p>
                {toast.description && (
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = React.useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider.");
  }
  return ctx;
}
