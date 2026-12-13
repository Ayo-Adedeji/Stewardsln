"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAttendance } from "@/context/attendance-context";
import { AlertIcon, BuildingIcon, CheckCircleIcon, LockIcon } from "@/icons";
import { saveAdminDepartments } from "@/lib/custom-forms/client";
import { createClient } from "@/lib/supabase/client";
import type { AdminDepartmentAssignment } from "@/types/custom-forms";
import { useEffect, useMemo, useState } from "react";

interface DepartmentAccessModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assignments: AdminDepartmentAssignment[];
  onUpdated: () => Promise<void> | void;
}

export default function DepartmentAccessModal({
  open,
  onOpenChange,
  assignments,
  onUpdated,
}: DepartmentAccessModalProps) {
  const { adminProfile, teamMembers, departments } = useAttendance();
  const supabase = useMemo(() => createClient(), []);

  const isSuperAdmin = adminProfile?.role === "super_admin";
  const [selectedAdminId, setSelectedAdminId] = useState<string>("");
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const activeMembers = useMemo(
    () => teamMembers.filter((m) => m.isActive),
    [teamMembers],
  );

  const enabledDepartments = useMemo(
    () => departments.filter((d) => d.isEnabled),
    [departments],
  );

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    const defaultTarget =
      activeMembers.find((m) => m.role !== "super_admin")?.id ||
      activeMembers[0]?.id ||
      "";
    setSelectedAdminId(defaultTarget);
  }, [open, activeMembers]);

  useEffect(() => {
    if (!selectedAdminId) {
      setSelectedDeptIds([]);
      return;
    }
    const existing = assignments
      .filter((a) => a.adminId === selectedAdminId)
      .map((a) => a.departmentId);
    setSelectedDeptIds(existing);
  }, [selectedAdminId, assignments]);

  const myDepartmentNames = useMemo(() => {
    if (!adminProfile) return [];
    const ids = new Set(
      assignments
        .filter((a) => a.adminId === adminProfile.id)
        .map((a) => a.departmentId),
    );
    return departments.filter((d) => ids.has(d.id)).map((d) => d.name);
  }, [adminProfile, assignments, departments]);

  const toggleDept = (deptId: string, checked: boolean) => {
    setSelectedDeptIds((prev) =>
      checked
        ? Array.from(new Set([...prev, deptId]))
        : prev.filter((id) => id !== deptId),
    );
  };

  const handleSave = async () => {
    if (!selectedAdminId || !isSuperAdmin || isSaving) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      await saveAdminDepartments(supabase, selectedAdminId, selectedDeptIds);
      await onUpdated();
      setFeedback({
        type: "success",
        text: "Department permissions updated and enforced via Supabase RLS.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to save department permissions.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-1.5rem)] max-h-[90dvh] overflow-x-hidden overflow-y-auto p-4 sm:max-w-2xl sm:p-6 custom-scrollbar">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BuildingIcon className="size-5 text-brand-600 dark:text-brand-400" />
            Multi-Department Form Access
          </DialogTitle>
          <DialogDescription>
            Control which departments each administrator belongs to. Custom
            forms restricted to an owning department or selected departments are
            strictly enforced on the server via Row Level Security.
          </DialogDescription>
        </DialogHeader>

        {/* Current User Summary */}
        <div className="rounded-xl border border-(--ln-border) bg-(--ln-surface-warm)/45 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-(--ln-fg-primary)">
              Your Access Scope ({adminProfile?.fullName})
            </span>
            <Badge
              variant="light"
              color={isSuperAdmin ? "primary" : "info"}
              size="sm"
            >
              {isSuperAdmin
                ? "Super Admin · All Departments"
                : adminProfile?.role === "coordinator"
                  ? "Department Coordinator"
                  : "Administrator"}
            </Badge>
          </div>
          <p className="mt-1.5 text-(--ln-fg-muted)">
            {isSuperAdmin ? (
              "As Super Admin, you have full visibility and management access across every department."
            ) : myDepartmentNames.length > 0 ? (
              <>
                Assigned departments:{" "}
                <strong className="text-(--ln-fg-primary)">
                  {myDepartmentNames.join(", ")}
                </strong>
                . You can also access forms shared with All Admins and forms you
                create.
              </>
            ) : (
              "No specific department is assigned to your account yet. You can view and create forms visible to All Administrators, or ask a Super Admin to assign your department."
            )}
          </p>
        </div>

        {feedback && (
          <div
            role="alert"
            className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
              feedback.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircleIcon className="mt-0.5 size-4 shrink-0" />
            ) : (
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {isSuperAdmin ? (
          <div className="space-y-4">
            <div>
              <span className="mb-2 block text-xs font-semibold tracking-wider text-(--ln-fg-muted) uppercase">
                1. Select Administrator
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {activeMembers.map((member) => {
                  const memberDeptCount = assignments.filter(
                    (a) => a.adminId === member.id,
                  ).length;
                  const isSelected = selectedAdminId === member.id;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => {
                        setSelectedAdminId(member.id);
                        setFeedback(null);
                      }}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-start transition-colors ${
                        isSelected
                          ? "border-brand-500 bg-(--ln-surface-warm) ring-2 ring-brand-500/20"
                          : "border-(--ln-border) hover:bg-(--ln-surface-warm)/40"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-(--ln-fg-primary)">
                          {member.fullName}
                        </p>
                        <p className="truncate text-[11px] text-(--ln-fg-muted)">
                          {member.email}
                        </p>
                      </div>
                      <Badge
                        variant="light"
                        color={member.role === "super_admin" ? "primary" : "gray"}
                        size="sm"
                      >
                        {member.role === "super_admin"
                          ? "All Depts"
                          : `${memberDeptCount} ${memberDeptCount === 1 ? "dept" : "depts"}`}
                      </Badge>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedAdminId && (
              <div>
                <span className="mb-2 block text-xs font-semibold tracking-wider text-(--ln-fg-muted) uppercase">
                  2. Assigned Departments
                </span>
                <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto rounded-xl border border-(--ln-border) p-3 sm:grid-cols-2 custom-scrollbar">
                  {enabledDepartments.map((dept) => {
                    const checked = selectedDeptIds.includes(dept.id);
                    return (
                      <label
                        key={dept.id}
                        className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-(--ln-border) bg-(--ln-surface-warm)/25 px-3 py-2 text-xs font-medium text-(--ln-fg-primary) hover:bg-(--ln-surface-warm)/60"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(c) =>
                            toggleDept(dept.id, Boolean(c))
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
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-(--ln-border) bg-(--ln-surface-warm)/30 p-3.5 text-xs text-(--ln-fg-muted)">
            <LockIcon className="mt-0.5 size-4 shrink-0 text-(--ln-fg-muted)" />
            <span>
              Only a Super Administrator can modify team department assignments.
            </span>
          </div>
        )}

        <DialogFooter className="mt-2 gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {isSuperAdmin && (
            <Button
              type="button"
              loading={isSaving}
              loadingText="Saving..."
              disabled={!selectedAdminId}
              onClick={handleSave}
            >
              Save Department Access
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
