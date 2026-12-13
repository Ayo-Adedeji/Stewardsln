"use client";

import CustomFormQrModal from "@/components/custom-forms/custom-form-qr-modal";
import {
  CustomFormStatusBadge,
  CustomFormVisibilityBadge,
} from "@/components/custom-forms/custom-form-status-badge";
import DepartmentAccessModal from "@/components/custom-forms/department-access-modal";
import EmptyState from "@/components/shared/empty-state";
import { FadeIn } from "@/components/shared/motion";
import PageHeader from "@/components/shared/page-header";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  BuildingIcon,
  CalendarIcon,
  CheckCircleIcon,
  CheckIcon,
  ClipboardListIcon,
  CopyIcon,
  EyeIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  QrCodeIcon,
  SearchIcon,
  TrashBinIcon,
  UsersIcon,
  VerticalDotsIcon,
} from "@/icons";
import {
  deleteCustomForm,
  fetchAdminDepartmentAssignments,
  fetchCustomForms,
  updateCustomFormStatus,
} from "@/lib/custom-forms/client";
import { createClient } from "@/lib/supabase/client";
import type {
  AdminDepartmentAssignment,
  CustomForm,
  CustomFormStatus,
} from "@/types/custom-forms";
import {
  formatDisplayDate,
  resolveCustomFormPublicUrl,
} from "@/utils";
import { useCallback, useEffect, useMemo, useState } from "react";

type StatusFilter = "all" | CustomFormStatus;

export default function CustomFormsDashboard() {
  const { adminProfile, departments, settings } = useAttendance();
  const supabase = useMemo(() => createClient(), []);

  const [forms, setForms] = useState<CustomForm[]>([]);
  const [assignments, setAssignments] = useState<AdminDepartmentAssignment[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");

  const [qrForm, setQrForm] = useState<CustomForm | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [formToDelete, setFormToDelete] = useState<CustomForm | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeptModalOpen, setIsDeptModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!adminProfile) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const [loadedForms, loadedAssignments] = await Promise.all([
        fetchCustomForms(supabase, departments),
        fetchAdminDepartmentAssignments(supabase, adminProfile.organizationId),
      ]);
      setForms(loadedForms);
      setAssignments(loadedAssignments);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load custom forms.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [adminProfile, departments, supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const counts = useMemo(
    () => ({
      all: forms.length,
      draft: forms.filter((f) => f.status === "draft").length,
      published: forms.filter((f) => f.status === "published").length,
      closed: forms.filter((f) => f.status === "closed").length,
      archived: forms.filter((f) => f.status === "archived").length,
      totalSubmissions: forms.reduce((sum, f) => sum + f.submissionCount, 0),
    }),
    [forms],
  );

  const filteredForms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return forms.filter((form) => {
      const matchesStatus =
        statusFilter === "all" || form.status === statusFilter;
      const matchesDepartment =
        departmentFilter === "all" ||
        form.owningDepartmentId === departmentFilter ||
        form.selectedDepartmentIds.includes(departmentFilter);
      const matchesSearch =
        !q ||
        form.title.toLowerCase().includes(q) ||
        form.slug.toLowerCase().includes(q) ||
        form.createdByName.toLowerCase().includes(q) ||
        (form.owningDepartmentName || "").toLowerCase().includes(q);
      return matchesStatus && matchesDepartment && matchesSearch;
    });
  }, [forms, statusFilter, departmentFilter, searchQuery]);

  const handleCopyPublicLink = async (form: CustomForm) => {
    const urlInfo = resolveCustomFormPublicUrl(
      form.slug,
      settings.publicBaseUrl,
    );
    const linkValue = urlInfo.publicUrl || urlInfo.relativePath;
    try {
      await navigator.clipboard.writeText(linkValue);
    } catch {}
    setCopiedId(form.id);
    if (!urlInfo.isConfigured) {
      setNotice(
        `Copied relative path (${urlInfo.relativePath}). Configure NEXT_PUBLIC_APP_URL or Public QR Base URL in Settings for a full production link.`,
      );
    }
    setTimeout(() => setCopiedId(null), 2200);
  };

  const handleStatusChange = async (
    form: CustomForm,
    nextStatus: CustomFormStatus,
  ) => {
    setError(null);
    setNotice(null);
    try {
      await updateCustomFormStatus(supabase, form.id, nextStatus);
      setForms((prev) =>
        prev.map((f) => (f.id === form.id ? { ...f, status: nextStatus } : f)),
      );
      setNotice(`"${form.title}" marked as ${nextStatus}.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update form status.",
      );
    }
  };

  const handleDeleteConfirm = async () => {
    if (!formToDelete || isDeleting) return;
    setIsDeleting(true);
    setError(null);
    try {
      await deleteCustomForm(supabase, formToDelete.id);
      setForms((prev) => prev.filter((f) => f.id !== formToDelete.id));
      setNotice(`"${formToDelete.title}" has been deleted.`);
      setFormToDelete(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete custom form.",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-8">
      <FadeIn>
        <PageHeader
          subtitle="Standalone Data Collection"
          title="Custom Forms"
          description="Create flexible registration, travel, retreat, volunteer, and general information forms with automatic public links and QR codes."
          actions={
            <>
              <Button
                variant="outline"
                onClick={() => setIsDeptModalOpen(true)}
              >
                <BuildingIcon className="size-4" />
                Department Access
              </Button>
              <Button
                nativeButton={false}
                render={<Link href="/admin/custom-forms/create" />}
              >
                <PlusIcon className="size-4" />
                Create New Form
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

      {notice && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <CheckCircleIcon className="mt-0.5 size-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Summary Strip */}
      <FadeIn delayMs={40}>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card className="flex flex-row items-center justify-between gap-3 p-4 sm:p-5">
            <div>
              <p className="text-xs font-medium text-(--ln-fg-muted)">
                Accessible Forms
              </p>
              <p className="tabular mt-1 text-2xl font-bold text-(--ln-fg-primary)">
                {counts.all}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-(--ln-surface-warm) text-brand-600 dark:text-brand-400">
              <ClipboardListIcon className="size-5" />
            </span>
          </Card>

          <Card className="flex flex-row items-center justify-between gap-3 p-4 sm:p-5">
            <div>
              <p className="text-xs font-medium text-(--ln-fg-muted)">
                Published &amp; Live
              </p>
              <p className="tabular mt-1 text-2xl font-bold text-(--ln-fg-primary)">
                {counts.published}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircleIcon className="size-5" />
            </span>
          </Card>

          <Card className="flex flex-row items-center justify-between gap-3 p-4 sm:p-5">
            <div>
              <p className="text-xs font-medium text-(--ln-fg-muted)">
                Drafts
              </p>
              <p className="tabular mt-1 text-2xl font-bold text-(--ln-fg-primary)">
                {counts.draft}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <PencilIcon className="size-5" />
            </span>
          </Card>

          <Card className="flex flex-row items-center justify-between gap-3 p-4 sm:p-5">
            <div>
              <p className="text-xs font-medium text-(--ln-fg-muted)">
                Total Submissions
              </p>
              <p className="tabular mt-1 text-2xl font-bold text-(--ln-fg-primary)">
                {counts.totalSubmissions.toLocaleString()}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-(--ln-surface-warm) text-brand-600 dark:text-brand-400">
              <UsersIcon className="size-5" />
            </span>
          </Card>
        </div>
      </FadeIn>

      {/* Main Forms Directory Card */}
      <FadeIn delayMs={80}>
        <Card className="p-4 sm:p-6">
          {/* Status Tabs, Department Filter & Search */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="ln-segmented overflow-x-auto">
                {(
                  [
                    { id: "all", label: "All", count: counts.all },
                    { id: "draft", label: "Draft", count: counts.draft },
                    {
                      id: "published",
                      label: "Published",
                      count: counts.published,
                    },
                    { id: "closed", label: "Closed", count: counts.closed },
                    {
                      id: "archived",
                      label: "Archived",
                      count: counts.archived,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`ln-segment-item shrink-0 px-2.5 py-1.25 ${
                      statusFilter === tab.id
                        ? "ln-segment-item-active"
                        : "ln-segment-item-inactive"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="tabular rounded-full border border-(--ln-border) bg-(--ln-bg-canvas) px-1.5 py-0.25 text-[10px] font-semibold text-(--ln-fg-secondary)">
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="w-full sm:w-48">
                  <Select
                    value={departmentFilter}
                    onValueChange={(val) => setDepartmentFilter(val ?? "all")}
                  >
                    <SelectTrigger size="sm">
                      <SelectValue placeholder="All Departments">
                        {(val) => {
                          if (!val || val === "all") return "All Departments";
                          const dept = departments.find((d) => d.id === val);
                          return dept ? dept.name : "All Departments";
                        }}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Departments</SelectItem>
                      {departments.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="relative w-full sm:w-64">
                  <SearchIcon className="pointer-events-none absolute inset-s-3.5 top-1/2 size-4 -translate-y-1/2 text-(--ln-fg-muted)" />
                  <Input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search forms by title..."
                    className="h-9 ps-9.5 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Spinner className="size-7 text-brand-500" />
              <p className="mt-3 text-xs text-(--ln-fg-muted)">
                Loading custom forms...
              </p>
            </div>
          ) : filteredForms.length === 0 ? (
            <EmptyState
              icon={<ClipboardListIcon className="size-6" />}
              title={
                forms.length === 0
                  ? "No custom forms yet"
                  : "No matching custom forms"
              }
              description={
                forms.length === 0
                  ? "Create your first standalone form for retreats, travel info, department sign-ups, or volunteer registration."
                  : "Adjust your search query, status tab, or department filter."
              }
              action={
                forms.length === 0 ? (
                  <Button
                    size="sm"
                    nativeButton={false}
                    render={<Link href="/admin/custom-forms/create" />}
                  >
                    <PlusIcon className="size-4" />
                    Create New Form
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSearchQuery("");
                      setStatusFilter("all");
                      setDepartmentFilter("all");
                    }}
                  >
                    Reset Filters
                  </Button>
                )
              }
            />
          ) : (
            <>
              {/* Mobile / Tablet Responsive Cards */}
              <div className="space-y-3 lg:hidden">
                {filteredForms.map((form) => (
                  <div
                    key={form.id}
                    className="rounded-2xl border border-(--ln-border) bg-(--ln-surface-warm)/30 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/admin/custom-forms/${form.id}/edit`}
                          className="block truncate text-sm font-bold text-(--ln-fg-primary) hover:text-brand-600"
                        >
                          {form.title}
                        </Link>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-(--ln-fg-muted)">
                          /forms/{form.slug}
                        </p>
                      </div>
                      <CustomFormStatusBadge status={form.status} size="sm" />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-(--ln-fg-muted)">
                      <CustomFormVisibilityBadge
                        visibility={form.visibility}
                        owningDepartmentName={form.owningDepartmentName}
                        selectedCount={form.selectedDepartmentIds.length}
                      />
                      <span className="inline-flex items-center gap-1">
                        <CalendarIcon className="size-3.5" />
                        {formatDisplayDate(form.createdAt.slice(0, 10))}
                      </span>
                      <span className="tabular inline-flex items-center gap-1 font-semibold text-(--ln-fg-primary)">
                        <UsersIcon className="size-3.5 text-brand-500" />
                        {form.submissionCount} responses
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-(--ln-border) pt-3">
                      <Button
                        variant="outline"
                        size="xs"
                        nativeButton={false}
                        render={
                          <Link href={`/admin/custom-forms/${form.id}/edit`} />
                        }
                      >
                        <PencilIcon className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        nativeButton={false}
                        render={
                          <Link
                            href={`/admin/custom-forms/${form.id}/submissions`}
                          />
                        }
                      >
                        <UsersIcon className="size-3.5" />
                        Submissions ({form.submissionCount})
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => handleCopyPublicLink(form)}
                      >
                        {copiedId === form.id ? (
                          <CheckIcon className="size-3.5 text-emerald-600" />
                        ) : (
                          <CopyIcon className="size-3.5" />
                        )}
                        {copiedId === form.id ? "Copied" : "Copy Link"}
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => setQrForm(form)}
                      >
                        <QrCodeIcon className="size-3.5" />
                        QR
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto lg:block">
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-(--ln-border)">
                      <TableCell isHeader className="table-header-cell ps-0">
                        Form Title
                      </TableCell>
                      <TableCell isHeader className="table-header-cell">
                        Department &amp; Access
                      </TableCell>
                      <TableCell isHeader className="table-header-cell">
                        Submissions
                      </TableCell>
                      <TableCell isHeader className="table-header-cell">
                        Created
                      </TableCell>
                      <TableCell isHeader className="table-header-cell">
                        Status
                      </TableCell>
                      <TableCell
                        isHeader
                        className="table-header-cell pe-0 text-end"
                      >
                        Actions
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-(--ln-border)/70">
                    {filteredForms.map((form) => (
                      <TableRow
                        key={form.id}
                        className="transition-colors hover:bg-(--ln-surface-warm)/40"
                      >
                        <TableCell className="table-body-cell ps-0">
                          <Link
                            href={`/admin/custom-forms/${form.id}/edit`}
                            className="font-semibold text-(--ln-fg-primary) hover:text-brand-600 dark:hover:text-brand-400"
                          >
                            {form.title}
                          </Link>
                          <p className="mt-0.5 font-mono text-[11px] text-(--ln-fg-muted)">
                            /forms/{form.slug}
                          </p>
                        </TableCell>

                        <TableCell className="table-body-cell">
                          <div className="flex flex-col gap-1">
                            <CustomFormVisibilityBadge
                              visibility={form.visibility}
                              owningDepartmentName={form.owningDepartmentName}
                              selectedCount={form.selectedDepartmentIds.length}
                            />
                            {form.createdByName && (
                              <span className="text-[11px] text-(--ln-fg-muted)">
                                By {form.createdByName}
                              </span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="table-body-cell">
                          <Link
                            href={`/admin/custom-forms/${form.id}/submissions`}
                            className="tabular inline-flex items-center gap-1.5 font-semibold text-(--ln-fg-primary) hover:text-brand-600"
                          >
                            <UsersIcon className="size-3.5 text-brand-500" />
                            {form.submissionCount.toLocaleString()}
                          </Link>
                        </TableCell>

                        <TableCell className="table-body-cell whitespace-nowrap text-xs text-(--ln-fg-muted)">
                          {formatDisplayDate(form.createdAt.slice(0, 10))}
                        </TableCell>

                        <TableCell className="table-body-cell">
                          <CustomFormStatusBadge
                            status={form.status}
                            size="sm"
                          />
                        </TableCell>

                        <TableCell className="table-body-cell pe-0 text-end">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="xs"
                              nativeButton={false}
                              render={
                                <Link
                                  href={`/admin/custom-forms/${form.id}/edit`}
                                />
                              }
                            >
                              <PencilIcon className="size-3.5" />
                              Edit
                            </Button>

                            <Button
                              variant="outline"
                              size="xs"
                              nativeButton={false}
                              render={
                                <Link
                                  href={`/admin/custom-forms/${form.id}/submissions`}
                                />
                              }
                            >
                              <UsersIcon className="size-3.5 text-brand-600 dark:text-brand-400" />
                              Submissions
                            </Button>

                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => setQrForm(form)}
                            >
                              <QrCodeIcon className="size-3.5 text-brand-600 dark:text-brand-400" />
                              QR
                            </Button>

                            <DropdownMenu>
                              <DropdownMenuTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    size="icon-xs"
                                    aria-label="Form actions"
                                  >
                                    <VerticalDotsIcon className="size-4" />
                                  </Button>
                                }
                              />
                              <DropdownMenuContent
                                align="end"
                                className="w-52 p-1.5"
                              >
                                <DropdownMenuItem
                                  onClick={() => handleCopyPublicLink(form)}
                                >
                                  <CopyIcon className="size-4" />
                                  <span>
                                    {copiedId === form.id
                                      ? "Link Copied!"
                                      : "Copy Public Link"}
                                  </span>
                                </DropdownMenuItem>

                                <DropdownMenuItem
                                  render={
                                    <Link
                                      href={`/forms/${form.slug}`}
                                      target="_blank"
                                    />
                                  }
                                >
                                  <EyeIcon className="size-4" />
                                  <span>Open Public Form</span>
                                </DropdownMenuItem>

                                <DropdownMenuSeparator />

                                {form.status !== "published" && (
                                  <DropdownMenuItem
                                    onClick={() =>
                                      void handleStatusChange(form, "published")
                                    }
                                  >
                                    <CheckCircleIcon className="size-4 text-emerald-600" />
                                    <span>
                                      {form.status === "closed"
                                        ? "Reopen Form"
                                        : "Publish Form"}
                                    </span>
                                  </DropdownMenuItem>
                                )}

                                {form.status === "published" && (
                                  <DropdownMenuItem
                                    onClick={() =>
                                      void handleStatusChange(form, "closed")
                                    }
                                  >
                                    <LockIcon className="size-4 text-amber-600" />
                                    <span>Close Form</span>
                                  </DropdownMenuItem>
                                )}

                                {form.status !== "archived" && (
                                  <DropdownMenuItem
                                    onClick={() =>
                                      void handleStatusChange(form, "archived")
                                    }
                                  >
                                    <ClipboardListIcon className="size-4 text-(--ln-fg-muted)" />
                                    <span>Archive Form</span>
                                  </DropdownMenuItem>
                                )}

                                <DropdownMenuSeparator />

                                <DropdownMenuItem
                                  variant="destructive"
                                  onClick={() => setFormToDelete(form)}
                                >
                                  <TrashBinIcon className="size-4" />
                                  <span>Delete Form</span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </Card>
      </FadeIn>

      {/* QR Code & Public Link Modal */}
      <CustomFormQrModal
        form={qrForm}
        open={Boolean(qrForm)}
        onOpenChange={(open) => {
          if (!open) setQrForm(null);
        }}
      />

      {/* Multi-Department Access Modal */}
      <DepartmentAccessModal
        open={isDeptModalOpen}
        onOpenChange={setIsDeptModalOpen}
        assignments={assignments}
        onUpdated={loadData}
      />

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(formToDelete)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setFormToDelete(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Custom Form</DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently delete{" "}
              <strong className="text-(--ln-fg-primary)">
                {formToDelete?.title}
              </strong>
              ? This will permanently delete the form, all questions, and{" "}
              <strong className="text-(--ln-fg-primary)">
                {formToDelete?.submissionCount ?? 0}
              </strong>{" "}
              collected submissions. Consider archiving the form instead if you
              want to keep historical records.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4 gap-2">
            <Button
              variant="outline"
              disabled={isDeleting}
              onClick={() => setFormToDelete(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={isDeleting}
              loadingText="Deleting..."
              onClick={handleDeleteConfirm}
            >
              Delete Permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
