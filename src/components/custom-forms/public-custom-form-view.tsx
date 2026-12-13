"use client";

import CustomFormRenderer from "@/components/custom-forms/custom-form-renderer";
import AmbientBackground from "@/components/shared/ambient-background";
import BrandLogo from "@/components/shared/brand-logo";
import { ScaleIn } from "@/components/shared/motion";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  AlertIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  LockIcon,
  OctagonAlertIcon,
  PencilIcon,
} from "@/icons";
import type { PublicCustomFormPayload } from "@/types/custom-forms";
import {
  formatDisplayDate,
  formatIsoToTime12h,
  validateAllCustomFormResponses,
} from "@/utils";
import { useCallback, useEffect, useState } from "react";

type PublicViewState =
  | "loading"
  | "form"
  | "success"
  | "duplicate"
  | "not-open"
  | "closed"
  | "not-found"
  | "network-error";

function getOrCreateDeviceFingerprint(slug: string): string {
  if (typeof window === "undefined") return "";
  const storageKey = `ln_cf_fp_${slug}`;
  try {
    const existing = window.localStorage.getItem(storageKey);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(storageKey, generated);
    return generated;
  } catch {
    return "";
  }
}

export default function PublicCustomFormView({ slug }: { slug: string }) {
  const [viewState, setViewState] = useState<PublicViewState>("loading");
  const [payload, setPayload] = useState<PublicCustomFormPayload | null>(null);
  const [responses, setResponses] = useState<Record<string, unknown>>({});
  const [validationErrors, setValidationErrors] = useState<
    Record<string, string>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [confirmationMessage, setConfirmationMessage] = useState(
    "Thank you! Your response has been recorded.",
  );
  const [editCredentials, setEditCredentials] = useState<{
    submissionId: string;
    editToken: string;
  } | null>(null);
  const [isEditingExisting, setIsEditingExisting] = useState(false);

  const loadForm = useCallback(async () => {
    setViewState("loading");
    setFormError(null);
    try {
      const res = await fetch(
        `/api/custom-forms/${encodeURIComponent(slug)}`,
        { cache: "no-store" },
      );

      if (res.status === 404) {
        setViewState("not-found");
        return;
      }

      if (!res.ok) {
        setViewState("network-error");
        return;
      }

      const data = (await res.json()) as PublicCustomFormPayload;
      setPayload(data);

      if (data.outcome === "open") {
        setViewState("form");
      } else if (data.outcome === "not-open") {
        setViewState("not-open");
      } else if (data.outcome === "closed") {
        setViewState("closed");
      } else {
        setViewState("not-found");
      }
    } catch {
      setViewState("network-error");
    }
  }, [slug]);

  useEffect(() => {
    void loadForm();
  }, [loadForm]);

  const handleResponseChange = (fieldKey: string, value: unknown) => {
    setResponses((prev) => ({ ...prev, [fieldKey]: value }));
    setValidationErrors((prev) => {
      if (!prev[fieldKey]) return prev;
      const next = { ...prev };
      delete next[fieldKey];
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !payload?.form) return;

    const errs = validateAllCustomFormResponses(payload.form.fields, responses);
    setValidationErrors(errs);
    if (Object.keys(errs).length > 0) {
      setFormError(
        "Please review the highlighted fields before submitting.",
      );
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const isPatch = isEditingExisting && editCredentials !== null;
      const res = await fetch(
        `/api/custom-forms/${encodeURIComponent(slug)}/submit`,
        {
          method: isPatch ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isPatch
              ? {
                  submissionId: editCredentials!.submissionId,
                  editToken: editCredentials!.editToken,
                  responses,
                }
              : {
                  responses,
                  fingerprint: getOrCreateDeviceFingerprint(slug),
                  _hp: honeypot,
                },
          ),
        },
      );

      const result = (await res.json().catch(() => null)) as {
        outcome?: string;
        message?: string;
        fieldErrors?: Record<string, string>;
        confirmationMessage?: string;
        allowResponseEditing?: boolean;
        submission?: {
          id: string;
          editToken?: string;
        };
      } | null;

      if (!result) {
        setFormError(
          "We received an unexpected server response. Please try again.",
        );
        return;
      }

      if (result.outcome === "success") {
        setConfirmationMessage(
          result.confirmationMessage ||
            payload.form.settings.confirmationMessage ||
            "Thank you! Your response has been recorded.",
        );
        if (result.submission?.id && result.submission?.editToken) {
          setEditCredentials({
            submissionId: result.submission.id,
            editToken: result.submission.editToken,
          });
        }
        setIsEditingExisting(false);
        setViewState("success");
      } else if (result.outcome === "duplicate") {
        setViewState("duplicate");
      } else if (result.outcome === "not-open") {
        setViewState("not-open");
      } else if (result.outcome === "closed") {
        setViewState("closed");
      } else if (result.outcome === "not-found") {
        setViewState("not-found");
      } else {
        if (result.fieldErrors) {
          setValidationErrors(result.fieldErrors);
        }
        setFormError(
          result.message ||
            "Unable to submit your response. Please check your entries.",
        );
      }
    } catch {
      setFormError(
        "Network connection issue. Please check your internet connection and tap Submit again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitAnother = () => {
    setResponses({});
    setValidationErrors({});
    setFormError(null);
    setEditCredentials(null);
    setIsEditingExisting(false);
    setViewState("form");
  };

  const handleEditSubmission = () => {
    setFormError(null);
    setValidationErrors({});
    setIsEditingExisting(true);
    setViewState("form");
  };

  const timezone = payload?.timezone || "Africa/Lagos";
  const form = payload?.form;

  return (
    <div className="relative flex min-h-dvh flex-col justify-between overflow-x-hidden overflow-y-auto bg-(--ln-bg-canvas) px-4 py-5 text-(--ln-fg-primary) transition-colors duration-200 sm:px-6 sm:py-8">
      <AmbientBackground intensity="soft" />

      {/* Brand Header */}
      <header className="relative z-10 mx-auto flex w-full max-w-lg items-center justify-between py-1">
        <BrandLogo size="sm" href={undefined} />
        {viewState === "form" && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
            </span>
            {isEditingExisting ? "Editing Response" : "Form Open"}
          </span>
        )}
      </header>

      {/* Main Container */}
      <main className="relative z-10 mx-auto my-auto w-full max-w-lg py-4">
        {viewState === "form" && form ? (
          <ScaleIn>
            <CustomFormRenderer
              title={form.title}
              description={form.description}
              instructions={form.instructions}
              introText={form.introText}
              fields={form.fields}
              responses={responses}
              onResponseChange={handleResponseChange}
              validationErrors={validationErrors}
              formError={formError}
              isSubmitting={isSubmitting}
              submitLabel={
                isEditingExisting ? "Update My Response" : "Submit Response"
              }
              submittingLabel={
                isEditingExisting
                  ? "Updating response..."
                  : "Submitting response..."
              }
              onSubmit={handleSubmit}
              honeypotValue={honeypot}
              onHoneypotChange={setHoneypot}
            />
          </ScaleIn>
        ) : (
          <div className="overflow-hidden rounded-3xl border border-(--ln-border) bg-(--ln-surface)/95 p-6 shadow-theme-lg backdrop-blur-xl sm:p-8">
            {viewState === "loading" && (
              <ScaleIn className="flex flex-col items-center py-8 text-center">
                <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-(--ln-surface-warm) text-brand-500 dark:text-brand-400">
                  <Spinner className="size-7" />
                </div>
                <h2 className="text-base font-bold text-(--ln-fg-primary)">
                  Loading form...
                </h2>
                <p className="mt-1 text-xs text-(--ln-fg-muted)">
                  Connecting to Light Nation forms service.
                </p>
              </ScaleIn>
            )}

            {viewState === "success" && (
              <ScaleIn className="flex flex-col items-center py-4 text-center">
                <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 ring-8 ring-emerald-500/8 dark:text-emerald-400">
                  <CheckCircleIcon className="size-9" />
                </div>
                <span className="rounded-full bg-emerald-500/12 px-3 py-0.5 text-[11px] font-semibold tracking-wide text-emerald-700 uppercase dark:text-emerald-300">
                  Response Saved
                </span>
                <h1 className="mt-3 text-xl font-bold text-(--ln-fg-primary)">
                  {form?.title}
                </h1>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-(--ln-fg-secondary)">
                  {confirmationMessage}
                </p>

                <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row sm:justify-center">
                  {form?.settings.allowResponseEditing && editCredentials && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleEditSubmission}
                    >
                      <PencilIcon className="size-4" />
                      Edit My Response
                    </Button>
                  )}
                  {form?.settings.allowMultipleSubmissions && (
                    <Button type="button" onClick={handleSubmitAnother}>
                      Submit Another Response
                    </Button>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-(--ln-fg-muted)">
                  <CheckIcon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>You may safely close this page.</span>
                </div>
              </ScaleIn>
            )}

            {viewState === "duplicate" && (
              <ScaleIn className="flex flex-col items-center py-4 text-center">
                <div className="mb-3.5 flex size-14 items-center justify-center rounded-full bg-amber-500/12 text-amber-600 ring-8 ring-amber-500/8 dark:text-amber-400">
                  <AlertIcon className="size-7" />
                </div>
                <span className="rounded-full bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 uppercase dark:text-amber-300">
                  Already Submitted
                </span>
                <h1 className="mt-2 text-lg font-bold text-(--ln-fg-primary)">
                  Response Already Received
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-(--ln-fg-muted)">
                  Multiple submissions are disabled for{" "}
                  <strong className="text-(--ln-fg-primary)">
                    {form?.title || "this form"}
                  </strong>
                  . Your previous submission has already been recorded.
                </p>
              </ScaleIn>
            )}

            {viewState === "not-open" && (
              <ScaleIn className="flex flex-col items-center py-4 text-center">
                <div className="mb-3.5 flex size-14 items-center justify-center rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-400">
                  <ClockIcon className="size-7" />
                </div>
                <span className="rounded-full bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 uppercase dark:text-amber-300">
                  Not Yet Open
                </span>
                <h1 className="mt-2 text-lg font-bold text-(--ln-fg-primary)">
                  {form?.title || "Form Opening Soon"}
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-(--ln-fg-muted)">
                  This form is not yet accepting responses.
                  {form?.settings.opensAt && (
                    <>
                      {" "}
                      It opens on{" "}
                      <strong className="text-(--ln-fg-primary)">
                        {formatDisplayDate(form.settings.opensAt.slice(0, 10))}
                      </strong>{" "}
                      at{" "}
                      <strong className="text-(--ln-fg-primary)">
                        {formatIsoToTime12h(form.settings.opensAt, timezone)}
                      </strong>
                      .
                    </>
                  )}
                </p>
              </ScaleIn>
            )}

            {viewState === "closed" && (
              <ScaleIn className="flex flex-col items-center py-4 text-center">
                <div className="mb-3.5 flex size-14 items-center justify-center rounded-full bg-(--ln-surface-warm) text-(--ln-fg-muted)">
                  <LockIcon className="size-7" />
                </div>
                <span className="rounded-full bg-(--ln-surface-warm) px-2.5 py-0.5 text-[11px] font-semibold text-(--ln-fg-secondary) uppercase">
                  Form Closed
                </span>
                <h1 className="mt-2 text-lg font-bold text-(--ln-fg-primary)">
                  This Form Is No Longer Accepting Responses
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-(--ln-fg-muted)">
                  Submissions for{" "}
                  <strong className="text-(--ln-fg-primary)">
                    {form?.title || "this form"}
                  </strong>{" "}
                  have closed.
                  {form?.settings.closesAt && (
                    <>
                      {" "}
                      Closing time was{" "}
                      <strong className="text-(--ln-fg-primary)">
                        {formatDisplayDate(
                          form.settings.closesAt.slice(0, 10),
                        )}{" "}
                        at{" "}
                        {formatIsoToTime12h(form.settings.closesAt, timezone)}
                      </strong>
                      .
                    </>
                  )}
                </p>
              </ScaleIn>
            )}

            {viewState === "not-found" && (
              <ScaleIn className="flex flex-col items-center py-4 text-center">
                <div className="mb-3.5 flex size-14 items-center justify-center rounded-full bg-red-500/12 text-red-600 dark:text-red-400">
                  <OctagonAlertIcon className="size-7" />
                </div>
                <span className="rounded-full bg-red-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 uppercase dark:text-red-300">
                  Form Unavailable
                </span>
                <h1 className="mt-2 text-lg font-bold text-(--ln-fg-primary)">
                  Form Not Found or Unpublished
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-(--ln-fg-muted)">
                  This link may be outdated, unpublished, or archived. Please
                  contact the ministry or department administrator for an
                  updated link.
                </p>
              </ScaleIn>
            )}

            {viewState === "network-error" && (
              <ScaleIn className="flex flex-col items-center py-4 text-center">
                <div className="mb-3.5 flex size-14 items-center justify-center rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-400">
                  <AlertIcon className="size-7" />
                </div>
                <h1 className="text-lg font-bold text-(--ln-fg-primary)">
                  Unable to Load Form
                </h1>
                <p className="mt-1.5 text-xs text-(--ln-fg-muted)">
                  Please check your network connection and try again.
                </p>
                <Button type="button" onClick={loadForm} className="mt-4">
                  Retry
                </Button>
              </ScaleIn>
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="relative z-10 mx-auto w-full max-w-lg py-2 text-center text-[11px] text-(--ln-fg-muted)">
        {payload?.churchName || "Light Nation"}{" "}
        {payload?.branchName || "Ibadan"} · Official Forms Portal
      </footer>
    </div>
  );
}
