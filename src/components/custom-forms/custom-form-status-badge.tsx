import { Badge } from "@/components/ui/badge";
import type {
  CustomFormStatus,
  CustomFormVisibility,
} from "@/types/custom-forms";
import { cn } from "@/utils";

export function CustomFormStatusBadge({
  status,
  size = "default",
  className,
}: {
  status: CustomFormStatus;
  size?: "sm" | "default" | "lg";
  className?: string;
}) {
  if (status === "published") {
    return (
      <Badge
        variant="light"
        color="success"
        size={size}
        className={cn("gap-1.5 font-medium", className)}
      >
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
        </span>
        Published
      </Badge>
    );
  }

  if (status === "draft") {
    return (
      <Badge
        variant="light"
        color="warning"
        size={size}
        className={cn("gap-1.5 font-medium", className)}
      >
        <span className="size-1.5 rounded-full bg-amber-500" />
        Draft
      </Badge>
    );
  }

  if (status === "closed") {
    return (
      <Badge
        variant="light"
        color="error"
        size={size}
        className={cn("gap-1.5 font-medium", className)}
      >
        <span className="size-1.5 rounded-full bg-red-500" />
        Closed
      </Badge>
    );
  }

  return (
    <Badge
      variant="light"
      color="gray"
      size={size}
      className={cn("gap-1.5 font-medium", className)}
    >
      <span className="size-1.5 rounded-full bg-gray-400 dark:bg-gray-500" />
      Archived
    </Badge>
  );
}

export function CustomFormVisibilityBadge({
  visibility,
  owningDepartmentName,
  selectedCount = 0,
}: {
  visibility: CustomFormVisibility;
  owningDepartmentName?: string | null;
  selectedCount?: number;
}) {
  if (visibility === "owning_department") {
    return (
      <Badge variant="light" color="primary" size="sm">
        {owningDepartmentName ? `${owningDepartmentName} Only` : "Owning Dept"}
      </Badge>
    );
  }

  if (visibility === "selected_departments") {
    return (
      <Badge variant="light" color="info" size="sm">
        {selectedCount > 0
          ? `${selectedCount} Selected ${selectedCount === 1 ? "Dept" : "Depts"}`
          : "Selected Depts"}
      </Badge>
    );
  }

  return (
    <Badge variant="light" color="gray" size="sm">
      All Admins
    </Badge>
  );
}
