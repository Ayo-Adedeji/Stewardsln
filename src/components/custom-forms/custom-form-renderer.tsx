"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AlertIcon, CheckIcon } from "@/icons";
import type { CustomFormField } from "@/types/custom-forms";

interface CustomFormRendererProps {
  title: string;
  description?: string;
  instructions?: string;
  introText?: string;
  fields: CustomFormField[];
  responses: Record<string, unknown>;
  onResponseChange: (fieldKey: string, value: unknown) => void;
  validationErrors?: Record<string, string>;
  formError?: string | null;
  isSubmitting?: boolean;
  submitLabel?: string;
  submittingLabel?: string;
  onSubmit: (e: React.FormEvent) => void;
  honeypotValue?: string;
  onHoneypotChange?: (val: string) => void;
  isPreview?: boolean;
}

export default function CustomFormRenderer({
  title,
  description,
  instructions,
  introText,
  fields,
  responses,
  onResponseChange,
  validationErrors = {},
  formError,
  isSubmitting = false,
  submitLabel = "Submit Response",
  submittingLabel = "Submitting response...",
  onSubmit,
  honeypotValue = "",
  onHoneypotChange,
  isPreview = false,
}: CustomFormRendererProps) {
  const activeFields = fields.filter((f) => !f.isArchived);

  return (
    <div className="overflow-hidden rounded-3xl border border-(--ln-border) bg-(--ln-surface)/95 shadow-theme-lg backdrop-blur-xl">
      {/* Header Banner */}
      <div className="relative overflow-hidden border-b border-(--ln-border) bg-(--ln-surface-warm) px-5 py-5 sm:px-6">
        <div className="pointer-events-none absolute -top-10 -end-10 size-28 rounded-full bg-brand-500/12 blur-2xl" />
        <div className="relative z-10 space-y-2">
          {introText?.trim() && (
            <p className="text-xs font-semibold tracking-wider text-brand-600 uppercase dark:text-brand-400">
              {introText}
            </p>
          )}
          <h1 className="text-lg font-bold tracking-tight text-(--ln-fg-primary) sm:text-xl">
            {title.trim() || "Untitled Custom Form"}
          </h1>
          {description?.trim() && (
            <p className="text-sm leading-relaxed text-(--ln-fg-secondary)">
              {description}
            </p>
          )}
          {instructions?.trim() && (
            <div className="mt-2 rounded-xl border border-(--ln-border) bg-(--ln-surface) px-3.5 py-2.5 text-xs leading-relaxed text-(--ln-fg-muted)">
              <strong className="me-1 font-semibold text-(--ln-fg-primary)">
                Instructions:
              </strong>
              {instructions}
            </div>
          )}
        </div>
      </div>

      {/* Form Body */}
      <div className="p-5 sm:p-6">
        {formError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
          >
            <AlertIcon className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>{formError}</span>
          </div>
        )}

        {activeFields.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-(--ln-border) bg-(--ln-surface-warm)/30 p-6 text-center text-xs text-(--ln-fg-muted)">
            {isPreview
              ? "Add questions in the Form Builder to see them rendered here."
              : "This form currently has no active questions."}
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-5" noValidate>
            {/* Anti-spam honeypot field (hidden from real users) */}
            {onHoneypotChange && (
              <div className="hidden" aria-hidden="true">
                <label htmlFor="_hp_website">Website</label>
                <input
                  id="_hp_website"
                  name="_hp_website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypotValue}
                  onChange={(e) => onHoneypotChange(e.target.value)}
                />
              </div>
            )}

            {activeFields.map((field) => {
              const value = responses[field.fieldKey];
              const err = validationErrors[field.fieldKey];
              const rules = field.validationRules || {};

              return (
                <Field key={field.fieldKey} invalid={Boolean(err)}>
                  <FieldLabel className="text-sm font-medium text-(--ln-fg-primary)">
                    <span>{field.label || "Untitled Question"}</span>
                    {field.isRequired && (
                      <span className="text-brand-500" aria-hidden="true">
                        *
                      </span>
                    )}
                  </FieldLabel>

                  {field.description?.trim() && (
                    <FieldDescription className="text-xs leading-relaxed text-(--ln-fg-muted)">
                      {field.description}
                    </FieldDescription>
                  )}

                  {field.fieldType === "long_text" ? (
                    <Textarea
                      disabled={isSubmitting}
                      value={String(value ?? "")}
                      onChange={(e) =>
                        onResponseChange(field.fieldKey, e.target.value)
                      }
                      placeholder={
                        field.placeholder ||
                        `Enter ${field.label.toLowerCase()}`
                      }
                      rows={4}
                      maxLength={rules.maxLength ?? undefined}
                      className="min-h-24 text-base sm:text-sm"
                    />
                  ) : field.fieldType === "dropdown" ? (
                    <Select
                      value={String(value ?? "")}
                      disabled={isSubmitting}
                      onValueChange={(val) =>
                        onResponseChange(field.fieldKey, val ?? "")
                      }
                    >
                      <SelectTrigger className="h-12 text-base sm:h-11 sm:text-sm">
                        <SelectValue
                          placeholder={
                            field.placeholder || "Select an option..."
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {field.options.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : field.fieldType === "radio" ? (
                    <div className="space-y-2 pt-1" role="radiogroup">
                      {field.options.map((opt) => {
                        const checked = value === opt;
                        return (
                          <label
                            key={opt}
                            className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                              checked
                                ? "border-brand-500 bg-brand-500/8 text-(--ln-fg-primary)"
                                : "border-(--ln-border) bg-(--ln-surface-warm)/30 text-(--ln-fg-primary) hover:bg-(--ln-surface-warm)"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`field-${field.fieldKey}`}
                              value={opt}
                              checked={checked}
                              disabled={isSubmitting}
                              onChange={() =>
                                onResponseChange(field.fieldKey, opt)
                              }
                              className="size-4 text-brand-600 focus:ring-brand-500"
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : field.fieldType === "single_choice" ? (
                    <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                      {field.options.map((opt) => {
                        const selected = value === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={isSubmitting}
                            onClick={() =>
                              onResponseChange(field.fieldKey, opt)
                            }
                            className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-start text-sm font-medium transition-all ${
                              selected
                                ? "border-brand-500 bg-brand-500/10 text-brand-700 ring-2 ring-brand-500/20 dark:text-brand-300"
                                : "border-(--ln-border) bg-(--ln-surface-warm)/30 text-(--ln-fg-primary) hover:border-(--ln-border-strong)"
                            }`}
                          >
                            <span className="truncate">{opt}</span>
                            {selected && (
                              <CheckIcon className="size-4 shrink-0 text-brand-600 dark:text-brand-400" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : field.fieldType === "checkboxes" ? (
                    <div className="space-y-2 pt-1">
                      {field.options.map((opt) => {
                        const arr = Array.isArray(value)
                          ? (value as string[])
                          : [];
                        const isChecked = arr.includes(opt);
                        return (
                          <label
                            key={opt}
                            className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                              isChecked
                                ? "border-brand-500 bg-brand-500/8 text-(--ln-fg-primary)"
                                : "border-(--ln-border) bg-(--ln-surface-warm)/30 text-(--ln-fg-primary) hover:bg-(--ln-surface-warm)"
                            }`}
                          >
                            <Checkbox
                              checked={isChecked}
                              disabled={isSubmitting}
                              onCheckedChange={(checked) => {
                                const next = checked
                                  ? [...arr, opt]
                                  : arr.filter((item) => item !== opt);
                                onResponseChange(field.fieldKey, next);
                              }}
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : field.fieldType === "yes_no" ? (
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      {(["yes", "no"] as const).map((choice) => {
                        const selected = value === choice;
                        return (
                          <button
                            key={choice}
                            type="button"
                            disabled={isSubmitting}
                            onClick={() =>
                              onResponseChange(field.fieldKey, choice)
                            }
                            className={`min-h-11 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all ${
                              selected
                                ? "border-brand-500 bg-brand-500/12 text-brand-700 ring-2 ring-brand-500/20 dark:text-brand-300"
                                : "border-(--ln-border) bg-(--ln-surface-warm)/35 text-(--ln-fg-secondary) hover:bg-(--ln-surface-warm)"
                            }`}
                          >
                            {choice === "yes" ? "Yes" : "No"}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <Input
                      type={
                        field.fieldType === "email"
                          ? "email"
                          : field.fieldType === "phone"
                            ? "tel"
                            : field.fieldType === "number"
                              ? "number"
                              : field.fieldType === "date"
                                ? "date"
                                : field.fieldType === "time"
                                  ? "time"
                                  : field.fieldType === "datetime"
                                    ? "datetime-local"
                                    : "text"
                      }
                      inputMode={
                        field.fieldType === "email"
                          ? "email"
                          : field.fieldType === "phone"
                            ? "tel"
                            : field.fieldType === "number"
                              ? "decimal"
                              : undefined
                      }
                      autoComplete={
                        field.fieldType === "email"
                          ? "email"
                          : field.fieldType === "phone"
                            ? "tel"
                            : undefined
                      }
                      min={
                        field.fieldType === "number" &&
                        rules.min !== null &&
                        rules.min !== undefined
                          ? rules.min
                          : field.fieldType === "date" && rules.minDate
                            ? rules.minDate
                            : field.fieldType === "datetime" && rules.minDate
                              ? `${rules.minDate.slice(0, 10)}T00:00`
                              : undefined
                      }
                      max={
                        field.fieldType === "number" &&
                        rules.max !== null &&
                        rules.max !== undefined
                          ? rules.max
                          : field.fieldType === "date" && rules.maxDate
                            ? rules.maxDate
                            : field.fieldType === "datetime" && rules.maxDate
                              ? `${rules.maxDate.slice(0, 10)}T23:59`
                              : undefined
                      }
                      disabled={isSubmitting}
                      value={String(value ?? "")}
                      onChange={(e) =>
                        onResponseChange(field.fieldKey, e.target.value)
                      }
                      placeholder={
                        field.placeholder ||
                        `Enter ${field.label.toLowerCase()}`
                      }
                      className="h-12 text-base sm:h-11 sm:text-sm"
                    />
                  )}

                  {err && <FieldError>{err}</FieldError>}
                </Field>
              );
            })}

            <div className="pt-2">
              <Button
                type="submit"
                size="lg"
                loading={isSubmitting}
                loadingText={submittingLabel}
                className="h-12 w-full text-base font-semibold"
              >
                {submitLabel}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
