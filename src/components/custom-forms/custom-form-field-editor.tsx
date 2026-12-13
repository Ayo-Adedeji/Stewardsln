"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowDownIcon, ArrowUpIcon, TrashBinIcon } from "@/icons";
import type {
  CustomFormField,
  CustomFormFieldType,
  CustomFormFieldValidation,
} from "@/types/custom-forms";
import {
  CUSTOM_FORM_FIELD_TYPES,
  fieldTypeRequiresOptions,
  getFieldTypeMeta,
} from "@/utils/custom-forms";
import { useState } from "react";

interface CustomFormFieldEditorProps {
  field: CustomFormField;
  index: number;
  totalCount: number;
  isDragging?: boolean;
  onDragStart: (index: number) => void;
  onDragOver: (e: React.DragEvent, index: number) => void;
  onDrop: (index: number) => void;
  onDragEnd: () => void;
  onChange: (index: number, partial: Partial<CustomFormField>) => void;
  onMove: (index: number, direction: "up" | "down") => void;
  onRemove: (index: number) => void;
}

export default function CustomFormFieldEditor({
  field,
  index,
  totalCount,
  isDragging = false,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onChange,
  onMove,
  onRemove,
}: CustomFormFieldEditorProps) {
  const [newOptionText, setNewOptionText] = useState("");
  const meta = getFieldTypeMeta(field.fieldType);

  const handleTypeChange = (nextType: CustomFormFieldType) => {
    const needsOpts = fieldTypeRequiresOptions(nextType);
    onChange(index, {
      fieldType: nextType,
      options: needsOpts
        ? field.options.length > 0
          ? field.options
          : ["Option 1", "Option 2"]
        : [],
      validationRules: {},
    });
  };

  const handleAddOption = () => {
    const clean = newOptionText.trim();
    if (!clean) return;
    if (field.options.includes(clean)) return;
    onChange(index, { options: [...field.options, clean] });
    setNewOptionText("");
  };

  const handleEditOption = (optIndex: number, value: string) => {
    const updated = [...field.options];
    updated[optIndex] = value;
    onChange(index, { options: updated });
  };

  const handleRemoveOption = (optIndex: number) => {
    onChange(index, {
      options: field.options.filter((_, i) => i !== optIndex),
    });
  };

  const updateValidation = (partial: Partial<CustomFormFieldValidation>) => {
    onChange(index, {
      validationRules: {
        ...field.validationRules,
        ...partial,
      },
    });
  };

  return (
    <div
      draggable
      onDragStart={() => onDragStart(index)}
      onDragOver={(e) => onDragOver(e, index)}
      onDrop={() => onDrop(index)}
      onDragEnd={onDragEnd}
      className={`rounded-2xl border bg-(--ln-surface-warm)/30 p-4 transition-all ${
        isDragging
          ? "border-brand-500 opacity-60 ring-2 ring-brand-500/20"
          : "border-(--ln-border) hover:border-(--ln-border-strong)"
      }`}
    >
      {/* Question Header & Reorder Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--ln-border)/60 pb-3">
        <div className="flex items-center gap-2.5">
          <span
            title="Drag to reorder question"
            className="flex size-7 cursor-grab items-center justify-center rounded-lg border border-(--ln-border) bg-(--ln-surface) text-xs font-bold text-brand-600 active:cursor-grabbing dark:text-brand-400"
          >
            {index + 1}
          </span>
          <div>
            <span className="text-xs font-semibold text-(--ln-fg-primary)">
              {meta.label}
            </span>
            <p className="text-[11px] text-(--ln-fg-muted)">
              {meta.description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(index, "up")}
            aria-label={`Move question ${index + 1} up`}
            className="rounded-lg p-1.5 text-(--ln-fg-muted) hover:bg-(--ln-surface) hover:text-(--ln-fg-primary) disabled:opacity-30"
          >
            <ArrowUpIcon className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={index === totalCount - 1}
            onClick={() => onMove(index, "down")}
            aria-label={`Move question ${index + 1} down`}
            className="rounded-lg p-1.5 text-(--ln-fg-muted) hover:bg-(--ln-surface) hover:text-(--ln-fg-primary) disabled:opacity-30"
          >
            <ArrowDownIcon className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRemove(index)}
            aria-label={`Remove question ${index + 1}`}
            className="rounded-lg p-1.5 text-(--ln-fg-muted) hover:bg-red-500/10 hover:text-red-600"
          >
            <TrashBinIcon className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Main Field Settings */}
      <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-12">
        <div className="sm:col-span-6">
          <Field>
            <FieldLabel className="text-xs">
              Question Label <span className="text-brand-500">*</span>
            </FieldLabel>
            <Input
              type="text"
              value={field.label}
              onChange={(e) => onChange(index, { label: e.target.value })}
              placeholder="e.g. Full Name, Departure Date, Bus Stop..."
              className="h-9 text-xs"
            />
          </Field>
        </div>

        <div className="sm:col-span-4">
          <Field>
            <FieldLabel className="text-xs">Field Type</FieldLabel>
            <Select
              value={field.fieldType}
              onValueChange={(val) =>
                handleTypeChange((val as CustomFormFieldType) || "short_text")
              }
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Field Type" />
              </SelectTrigger>
              <SelectContent>
                {CUSTOM_FORM_FIELD_TYPES.map((opt) => (
                  <SelectItem key={opt.type} value={opt.type}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="flex items-center gap-2 pt-2 sm:col-span-2 sm:pt-5">
          <Checkbox
            id={`required-${field.fieldKey}`}
            checked={field.isRequired}
            onCheckedChange={(checked) =>
              onChange(index, { isRequired: Boolean(checked) })
            }
          />
          <label
            htmlFor={`required-${field.fieldKey}`}
            className="cursor-pointer text-xs font-medium text-(--ln-fg-primary)"
          >
            Required
          </label>
        </div>

        <div className="sm:col-span-6">
          <Field>
            <FieldLabel className="text-xs">Placeholder (Optional)</FieldLabel>
            <Input
              type="text"
              value={field.placeholder}
              onChange={(e) => onChange(index, { placeholder: e.target.value })}
              placeholder="e.g. Enter your answer..."
              className="h-9 text-xs"
            />
          </Field>
        </div>

        <div className="sm:col-span-6">
          <Field>
            <FieldLabel className="text-xs">
              Description / Help Text (Optional)
            </FieldLabel>
            <Input
              type="text"
              value={field.description}
              onChange={(e) => onChange(index, { description: e.target.value })}
              placeholder="Helpful guidance shown under the question"
              className="h-9 text-xs"
            />
          </Field>
        </div>
      </div>

      {/* Choice Options Editor */}
      {meta.hasOptions && (
        <div className="mt-3.5 rounded-xl border border-(--ln-border) bg-(--ln-surface) p-3.5">
          <span className="mb-2 block text-xs font-semibold text-(--ln-fg-primary)">
            Options ({field.options.length})
          </span>
          <div className="space-y-2">
            {field.options.map((opt, optIdx) => (
              <div key={optIdx} className="flex items-center gap-2">
                <span className="w-5 text-center text-[11px] font-semibold text-(--ln-fg-muted)">
                  {optIdx + 1}.
                </span>
                <Input
                  type="text"
                  value={opt}
                  onChange={(e) => handleEditOption(optIdx, e.target.value)}
                  className="h-8 flex-1 text-xs"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={field.options.length <= 1}
                  onClick={() => handleRemoveOption(optIdx)}
                  aria-label={`Remove option ${opt}`}
                  className="text-(--ln-fg-muted) hover:text-red-600"
                >
                  <TrashBinIcon className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex items-center gap-2">
            <Input
              type="text"
              value={newOptionText}
              onChange={(e) => setNewOptionText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddOption();
                }
              }}
              placeholder="Add another option..."
              className="h-8 flex-1 text-xs"
            />
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={handleAddOption}
            >
              Add Option
            </Button>
          </div>
        </div>
      )}

      {/* Numeric / Text / Date Validation Constraints */}
      {meta.supportsNumericRange && (
        <div className="mt-3.5 grid grid-cols-1 gap-3 rounded-xl border border-(--ln-border) bg-(--ln-surface) p-3 sm:grid-cols-2">
          <Field>
            <FieldLabel className="text-xs">Minimum Value</FieldLabel>
            <Input
              type="number"
              value={field.validationRules.min ?? ""}
              onChange={(e) =>
                updateValidation({
                  min: e.target.value === "" ? null : Number(e.target.value),
                })
              }
              placeholder="No minimum"
              className="h-8 text-xs"
            />
          </Field>
          <Field>
            <FieldLabel className="text-xs">Maximum Value</FieldLabel>
            <Input
              type="number"
              value={field.validationRules.max ?? ""}
              onChange={(e) =>
                updateValidation({
                  max: e.target.value === "" ? null : Number(e.target.value),
                })
              }
              placeholder="No maximum"
              className="h-8 text-xs"
            />
          </Field>
        </div>
      )}

      {meta.supportsTextLength && (
        <div className="mt-3.5 grid grid-cols-1 gap-3 rounded-xl border border-(--ln-border) bg-(--ln-surface) p-3 sm:grid-cols-2">
          <Field>
            <FieldLabel className="text-xs">Minimum Characters</FieldLabel>
            <Input
              type="number"
              min={0}
              value={field.validationRules.minLength ?? ""}
              onChange={(e) =>
                updateValidation({
                  minLength:
                    e.target.value === "" ? null : Number(e.target.value),
                })
              }
              placeholder="0"
              className="h-8 text-xs"
            />
          </Field>
          <Field>
            <FieldLabel className="text-xs">Maximum Characters</FieldLabel>
            <Input
              type="number"
              min={1}
              value={field.validationRules.maxLength ?? ""}
              onChange={(e) =>
                updateValidation({
                  maxLength:
                    e.target.value === "" ? null : Number(e.target.value),
                })
              }
              placeholder={
                field.fieldType === "long_text" ? "5000" : "500"
              }
              className="h-8 text-xs"
            />
          </Field>
        </div>
      )}

      {meta.supportsDateRange && (
        <div className="mt-3.5 grid grid-cols-1 gap-3 rounded-xl border border-(--ln-border) bg-(--ln-surface) p-3 sm:grid-cols-2">
          <Field>
            <FieldLabel className="text-xs">Earliest Allowed Date</FieldLabel>
            <Input
              type="date"
              value={field.validationRules.minDate ?? ""}
              onChange={(e) =>
                updateValidation({
                  minDate: e.target.value || null,
                })
              }
              className="h-8 text-xs"
            />
          </Field>
          <Field>
            <FieldLabel className="text-xs">Latest Allowed Date</FieldLabel>
            <Input
              type="date"
              value={field.validationRules.maxDate ?? ""}
              onChange={(e) =>
                updateValidation({
                  maxDate: e.target.value || null,
                })
              }
              className="h-8 text-xs"
            />
          </Field>
        </div>
      )}
    </div>
  );
}
