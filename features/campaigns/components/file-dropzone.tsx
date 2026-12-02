"use client";

import * as React from "react";
import { UploadCloud, FileText, AlertCircle } from "lucide-react";
import { cn } from "@/lib/cn";

export interface FileDropzoneProps {
  id: string;
  accept: string;
  label: string;
  helperText: string;
  disabled?: boolean;
  busy?: boolean;
  busyLabel?: string;
  error?: string | null;
  onFileSelected: (file: File) => void;
}

export function FileDropzone({
  id,
  accept,
  label,
  helperText,
  disabled = false,
  busy = false,
  busyLabel = "Uploading...",
  error,
  onFileSelected,
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);

  const isDisabled = disabled || busy;

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || isDisabled) return;
    const file = files[0];
    if (file) {
      onFileSelected(file);
    }
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={isDisabled ? -1 : 0}
        aria-disabled={isDisabled}
        aria-label={label}
        onClick={() => {
          if (!isDisabled) inputRef.current?.click();
        }}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !isDisabled) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDisabled) setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed px-4 py-6 text-center transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2",
          isDisabled
            ? "cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 opacity-65"
            : "cursor-pointer border-[var(--border-default)] bg-[var(--bg-canvas)]/70 hover:border-[var(--accent-primary)]/60 hover:bg-[var(--bg-subtle)]/40",
          dragging && "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/40"
        )}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          disabled={isDisabled}
          className="sr-only"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-[var(--shadow-xs)]">
          {busy ? (
            <FileText className="h-4 w-4 animate-pulse" aria-hidden="true" />
          ) : (
            <UploadCloud className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-[var(--ink-primary)]">
            {busy ? busyLabel : label}
          </p>
          <p className="text-xs text-[var(--ink-muted)]">{helperText}</p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
