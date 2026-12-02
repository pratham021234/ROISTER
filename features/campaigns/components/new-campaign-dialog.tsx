"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { Button, Dialog, FormField, Input, Textarea, useToast } from "@/components/ui";
import { createCampaignSchema } from "@/features/campaigns/schemas/campaign-schemas";
import type { CampaignListItem } from "@/features/campaigns/server/campaign-service";

export interface NewCampaignDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (campaign: CampaignListItem) => void;
}

export function NewCampaignDialog({ open, onClose, onCreated }: NewCampaignDialogProps) {
  const router = useRouter();
  const { pushToast } = useToast();

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const resetForm = React.useCallback(() => {
    setName("");
    setDescription("");
    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(false);
  }, []);

  const handleClose = () => {
    if (submitting) return;
    resetForm();
    onClose();
  };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFieldErrors({});
    setSubmitError(null);

    const parsed = createCampaignSchema.safeParse({ name, description });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] ? String(issue.path[0]) : "_root";
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await response.json()) as {
        ok: boolean;
        data?: { campaign: CampaignListItem };
        error?: { code: string; message: string; fieldErrors?: Record<string, string> };
      };

      if (!response.ok || !payload.ok || !payload.data) {
        if (payload.error?.fieldErrors) {
          setFieldErrors(payload.error.fieldErrors);
        }
        setSubmitError(payload.error?.message ?? "Unable to create campaign.");
        setSubmitting(false);
        return;
      }

      const created = payload.data.campaign;
      pushToast({
        variant: "success",
        title: "Campaign created",
        description: `"${created.name}" is ready for CSV and ICP PDF uploads.`,
      });

      resetForm();
      onClose();
      onCreated?.(created);
      router.push(`/campaigns/${created.id}`);
      router.refresh();
    } catch {
      setSubmitError("Network error while creating the campaign. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title="Create Qualification Campaign"
      description="Start a new workspace for lead CSV ingestion, preprocessing, and ICP document upload."
    >
      <form id="new-campaign-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <FormField
          label="Campaign Name"
          htmlFor="campaign-name-input"
          required
          error={fieldErrors.name}
          hint="Use a clear identifier such as Q4 Enterprise FinTech Outbound."
        >
          <Input
            id="campaign-name-input"
            name="name"
            placeholder="e.g. Series B RevOps Leaders — Q4"
            value={name}
            onChange={(e) => setName(e.target.value)}
            hasError={Boolean(fieldErrors.name)}
            disabled={submitting}
            autoFocus
            maxLength={120}
          />
        </FormField>

        <FormField
          label="Description"
          htmlFor="campaign-description-input"
          error={fieldErrors.description}
          hint="Optional notes about the target segment, source list, or campaign owner."
        >
          <Textarea
            id="campaign-description-input"
            name="description"
            placeholder="Optional context about this lead list or ICP target..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            hasError={Boolean(fieldErrors.description)}
            disabled={submitting}
            maxLength={1000}
            className="min-h-[84px]"
          />
        </FormField>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] pt-4">
          <Button type="button" variant="ghost" onClick={handleClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Create Campaign
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
