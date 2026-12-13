"use client";

import CustomFormQrModal from "@/components/custom-forms/custom-form-qr-modal";
import CustomFormRenderer from "@/components/custom-forms/custom-form-renderer";
import { CustomFormStatusBadge } from "@/components/custom-forms/custom-form-status-badge";
import CustomFormFieldEditor from "@/components/custom-forms/custom-form-field-editor";
import { FadeIn } from "@/components/shared/motion";
import PageHeader from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAttendance } from "@/context/attendance-context";
import { Link, useRouter } from "@/i18n/navigation";
import {
  AlertIcon,
  CheckCircleIcon,
  CheckIcon,
  CopyIcon,
  EyeIcon,
  FloppyDiscIcon,
  LinkIcon,
  LockIcon,
  PlusIcon,
  QrCodeIcon,
  UsersIcon,
} from "@/icons";
import {
  fetchAdminDepartmentAssignments,
  fetchCustomFormById,
  saveCustomFormWithFields,
} from "@/lib/custom-forms/client";
import { createClient } from "@/lib/supabase/client";
import type {
  CustomForm,
  CustomFormField,
  CustomFormFieldType,
  CustomFormSettings,
  CustomFormStatus,
  CustomFormVisibility,
} from "@/types/custom-forms";
import {
  CUSTOM_FORM_FIELD_TYPES,
  createFieldKey,
  fieldTypeRequiresOptions,
  resolveCustomFormPublicUrl,
  slugifyCustomFormTitle,
  validateAllCustomFormResponses,
} from "@/utils/custom-forms";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

interface CustomFormBuilderProps {
  formId?: string;
}

function isoToLocalDatetimeInput(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return "";
  }
}

function localDatetimeInputToIso(val: string): string | null {
  if (!val.trim()) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export default function CustomFormBuilder({ formId }: CustomFormBuilderProps) {
  const isEditMode = Boolean(formId);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { adminProfile, departments, settings } = useAttendance();
  const supabase = useMemo(() => createClient(), []);

  const [isLoading, setIsLoading] = useState(isEditMode);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [loadedForm, setLoadedForm] = useState<CustomForm | null>(null);
  const [assignedDeptIds, setAssignedDeptIds] = useState<string[]>([]);

  // Form Metadata State
  const [title, setTitle] = useState("");
  const [introText, setIntroText] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [status, setStatus] = useState<CustomFormStatus>("draft");
  const [visibility, setVisibility] =
    useState<CustomFormVisibility>("all_admins");
  const [owningDepartmentId, setOwningDepartmentId] = useState<string>("");
  const [selectedDepartmentIds, setSelectedDepartmentIds] = useState<string[]>(
    [],
  );

  // Form Settings State
  const [formSettings, setFormSettings] = useState<CustomFormSettings>({
    allowMultipleSubmissions: true,
    opensAt: null,
    closesAt: null,
    confirmationMessage: "Thank you! Your response has been recorded.",
    isEnabled: true,
    allowResponseEditing: false,
  });

  // Questions State
  const [fields, setFields] = useState<CustomFormField[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Builder UI State
  const [activeTab, setActiveTab] = useState<"build" | "settings" | "preview">(
    "build",
  );
  const [previewViewport, setPreviewViewport] = useState<"mobile" | "desktop">(
    "mobile",
  );
  const [previewResponses, setPreviewResponses] = useState<
    Record<string, unknown>
  >({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>(
    {},
  );
  const [previewSubmitted, setPreviewSubmitted] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const isSuperAdmin = adminProfile?.role === "super_admin";

  const enabledDepartments = useMemo(
    () => departments.filter((d) => d.isEnabled),
    [departments],
  );

  const allowedOwningDepartments = useMemo(() => {
    if (isSuperAdmin) return enabledDepartments;
    return enabledDepartments.filter((d) => assignedDeptIds.includes(d.id));
  }, [isSuperAdmin, enabledDepartments, assignedDeptIds]);

  const loadFormAndPermissions = useCallback(async () => {
    if (!adminProfile) return;

    try {
      const assignments = await fetchAdminDepartmentAssignments(
        supabase,
        adminProfile.organizationId,
      );
      const myDepts = assignments
        .filter((a) => a.adminId === adminProfile.id)
        .map((a) => a.departmentId);
      setAssignedDeptIds(myDepts);

      if (!formId) {
        if (!isSuperAdmin && myDepts.length > 0 && !owningDepartmentId) {
          setOwningDepartmentId(myDepts[0]);
        }
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setNotFoundError(null);
      const existing = await fetchCustomFormById(
        supabase,
        formId,
        departments,
      );
      if (!existing) {
        setNotFoundError(
          "This custom form was not found or you do not have department permission to access it.",
        );
        return;
      }

      setLoadedForm(existing);
      setTitle(existing.title);
      setIntroText(existing.introText);
      setDescription(existing.description);
      setInstructions(existing.instructions);
      setSlug(existing.slug);
      setSlugManuallyEdited(true);
      setStatus(existing.status);
      setVisibility(existing.visibility);
      setOwningDepartmentId(existing.owningDepartmentId || "");
      setSelectedDepartmentIds(existing.selectedDepartmentIds);
      setFormSettings(existing.settings);
      setFields(existing.fields || []);

      if (searchParams.get("published") === "1") {
        setSaveNotice(
          "Form published! Your public link and QR code are ready below.",
        );
        setIsQrModalOpen(true);
      }
    } catch (err) {
      setNotFoundError(
        err instanceof Error ? err.message : "Failed to load form.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [
    adminProfile,
    departments,
    formId,
    isSuperAdmin,
    owningDepartmentId,
    searchParams,
    supabase,
  ]);

  useEffect(() => {
    void loadFormAndPermissions();
  }, [loadFormAndPermissions]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!isEditMode && !slugManuallyEdited) {
      setSlug(slugifyCustomFormTitle(val));
    }
  };

  const handleAddField = (type: CustomFormFieldType) => {
    const existingKeys = fields.map((f) => f.fieldKey);
    const defaultLabelMap: Record<CustomFormFieldType, string> = {
      short_text: "Short Answer",
      long_text: "Additional Details",
      email: "Email Address",
      phone: "Phone Number",
      number: "Quantity / Number",
      dropdown: "Select an Option",
      radio: "Choose One Option",
      checkboxes: "Select All That Apply",
      date: "Select Date",
      time: "Select Time",
      datetime: "Select Date & Time",
      yes_no: "Yes or No",
      single_choice: "Single Choice",
    };
    const defaultLabel = defaultLabelMap[type];
    const key = createFieldKey(defaultLabel, existingKeys);
    const newField: CustomFormField = {
      id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fieldKey: key,
      label: defaultLabel,
      fieldType: type,
      description: "",
      placeholder: "",
      isRequired: false,
      options: fieldTypeRequiresOptions(type) ? ["Option 1", "Option 2"] : [],
      validationRules: {},
      displayOrder: fields.length,
    };
    setFields((prev) => [...prev, newField]);
  };

  const handleUpdateField = (
    index: number,
    partial: Partial<CustomFormField>,
  ) => {
    setFields((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...partial };
      return next;
    });
  };

  const handleMoveField = (index: number, direction: "up" | "down") => {
    setFields((prev) => {
      const target = direction === "up" ? index - 1 : index + 1;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.map((f, i) => ({ ...f, displayOrder: i }));
    });
  };

  const handleRemoveField = (index: number) => {
    setFields((prev) =>
      prev
        .filter((_, i) => i !== index)
        .map((f, i) => ({ ...f, displayOrder: i })),
    );
  };

  const handleDropField = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    setFields((prev) => {
      const next = [...prev];
      const [dragged] = next.splice(dragIndex, 1);
      next.splice(targetIndex, 0, dragged);
      return next.map((f, i) => ({ ...f, displayOrder: i }));
    });
    setDragIndex(null);
  };

  const validateBuilder = (targetStatus: CustomFormStatus): string | null => {
    if (!title.trim()) {
      return "Please enter a form title.";
    }
    if (targetStatus === "published" && fields.length === 0) {
      return "Please add at least one question before publishing this form.";
    }
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!f.label.trim()) {
        return `Question #${i + 1} is missing a label.`;
      }
      if (fieldTypeRequiresOptions(f.fieldType)) {
        const cleanOpts = f.options.map((o) => o.trim()).filter(Boolean);
        if (cleanOpts.length === 0) {
          return `Question "${f.label}" requires at least one option.`;
        }
      }
    }
    if (
      visibility === "owning_department" &&
      !owningDepartmentId
    ) {
      return "Please select an owning department (or switch visibility to All Administrators).";
    }
    if (
      visibility === "selected_departments" &&
      selectedDepartmentIds.length === 0 &&
      !owningDepartmentId
    ) {
      return "Please select at least one department that can access this form.";
    }
    if (formSettings.opensAt && formSettings.closesAt) {
      if (
        new Date(formSettings.closesAt).getTime() <=
        new Date(formSettings.opensAt).getTime()
      ) {
        return "Closing date & time must be after opening date & time.";
      }
    }
    return null;
  };

  const handleSave = async (targetStatus: CustomFormStatus) => {
    if (isSaving) return;
    setSaveError(null);
    setSaveNotice(null);

    const validationMsg = validateBuilder(targetStatus);
    if (validationMsg) {
      setSaveError(validationMsg);
      return;
    }

    setIsSaving(true);
    try {
      const sanitizedFields = fields.map((f, idx) => ({
        ...f,
        label: f.label.trim(),
        options: fieldTypeRequiresOptions(f.fieldType)
          ? Array.from(
              new Set(f.options.map((o) => o.trim()).filter(Boolean)),
            )
          : [],
        displayOrder: idx,
      }));

      const saved = await saveCustomFormWithFields(supabase, {
        formId: formId || null,
        title: title.trim(),
        description,
        instructions,
        introText,
        slug: slug.trim() || null,
        status: targetStatus,
        visibility,
        owningDepartmentId: owningDepartmentId || null,
        selectedDepartmentIds,
        settings: formSettings,
        fields: sanitizedFields,
      });

      setStatus(saved.status);
      setSlug(saved.slug);

      if (!isEditMode) {
        router.replace(
          `/admin/custom-forms/${saved.id}/edit${
            targetStatus === "published" ? "?published=1" : ""
          }`,
        );
        return;
      }

      const refreshed = await fetchCustomFormById(
        supabase,
        saved.id,
        departments,
      );
      if (refreshed) {
        setLoadedForm(refreshed);
        setFields(refreshed.fields || []);
      }

      if (targetStatus === "published") {
        setSaveNotice(
          "Form published and live! Public link and QR code are ready.",
        );
        setIsQrModalOpen(true);
      } else {
        setSaveNotice(`Form saved as ${targetStatus}.`);
      }
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Failed to save custom form.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handlePreviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPreviewSubmitted(false);
    const errs = validateAllCustomFormResponses(fields, previewResponses);
    setPreviewErrors(errs);
    if (Object.keys(errs).length === 0) {
      setPreviewSubmitted(true);
    }
  };

  const previewFormModel: CustomForm | null = useMemo(() => {
    if (!loadedForm && !slug) return null;
    const dept = departments.find((d) => d.id === owningDepartmentId);
    return (
      loadedForm ?? {
        id: formId || "preview",
        organizationId: adminProfile?.organizationId || "",
        title: title || "Custom Form",
        description,
        instructions,
        introText,
        slug,
        status,
        visibility,
        owningDepartmentId: owningDepartmentId || null,
        owningDepartmentName: dept?.name || null,
        selectedDepartmentIds,
        settings: formSettings,
        submissionCount: 0,
        createdBy: adminProfile?.id || null,
        createdByName: adminProfile?.fullName || "",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        publishedAt: null,
        closedAt: null,
        archivedAt: null,
      }
    );
  }, [
    loadedForm,
    slug,
    departments,
    owningDepartmentId,
    formId,
    adminProfile,
    title,
    description,
    instructions,
    introText,
    status,
    visibility,
    selectedDepartmentIds,
    formSettings,
  ]);

  const urlInfo = resolveCustomFormPublicUrl(
    slug || slugifyCustomFormTitle(title),
    settings.publicBaseUrl,
  );

  const handleCopyLink = async () => {
    const val = urlInfo.publicUrl || urlInfo.relativePath;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <Spinner className="size-8 text-brand-500" />
        <p className="mt-3 text-xs text-(--ln-fg-muted)">
          Loading form builder...
        </p>
      </div>
    );
  }

  if (notFoundError) {
    return (
      <Card className="p-8 text-center">
        <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-red-500/12 text-red-600 dark:text-red-400">
          <LockIcon className="size-6" />
        </div>
        <h2 className="text-base font-bold text-(--ln-fg-primary)">
          Unable to Open Form
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-(--ln-fg-muted)">
          {notFoundError}
        </p>
        <div className="mt-5">
          <Button
            variant="outline"
            backArrow
            nativeButton={false}
            render={<Link href="/admin/custom-forms" />}
          >
            Back to Custom Forms
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <FadeIn>
        <PageHeader
          subtitle={isEditMode ? "Edit Custom Form" : "New Custom Form"}
          title={title.trim() || "Create Custom Form"}
          badge={
            isEditMode ? (
              <CustomFormStatusBadge status={status} size="sm" />
            ) : undefined
          }
          description="Design questions, configure department permissions and scheduling, preview on mobile, and publish to generate a shareable link & QR code."
          actions={
            <>
              <Button
                variant="outline"
                backArrow
                nativeButton={false}
                render={<Link href="/admin/custom-forms" />}
              >
                All Forms
              </Button>
              {isEditMode && (
                <>
                  <Button
                    variant="outline"
                    nativeButton={false}
                    render={
                      <Link href={`/admin/custom-forms/${formId}/submissions`} />
                    }
                  >
                    <UsersIcon className="size-4" />
                    Submissions ({loadedForm?.submissionCount ?? 0})
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setIsQrModalOpen(true)}
                  >
                    <QrCodeIcon className="size-4 text-brand-600 dark:text-brand-400" />
                    QR &amp; Link
                  </Button>
                </>
              )}
              <Button
                variant="outline"
                loading={isSaving}
                onClick={() =>
                  handleSave(
                    isEditMode && status !== "draft" ? status : "draft",
                  )
                }
              >
                <FloppyDiscIcon className="size-4" />
                {isEditMode && status !== "draft"
                  ? "Save Changes"
                  : "Save Draft"}
              </Button>
              {status !== "published" && (
                <Button
                  loading={isSaving}
                  onClick={() => handleSave("published")}
                >
                  <CheckCircleIcon className="size-4" />
                  Publish Form
                </Button>
              )}
            </>
          }
        />
      </FadeIn>

      {/* Safe editing notice for published forms with existing responses */}
      {isEditMode && (loadedForm?.submissionCount ?? 0) > 0 && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            This form already has{" "}
            <strong>{loadedForm?.submissionCount}</strong> collected{" "}
            {loadedForm?.submissionCount === 1 ? "submission" : "submissions"}.
            Editing labels or removing questions will{" "}
            <strong>preserve all historical responses</strong> safely. The
            public URL slug stays locked so existing QR codes remain valid.
          </span>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
        >
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {saveNotice && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <CheckCircleIcon className="mt-0.5 size-4 shrink-0" />
          <span>{saveNotice}</span>
        </div>
      )}

      {/* Published Link Banner */}
      {isEditMode && status === "published" && (
        <Card className="border-brand-500/25 bg-(--ln-surface-warm)/40 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-brand-600 uppercase dark:text-brand-400">
                  Live Public Link
                </span>
                {!urlInfo.isConfigured && (
                  <Badge variant="light" color="warning" size="sm">
                    Production URL Needed for QR
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-2">
                <LinkIcon className="size-3.5 shrink-0 text-(--ln-fg-muted)" />
                <code className="truncate font-mono text-xs text-(--ln-fg-primary)">
                  {urlInfo.publicUrl || urlInfo.relativePath}
                </code>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button variant="outline" size="xs" onClick={handleCopyLink}>
                {copiedLink ? (
                  <>
                    <CheckIcon className="size-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <CopyIcon className="size-3.5" />
                    Copy Link
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                size="xs"
                onClick={() => setIsQrModalOpen(true)}
              >
                <QrCodeIcon className="size-3.5" />
                View QR Code
              </Button>
              <Button
                size="xs"
                nativeButton={false}
                render={<Link href={`/forms/${slug}`} target="_blank" />}
              >
                <EyeIcon className="size-3.5" />
                Open Form
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Workspace Tabs */}
      <div className="ln-segmented w-full sm:w-fit">
        {(
          [
            { id: "build", label: `1. Build Questions (${fields.length})` },
            { id: "settings", label: "2. Form Settings & Access" },
            { id: "preview", label: "3. Live Preview" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              setPreviewSubmitted(false);
            }}
            className={`ln-segment-item flex-1 px-3 py-1.5 sm:flex-initial ${
              activeTab === tab.id
                ? "ln-segment-item-active"
                : "ln-segment-item-inactive"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: BUILD FORM */}
      {activeTab === "build" && (
        <div className="grid grid-cols-12 gap-6">
          <div className="col-span-12 space-y-6 xl:col-span-8">
            {/* Form Details Card */}
            <Card className="p-5 sm:p-6">
              <div>
                <h2 className="section-heading">Form Header &amp; Details</h2>
                <p className="supporting-text">
                  Provide the title, introductory header, description, and
                  instructions shown to respondents.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field className="sm:col-span-2">
                  <FieldLabel>
                    Form Title <span className="text-brand-500">*</span>
                  </FieldLabel>
                  <Input
                    value={title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    placeholder="e.g. First CPR Travel Information, Annual Retreat Registration"
                  />
                </Field>

                <Field>
                  <FieldLabel>
                    Header / Introductory Text{" "}
                    <span className="font-normal text-(--ln-fg-muted)">
                      (Optional)
                    </span>
                  </FieldLabel>
                  <Input
                    value={introText}
                    onChange={(e) => setIntroText(e.target.value)}
                    placeholder="e.g. Light Nation Ibadan · Travel Logistics"
                  />
                </Field>

                <Field>
                  <FieldLabel>
                    Public URL Slug{" "}
                    <span className="font-normal text-(--ln-fg-muted)">
                      {isEditMode && status !== "draft"
                        ? "(Locked once published)"
                        : "(Auto-generated if blank)"}
                    </span>
                  </FieldLabel>
                  <Input
                    value={slug}
                    disabled={isEditMode && status !== "draft"}
                    onChange={(e) => {
                      setSlugManuallyEdited(true);
                      setSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9-]+/g, "-"),
                      );
                    }}
                    placeholder="first-cpr-travel-information"
                    className="font-mono text-xs"
                  />
                </Field>

                <Field className="sm:col-span-2">
                  <FieldLabel>
                    Form Description{" "}
                    <span className="font-normal text-(--ln-fg-muted)">
                      (Optional)
                    </span>
                  </FieldLabel>
                  <Textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Brief explanation of what this form collects and who should complete it..."
                  />
                </Field>

                <Field className="sm:col-span-2">
                  <FieldLabel>
                    Instructions for Respondents{" "}
                    <span className="font-normal text-(--ln-fg-muted)">
                      (Optional)
                    </span>
                  </FieldLabel>
                  <Textarea
                    rows={2}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="e.g. Please complete one form per traveler before Friday 6:00 PM..."
                  />
                </Field>
              </div>
            </Card>

            {/* Questions List Card */}
            <Card className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--ln-border) pb-3">
                <div>
                  <h2 className="section-heading">
                    Questions ({fields.length})
                  </h2>
                  <p className="supporting-text">
                    Drag cards or use the arrow buttons to reorder questions.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleAddField("short_text")}
                >
                  <PlusIcon className="size-3.5" />
                  Add Question
                </Button>
              </div>

              {fields.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-(--ln-border-strong) bg-(--ln-surface-warm)/25 p-8 text-center">
                  <p className="text-sm font-semibold text-(--ln-fg-primary)">
                    No questions added yet
                  </p>
                  <p className="mt-1 text-xs text-(--ln-fg-muted)">
                    Choose any field type from the palette below or on the right
                    to start building your form.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleAddField("short_text")}
                    >
                      <PlusIcon className="size-3.5" />
                      Add Short Text
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleAddField("phone")}
                    >
                      + Phone Number
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleAddField("dropdown")}
                    >
                      + Dropdown
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {fields.map((field, index) => (
                    <CustomFormFieldEditor
                      key={field.fieldKey}
                      field={field}
                      index={index}
                      totalCount={fields.length}
                      isDragging={dragIndex === index}
                      onDragStart={(idx) => setDragIndex(idx)}
                      onDragOver={(e, idx) => {
                        e.preventDefault();
                        if (dragIndex !== null && dragIndex !== idx) {
                          // allow drop
                        }
                      }}
                      onDrop={handleDropField}
                      onDragEnd={() => setDragIndex(null)}
                      onChange={handleUpdateField}
                      onMove={handleMoveField}
                      onRemove={handleRemoveField}
                    />
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Right Column: Field Type Palette */}
          <div className="col-span-12 xl:col-span-4">
            <Card className="sticky top-6 p-5">
              <div>
                <h3 className="text-sm font-semibold text-(--ln-fg-primary)">
                  Add Question Type
                </h3>
                <p className="mt-0.5 text-xs text-(--ln-fg-muted)">
                  Tap any field type to append it to your form.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1">
                {CUSTOM_FORM_FIELD_TYPES.map((ft) => (
                  <button
                    key={ft.type}
                    type="button"
                    onClick={() => handleAddField(ft.type)}
                    className="flex items-center justify-between gap-2 rounded-xl border border-(--ln-border) bg-(--ln-surface-warm)/25 px-3 py-2.5 text-start transition-colors hover:border-brand-500/50 hover:bg-(--ln-surface-warm)"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-(--ln-fg-primary)">
                        {ft.label}
                      </p>
                      <p className="truncate text-[11px] text-(--ln-fg-muted)">
                        {ft.description}
                      </p>
                    </div>
                    <PlusIcon className="size-4 shrink-0 text-brand-600 dark:text-brand-400" />
                  </button>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: FORM SETTINGS & MULTI-DEPARTMENT ACCESS */}
      {activeTab === "settings" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Submission & Schedule Settings */}
          <Card className="p-5 sm:p-6">
            <div>
              <h2 className="section-heading">
                Submission &amp; Schedule Rules
              </h2>
              <p className="supporting-text">
                Control availability windows, duplicate submissions, and
                confirmation feedback.
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4 rounded-xl border border-(--ln-border) bg-(--ln-surface-warm)/35 p-3.5">
                <div>
                  <p className="text-sm font-semibold text-(--ln-fg-primary)">
                    Enable Form Submissions
                  </p>
                  <p className="text-xs text-(--ln-fg-muted)">
                    Turn off to temporarily pause responses without archiving.
                  </p>
                </div>
                <Switch
                  checked={formSettings.isEnabled}
                  onCheckedChange={(checked) =>
                    setFormSettings((prev) => ({
                      ...prev,
                      isEnabled: checked,
                    }))
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-(--ln-border) bg-(--ln-surface-warm)/35 p-3.5">
                <div>
                  <p className="text-sm font-semibold text-(--ln-fg-primary)">
                    Allow Multiple Submissions
                  </p>
                  <p className="text-xs text-(--ln-fg-muted)">
                    When disabled, duplicate entries from the same respondent
                    (email/phone/device) are rejected.
                  </p>
                </div>
                <Switch
                  checked={formSettings.allowMultipleSubmissions}
                  onCheckedChange={(checked) =>
                    setFormSettings((prev) => ({
                      ...prev,
                      allowMultipleSubmissions: checked,
                    }))
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-(--ln-border) bg-(--ln-surface-warm)/35 p-3.5">
                <div>
                  <p className="text-sm font-semibold text-(--ln-fg-primary)">
                    Allow Response Editing After Submission
                  </p>
                  <p className="text-xs text-(--ln-fg-muted)">
                    Gives respondents a secure edit link immediately after
                    submitting while the form remains open.
                  </p>
                </div>
                <Switch
                  checked={formSettings.allowResponseEditing}
                  onCheckedChange={(checked) =>
                    setFormSettings((prev) => ({
                      ...prev,
                      allowResponseEditing: checked,
                    }))
                  }
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel className="text-xs">
                    Opening Date &amp; Time (Optional)
                  </FieldLabel>
                  <Input
                    type="datetime-local"
                    value={isoToLocalDatetimeInput(formSettings.opensAt)}
                    onChange={(e) =>
                      setFormSettings((prev) => ({
                        ...prev,
                        opensAt: localDatetimeInputToIso(e.target.value),
                      }))
                    }
                    className="text-xs"
                  />
                </Field>

                <Field>
                  <FieldLabel className="text-xs">
                    Closing Date &amp; Time (Optional)
                  </FieldLabel>
                  <Input
                    type="datetime-local"
                    value={isoToLocalDatetimeInput(formSettings.closesAt)}
                    onChange={(e) =>
                      setFormSettings((prev) => ({
                        ...prev,
                        closesAt: localDatetimeInputToIso(e.target.value),
                      }))
                    }
                    className="text-xs"
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel>Custom Confirmation Message</FieldLabel>
                <Textarea
                  rows={3}
                  value={formSettings.confirmationMessage}
                  onChange={(e) =>
                    setFormSettings((prev) => ({
                      ...prev,
                      confirmationMessage: e.target.value,
                    }))
                  }
                  placeholder="Thank you! Your response has been recorded."
                />
              </Field>

              {isEditMode && (
                <Field>
                  <FieldLabel>Lifecycle Status</FieldLabel>
                  <Select
                    value={status}
                    onValueChange={(val) =>
                      setStatus((val as CustomFormStatus) || "draft")
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">
                        Draft (Not publicly accessible)
                      </SelectItem>
                      <SelectItem value="published">
                        Published (Open via public link &amp; QR)
                      </SelectItem>
                      <SelectItem value="closed">
                        Closed (Rejects new submissions)
                      </SelectItem>
                      <SelectItem value="archived">
                        Archived (Historical reference only)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </div>
          </Card>

          {/* Department Ownership & Multi-Department Visibility */}
          <Card className="p-5 sm:p-6">
            <div>
              <h2 className="section-heading">
                Department Ownership &amp; Visibility
              </h2>
              <p className="supporting-text">
                Choose which Light Nation department owns this form and which
                administrators can view or manage it and its submissions.
              </p>
            </div>

            <div className="space-y-4">
              <Field>
                <FieldLabel>Owning Department</FieldLabel>
                <Select
                  value={owningDepartmentId || "__none__"}
                  onValueChange={(val) =>
                    setOwningDepartmentId(
                      !val || val === "__none__" ? "" : val,
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select owning department">
                      {(val) => {
                        if (!val || val === "__none__")
                          return "Organization-wide (No single department)";
                        const dept = enabledDepartments.find(
                          (d) => d.id === val,
                        );
                        return dept ? dept.name : "Select department";
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">
                      Organization-wide (No single department)
                    </SelectItem>
                    {allowedOwningDepartments.map((dept) => (
                      <SelectItem key={dept.id} value={dept.id}>
                        {dept.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!isSuperAdmin && allowedOwningDepartments.length === 0 && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                    You have not been assigned to a specific department yet. You
                    can create forms visible to All Administrators, or ask a
                    Super Admin to assign your department.
                  </p>
                )}
              </Field>

              <div className="space-y-2">
                <span className="block text-sm font-medium text-(--ln-fg-primary)">
                  Who Can View &amp; Manage This Form?
                </span>
                {(
                  [
                    {
                      id: "all_admins",
                      title: "All Administrators",
                      desc: "Every authorized Light Nation administrator across all departments can access this form and its submissions.",
                    },
                    {
                      id: "owning_department",
                      title: "Only Owning Department",
                      desc: "Restricted to Super Admins, you (the creator), and administrators assigned to the owning department.",
                    },
                    {
                      id: "selected_departments",
                      title: "Selected Departments",
                      desc: "Restricted to Super Admins, the owning department, and specific departments chosen below.",
                    },
                  ] as const
                ).map((opt) => {
                  const selected = visibility === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVisibility(opt.id)}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-start transition-colors ${
                        selected
                          ? "border-brand-500 bg-(--ln-surface-warm) ring-2 ring-brand-500/20"
                          : "border-(--ln-border) hover:bg-(--ln-surface-warm)/40"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${
                          selected
                            ? "border-brand-500 bg-brand-500 text-white"
                            : "border-(--ln-border-strong)"
                        }`}
                      >
                        {selected && <CheckIcon className="size-3" />}
                      </span>
                      <div>
                        <p className="text-xs font-semibold text-(--ln-fg-primary)">
                          {opt.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-(--ln-fg-muted)">
                          {opt.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {visibility === "selected_departments" && (
                <div className="space-y-2 rounded-xl border border-(--ln-border) bg-(--ln-surface-warm)/25 p-3.5">
                  <span className="block text-xs font-semibold text-(--ln-fg-primary)">
                    Select Allowed Departments ({selectedDepartmentIds.length})
                  </span>
                  <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 custom-scrollbar">
                    {enabledDepartments.map((dept) => {
                      const checked = selectedDepartmentIds.includes(dept.id);
                      return (
                        <label
                          key={dept.id}
                          className="flex cursor-pointer items-center gap-2 rounded-lg border border-(--ln-border) bg-(--ln-surface) px-3 py-2 text-xs font-medium text-(--ln-fg-primary)"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(c) =>
                              setSelectedDepartmentIds((prev) =>
                                c
                                  ? Array.from(new Set([...prev, dept.id]))
                                  : prev.filter((id) => id !== dept.id),
                              )
                            }
                          />
                          <span className="truncate">{dept.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: LIVE PREVIEW */}
      {activeTab === "preview" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--ln-border) bg-(--ln-surface) px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-(--ln-fg-primary)">
                Interactive Live Preview
              </p>
              <p className="text-[11px] text-(--ln-fg-muted)">
                Test field validation and mobile layout before publishing.
                Preview submissions are not saved.
              </p>
            </div>
            <div className="ln-segmented">
              <button
                type="button"
                onClick={() => setPreviewViewport("mobile")}
                className={`ln-segment-item px-3 py-1 ${
                  previewViewport === "mobile"
                    ? "ln-segment-item-active"
                    : "ln-segment-item-inactive"
                }`}
              >
                Mobile View
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport("desktop")}
                className={`ln-segment-item px-3 py-1 ${
                  previewViewport === "desktop"
                    ? "ln-segment-item-active"
                    : "ln-segment-item-inactive"
                }`}
              >
                Desktop View
              </button>
            </div>
          </div>

          {previewSubmitted && (
            <div className="mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-800 dark:text-emerald-300">
              <div className="flex items-center gap-2">
                <CheckCircleIcon className="size-4 shrink-0" />
                <span>
                  Preview validation passed! Confirmation shown to user:{" "}
                  <strong>&ldquo;{formSettings.confirmationMessage}&rdquo;</strong>
                </span>
              </div>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  setPreviewSubmitted(false);
                  setPreviewResponses({});
                }}
              >
                Reset
              </Button>
            </div>
          )}

          <div
            className={`mx-auto transition-all ${
              previewViewport === "mobile" ? "max-w-md" : "max-w-2xl"
            }`}
          >
            <CustomFormRenderer
              title={title}
              description={description}
              instructions={instructions}
              introText={introText}
              fields={fields}
              responses={previewResponses}
              onResponseChange={(key, val) => {
                setPreviewResponses((prev) => ({ ...prev, [key]: val }));
                setPreviewErrors((prev) => {
                  const next = { ...prev };
                  delete next[key];
                  return next;
                });
              }}
              validationErrors={previewErrors}
              onSubmit={handlePreviewSubmit}
              submitLabel="Test Submit (Preview)"
              isPreview
            />
          </div>
        </div>
      )}

      <CustomFormQrModal
        form={previewFormModel}
        open={isQrModalOpen}
        onOpenChange={setIsQrModalOpen}
      />
    </div>
  );
}
