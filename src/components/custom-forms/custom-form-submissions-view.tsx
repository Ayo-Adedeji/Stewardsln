"use client";

import CustomFormQrModal from "@/components/custom-forms/custom-form-qr-modal";
import {
  CustomFormStatusBadge,
  CustomFormVisibilityBadge,
} from "@/components/custom-forms/custom-form-status-badge";
import EmptyState from "@/components/shared/empty-state";
import { FadeIn } from "@/components/shared/motion";
import PageHeader from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAttendance } from "@/context/attendance-context";
import { Link } from "@/i18n/navigation";
import {
  AlertIcon,
  CalendarIcon,
  ClockIcon,
  DownloadIcon,
  EyeIcon,
  LockIcon,
  PencilIcon,
  QrCodeIcon,
  SearchIcon,
  TrashBinIcon,
  UsersIcon,
  XIcon,
} from "@/icons";
import {
  deleteFormSubmission,
  fetchCustomFormById,
  fetchFormSubmissions,
} from "@/lib/custom-forms/client";
import { createClient } from "@/lib/supabase/client";
import type { CustomForm, CustomFormSubmission } from "@/types/custom-forms";
import {
  exportToCsv,
  exportToExcelSpreadsheet,
  formatCustomFormAnswerValue,
  formatDisplayDate,
  formatIsoToTime12h,
} from "@/utils";
import { useCallback, useEffect, useMemo, useState } from "react";

interface DynamicColumn {
  fieldKey: string;
  label: string;
  isArchived: boolean;
}

export default function CustomFormSubmissionsView({
  formId,
}: {
  formId: string;
}) {
  const { adminProfile, departments, settings } = useAttendance();
  const supabase = useMemo(() => createClient(), []);

  const [form, setForm] = useState<CustomForm | null>(null);
  const [submissions, setSubmissions] = useState<CustomFormSubmission[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [selectedSubmission, setSelectedSubmission] =
    useState<CustomFormSubmission | null>(null);
  const [submissionToDelete, setSubmissionToDelete] =
    useState<CustomFormSubmission | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!adminProfile) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const loadedForm = await fetchCustomFormById(
        supabase,
        formId,
        departments,
        true, // include archived fields so historical columns remain readable
      );
      if (!loadedForm) {
        setError(
          "This custom form was not found or you do not have permission to view its submissions.",
        );
        setForm(null);
        return;
      }
      setForm(loadedForm);

      const loadedSubmissions = await fetchFormSubmissions(supabase, formId);
      setSubmissions(loadedSubmissions);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load submissions.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [adminProfile, departments, formId, supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Build dynamic columns from current fields + any historical fields present in submissions
  const dynamicColumns: DynamicColumn[] = useMemo(() => {
    const colMap = new Map<string, DynamicColumn>();

    // First, active fields in display order
    for (const f of form?.fields || []) {
      if (!f.isArchived) {
        colMap.set(f.fieldKey, {
          fieldKey: f.fieldKey,
          label: f.label,
          isArchived: false,
        });
      }
    }

    // Next, archived fields from form definition
    for (const f of form?.fields || []) {
      if (f.isArchived && !colMap.has(f.fieldKey)) {
        colMap.set(f.fieldKey, {
          fieldKey: f.fieldKey,
          label: f.label,
          isArchived: true,
        });
      }
    }

    // Finally, any keys from submission snapshots that aren't in form_fields
    for (const sub of submissions) {
      for (const snap of sub.fieldSnapshot || []) {
        if (!colMap.has(snap.fieldKey)) {
          colMap.set(snap.fieldKey, {
            fieldKey: snap.fieldKey,
            label: snap.label,
            isArchived: true,
          });
        }
      }
      for (const [key, item] of Object.entries(sub.responses || {})) {
        if (!colMap.has(key)) {
          colMap.set(key, {
            fieldKey: key,
            label: item?.label || key,
            isArchived: true,
          });
        }
      }
    }

    return Array.from(colMap.values());
  }, [form, submissions]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return submissions.filter((sub) => {
      const subDate = sub.submittedAt.slice(0, 10);
      if (fromDate && subDate < fromDate) return false;
      if (toDate && subDate > toDate) return false;
      if (!q) return true;

      const allValuesText = Object.values(sub.responses || {})
        .map((r) => formatCustomFormAnswerValue(r?.value))
        .join(" ")
        .toLowerCase();

      return (
        allValuesText.includes(q) ||
        subDate.includes(q) ||
        sub.id.toLowerCase().includes(q)
      );
    });
  }, [submissions, searchQuery, fromDate, toDate]);

  const hasFilters = Boolean(searchQuery.trim() || fromDate || toDate);

  const resetFilters = () => {
    setSearchQuery("");
    setFromDate("");
    setToDate("");
  };

  const getExportData = () => {
    const headers = [
      "Submitted Date",
      "Submitted Time",
      ...dynamicColumns.map((c) =>
        c.isArchived ? `${c.label} (Archived)` : c.label,
      ),
    ];

    const rows = filteredSubmissions.map((sub) => [
      sub.submittedAt.slice(0, 10),
      formatIsoToTime12h(sub.submittedAt, settings.timezone),
      ...dynamicColumns.map((col) =>
        formatCustomFormAnswerValue(sub.responses?.[col.fieldKey]?.value),
      ),
    ]);

    return { headers, rows };
  };

  const handleExportCsv = () => {
    if (!form) return;
    const { headers, rows } = getExportData();
    exportToCsv(`${form.slug}-submissions.csv`, headers, rows);
  };

  const handleExportExcel = () => {
    if (!form) return;
    const { headers, rows } = getExportData();
    exportToExcelSpreadsheet(
      `${form.slug}-submissions.xls`,
      form.title,
      headers,
      rows,
    );
  };

  const handleDeleteSubmission = async () => {
    if (!submissionToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteFormSubmission(supabase, submissionToDelete.id);
      setSubmissions((prev) =>
        prev.filter((s) => s.id !== submissionToDelete.id),
      );
      if (selectedSubmission?.id === submissionToDelete.id) {
        setSelectedSubmission(null);
      }
      setSubmissionToDelete(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete submission.",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const detailEntries = useMemo(() => {
    if (!selectedSubmission) return [];
    const seen = new Set<string>();
    const items: { key: string; label: string; value: string; archived: boolean }[] = [];

    for (const col of dynamicColumns) {
      const resp = selectedSubmission.responses?.[col.fieldKey];
      if (resp !== undefined || !col.isArchived) {
        seen.add(col.fieldKey);
        items.push({
          key: col.fieldKey,
          label: resp?.label || col.label,
          value: formatCustomFormAnswerValue(resp?.value),
          archived: col.isArchived,
        });
      }
    }

    for (const [key, resp] of Object.entries(
      selectedSubmission.responses || {},
    )) {
      if (!seen.has(key)) {
        items.push({
          key,
          label: resp?.label || key,
          value: formatCustomFormAnswerValue(resp?.value),
          archived: true,
        });
      }
    }

    return items;
  }, [selectedSubmission, dynamicColumns]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <Spinner className="size-8 text-brand-500" />
        <p className="mt-3 text-xs text-(--ln-fg-muted)">
          Loading submissions...
        </p>
      </div>
    );
  }

  if (error && !form) {
    return (
      <Card className="p-8 text-center">
        <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-red-500/12 text-red-600 dark:text-red-400">
          <LockIcon className="size-6" />
        </div>
        <h2 className="text-base font-bold text-(--ln-fg-primary)">
          Unable to View Submissions
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-(--ln-fg-muted)">
          {error}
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

  if (!form) return null;

  return (
    <div className="space-y-8">
      <FadeIn>
        <PageHeader
          subtitle="Form Submissions"
          title={form.title}
          badge={
            <div className="flex flex-wrap items-center gap-1.5">
              <CustomFormStatusBadge status={form.status} size="sm" />
              <CustomFormVisibilityBadge
                visibility={form.visibility}
                owningDepartmentName={form.owningDepartmentName}
                selectedCount={form.selectedDepartmentIds.length}
              />
            </div>
          }
          description={`Review, filter, and export all submitted responses for /forms/${form.slug}.`}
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
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`/admin/custom-forms/${form.id}/edit`} />}
              >
                <PencilIcon className="size-4" />
                Edit Form
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsQrModalOpen(true)}
              >
                <QrCodeIcon className="size-4" />
                QR &amp; Link
              </Button>
              <Button
                variant="outline"
                disabled={filteredSubmissions.length === 0}
                onClick={handleExportCsv}
              >
                <DownloadIcon className="size-4" />
                CSV
              </Button>
              <Button
                disabled={filteredSubmissions.length === 0}
                onClick={handleExportExcel}
              >
                <DownloadIcon className="size-4" />
                Export Excel
              </Button>
            </>
          }
        />
      </FadeIn>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
        >
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Strip */}
      <FadeIn delayMs={40}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="flex flex-row items-center justify-between gap-4 p-5">
            <div>
              <p className="text-xs font-medium text-(--ln-fg-muted)">
                Total Submissions
              </p>
              <p className="tabular mt-1 text-2xl font-bold text-(--ln-fg-primary)">
                {submissions.length.toLocaleString()}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-(--ln-surface-warm) text-brand-600 dark:text-brand-400">
              <UsersIcon className="size-5" />
            </span>
          </Card>

          <Card className="flex flex-row items-center justify-between gap-4 p-5">
            <div>
              <p className="text-xs font-medium text-(--ln-fg-muted)">
                Filtered Results
              </p>
              <p className="tabular mt-1 text-2xl font-bold text-(--ln-fg-primary)">
                {filteredSubmissions.length.toLocaleString()}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-(--ln-surface-warm) text-amber-600 dark:text-amber-400">
              <CalendarIcon className="size-5" />
            </span>
          </Card>

          <Card className="flex flex-row items-center justify-between gap-4 p-5">
            <div>
              <p className="text-xs font-medium text-(--ln-fg-muted)">
                Latest Submission
              </p>
              <p className="tabular mt-1 text-base font-bold text-(--ln-fg-primary)">
                {submissions[0]
                  ? `${formatDisplayDate(submissions[0].submittedAt.slice(0, 10))} · ${formatIsoToTime12h(submissions[0].submittedAt, settings.timezone)}`
                  : "—"}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-(--ln-surface-warm) text-emerald-600 dark:text-emerald-400">
              <ClockIcon className="size-5" />
            </span>
          </Card>
        </div>
      </FadeIn>

      {/* Filter & Submissions Container */}
      <FadeIn delayMs={80}>
        <Card className="p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="relative md:col-span-6">
              <SearchIcon className="pointer-events-none absolute inset-s-3.5 top-1/2 size-4 -translate-y-1/2 text-(--ln-fg-muted)" />
              <Input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search across all answers..."
                className="ps-10 text-xs"
              />
            </div>

            <div className="md:col-span-3">
              <Input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="text-xs"
              />
            </div>

            <div className="relative md:col-span-3">
              <Input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="pe-8 text-xs"
              />
              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  aria-label="Clear filters"
                  className="absolute inset-e-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-(--ln-fg-muted) hover:text-(--ln-fg-primary)"
                >
                  <XIcon className="size-3.5" />
                </button>
              )}
            </div>
          </div>

          {filteredSubmissions.length === 0 ? (
            <EmptyState
              icon={<UsersIcon className="size-6" />}
              title={
                submissions.length === 0
                  ? "No submissions received yet"
                  : "No submissions match your filters"
              }
              description={
                submissions.length === 0
                  ? "Share the public link or QR code to start collecting responses."
                  : "Try clearing your search query or adjusting the date range."
              }
              action={
                hasFilters ? (
                  <Button size="sm" variant="outline" onClick={resetFilters}>
                    Clear Filters
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => setIsQrModalOpen(true)}>
                    <QrCodeIcon className="size-4" />
                    Get Public Link &amp; QR
                  </Button>
                )
              }
            />
          ) : (
            <>
              {/* Mobile Responsive Card View */}
              <div className="space-y-3 lg:hidden">
                {filteredSubmissions.map((sub) => {
                  const previewCols = dynamicColumns.slice(0, 3);
                  return (
                    <div
                      key={sub.id}
                      className="rounded-2xl border border-(--ln-border) bg-(--ln-surface-warm)/30 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-(--ln-border)/70 pb-2">
                        <div className="flex items-center gap-2 text-xs text-(--ln-fg-muted)">
                          <ClockIcon className="size-3.5 text-brand-500" />
                          <span className="font-medium text-(--ln-fg-primary)">
                            {formatDisplayDate(sub.submittedAt.slice(0, 10))}
                          </span>
                          <span>
                            {formatIsoToTime12h(
                              sub.submittedAt,
                              settings.timezone,
                            )}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => setSelectedSubmission(sub)}
                          >
                            <EyeIcon className="size-3.5" />
                            Details
                          </Button>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            className="text-red-500 hover:bg-red-500/10"
                            onClick={() => setSubmissionToDelete(sub)}
                            aria-label="Delete submission"
                          >
                            <TrashBinIcon className="size-3.5" />
                          </Button>
                        </div>
                      </div>

                      <div className="space-y-1.5 text-xs">
                        {previewCols.map((col) => (
                          <div
                            key={col.fieldKey}
                            className="flex items-start justify-between gap-3"
                          >
                            <span className="shrink-0 text-(--ln-fg-muted)">
                              {col.label}:
                            </span>
                            <span className="truncate text-end font-medium text-(--ln-fg-primary)">
                              {formatCustomFormAnswerValue(
                                sub.responses?.[col.fieldKey]?.value,
                              )}
                            </span>
                          </div>
                        ))}
                        {dynamicColumns.length > 3 && (
                          <p className="text-[11px] text-(--ln-fg-muted)">
                            + {dynamicColumns.length - 3} more{" "}
                            {dynamicColumns.length - 3 === 1 ? "field" : "fields"}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Dynamic Table */}
              <div className="hidden overflow-x-auto lg:block">
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-(--ln-border)">
                      <TableCell isHeader className="table-header-cell ps-0">
                        Submitted At
                      </TableCell>
                      {dynamicColumns.slice(0, 6).map((col) => (
                        <TableCell
                          key={col.fieldKey}
                          isHeader
                          className="table-header-cell"
                        >
                          <span className="inline-flex items-center gap-1">
                            {col.label}
                            {col.isArchived && (
                              <Badge variant="light" color="gray" size="sm">
                                Archived
                              </Badge>
                            )}
                          </span>
                        </TableCell>
                      ))}
                      <TableCell
                        isHeader
                        className="table-header-cell pe-0 text-end"
                      >
                        Actions
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-(--ln-border)/70">
                    {filteredSubmissions.map((sub) => (
                      <TableRow
                        key={sub.id}
                        className="transition-colors hover:bg-(--ln-surface-warm)/40"
                      >
                        <TableCell className="table-body-cell ps-0 whitespace-nowrap">
                          <div className="text-xs font-medium text-(--ln-fg-primary)">
                            {formatDisplayDate(sub.submittedAt.slice(0, 10))}
                          </div>
                          <div className="tabular text-[11px] text-(--ln-fg-muted)">
                            {formatIsoToTime12h(
                              sub.submittedAt,
                              settings.timezone,
                            )}
                          </div>
                        </TableCell>

                        {dynamicColumns.slice(0, 6).map((col) => (
                          <TableCell
                            key={col.fieldKey}
                            className="table-body-cell max-w-52 truncate text-xs text-(--ln-fg-primary)"
                          >
                            {formatCustomFormAnswerValue(
                              sub.responses?.[col.fieldKey]?.value,
                            )}
                          </TableCell>
                        ))}

                        <TableCell className="table-body-cell pe-0 text-end whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => setSelectedSubmission(sub)}
                            >
                              <EyeIcon className="size-3.5" />
                              View
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              className="text-red-500 hover:bg-red-500/10 hover:text-red-600"
                              onClick={() => setSubmissionToDelete(sub)}
                              aria-label="Delete submission"
                            >
                              <TrashBinIcon className="size-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {dynamicColumns.length > 6 && (
                  <p className="mt-3 text-xs text-(--ln-fg-muted)">
                    Showing first 6 columns in table preview. Click{" "}
                    <strong>View</strong> on any row to inspect all{" "}
                    {dynamicColumns.length} fields, or export to CSV/Excel for
                    the complete dataset.
                  </p>
                )}
              </div>
            </>
          )}
        </Card>
      </FadeIn>

      {/* Individual Submission Detail Modal */}
      <Dialog
        open={Boolean(selectedSubmission)}
        onOpenChange={(open) => {
          if (!open) setSelectedSubmission(null);
        }}
      >
        <DialogContent className="w-[calc(100%-1.5rem)] max-h-[90dvh] overflow-x-hidden overflow-y-auto p-4 sm:max-w-xl sm:p-6 custom-scrollbar">
          <DialogHeader>
            <DialogTitle>Submission Details</DialogTitle>
            <DialogDescription>
              {selectedSubmission && (
                <>
                  Submitted on{" "}
                  {formatDisplayDate(
                    selectedSubmission.submittedAt.slice(0, 10),
                  )}{" "}
                  at{" "}
                  {formatIsoToTime12h(
                    selectedSubmission.submittedAt,
                    settings.timezone,
                  )}
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {detailEntries.map((item) => (
              <div
                key={item.key}
                className="rounded-xl border border-(--ln-border) bg-(--ln-surface-warm)/30 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-(--ln-fg-muted)">
                    {item.label}
                  </span>
                  {item.archived && (
                    <Badge variant="light" color="gray" size="sm">
                      Historical Field
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-sm font-semibold whitespace-pre-wrap text-(--ln-fg-primary)">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          <DialogFooter className="mt-2 gap-2">
            {selectedSubmission && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setSubmissionToDelete(selectedSubmission)}
              >
                <TrashBinIcon className="size-3.5" />
                Delete Submission
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => setSelectedSubmission(null)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Submission Confirmation Dialog */}
      <Dialog
        open={Boolean(submissionToDelete)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setSubmissionToDelete(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Submission</DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently delete this response submitted
              on{" "}
              <strong className="text-(--ln-fg-primary)">
                {submissionToDelete
                  ? formatDisplayDate(
                      submissionToDelete.submittedAt.slice(0, 10),
                    )
                  : ""}
              </strong>
              ? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4 gap-2">
            <Button
              variant="outline"
              disabled={isDeleting}
              onClick={() => setSubmissionToDelete(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={isDeleting}
              loadingText="Deleting..."
              onClick={handleDeleteSubmission}
            >
              Delete Submission
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CustomFormQrModal
        form={form}
        open={isQrModalOpen}
        onOpenChange={setIsQrModalOpen}
      />
    </div>
  );
}
