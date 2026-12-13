import type { Department } from "@/types/attendance";
import type {
  AdminDepartmentAssignment,
  CustomForm,
  CustomFormField,
  CustomFormFieldType,
  CustomFormSettings,
  CustomFormStatus,
  CustomFormSubmission,
  CustomFormVisibility,
} from "@/types/custom-forms";
import type { SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_SETTINGS: CustomFormSettings = {
  allowMultipleSubmissions: true,
  opensAt: null,
  closesAt: null,
  confirmationMessage: "Thank you! Your response has been recorded.",
  isEnabled: true,
  allowResponseEditing: false,
};

function mapSettings(raw: unknown): CustomFormSettings {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  return {
    allowMultipleSubmissions:
      typeof obj.allowMultipleSubmissions === "boolean"
        ? obj.allowMultipleSubmissions
        : DEFAULT_SETTINGS.allowMultipleSubmissions,
    opensAt: typeof obj.opensAt === "string" && obj.opensAt ? obj.opensAt : null,
    closesAt:
      typeof obj.closesAt === "string" && obj.closesAt ? obj.closesAt : null,
    confirmationMessage:
      typeof obj.confirmationMessage === "string" &&
      obj.confirmationMessage.trim()
        ? obj.confirmationMessage
        : DEFAULT_SETTINGS.confirmationMessage,
    isEnabled:
      typeof obj.isEnabled === "boolean"
        ? obj.isEnabled
        : DEFAULT_SETTINGS.isEnabled,
    allowResponseEditing:
      typeof obj.allowResponseEditing === "boolean"
        ? obj.allowResponseEditing
        : DEFAULT_SETTINGS.allowResponseEditing,
  };
}

function mapFieldRow(row: Record<string, unknown>): CustomFormField {
  const rules = (
    row.validation_rules && typeof row.validation_rules === "object"
      ? row.validation_rules
      : {}
  ) as CustomFormField["validationRules"];

  return {
    id: String(row.id),
    formId: row.form_id ? String(row.form_id) : undefined,
    fieldKey: String(row.field_key),
    label: String(row.label || ""),
    fieldType: String(row.field_type || "short_text") as CustomFormFieldType,
    description: String(row.description || ""),
    placeholder: String(row.placeholder || ""),
    isRequired: Boolean(row.is_required),
    options: Array.isArray(row.options) ? row.options.map(String) : [],
    validationRules: rules,
    displayOrder: Number(row.display_order ?? 0),
    isArchived: Boolean(row.is_archived),
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapFormRow(
  row: Record<string, unknown>,
  departments: Department[],
  selectedDeptMap: Map<string, string[]>,
  fields?: CustomFormField[],
): CustomForm {
  const owningId = row.owning_department_id
    ? String(row.owning_department_id)
    : null;
  const owningDept = owningId
    ? departments.find((d) => d.id === owningId)
    : undefined;

  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    title: String(row.title || ""),
    description: String(row.description || ""),
    instructions: String(row.instructions || ""),
    introText: String(row.intro_text || ""),
    slug: String(row.slug || ""),
    status: String(row.status || "draft") as CustomFormStatus,
    visibility: String(
      row.visibility || "all_admins",
    ) as CustomFormVisibility,
    owningDepartmentId: owningId,
    owningDepartmentName: owningDept?.name ?? null,
    selectedDepartmentIds: selectedDeptMap.get(String(row.id)) ?? [],
    settings: mapSettings(row.settings),
    submissionCount: Number(row.submission_count ?? 0),
    createdBy: row.created_by ? String(row.created_by) : null,
    createdByName: String(row.created_by_name || ""),
    createdAt: String(row.created_at || ""),
    updatedAt: String(row.updated_at || ""),
    publishedAt: row.published_at ? String(row.published_at) : null,
    closedAt: row.closed_at ? String(row.closed_at) : null,
    archivedAt: row.archived_at ? String(row.archived_at) : null,
    fields,
  };
}

export async function fetchCustomForms(
  supabase: SupabaseClient,
  departments: Department[],
): Promise<CustomForm[]> {
  const { data: formRows, error: formsError } = await supabase
    .from("custom_forms")
    .select("*")
    .order("created_at", { ascending: false });

  if (formsError) {
    throw new Error(`Failed to load custom forms: ${formsError.message}`);
  }

  const formIds = (formRows || []).map((r) => String(r.id));
  const selectedDeptMap = new Map<string, string[]>();

  if (formIds.length > 0) {
    const { data: accessRows, error: accessError } = await supabase
      .from("custom_form_department_access")
      .select("form_id, department_id")
      .in("form_id", formIds);

    if (!accessError && accessRows) {
      for (const row of accessRows) {
        const fid = String(row.form_id);
        const list = selectedDeptMap.get(fid) || [];
        list.push(String(row.department_id));
        selectedDeptMap.set(fid, list);
      }
    }
  }

  return (formRows || []).map((row) =>
    mapFormRow(row as Record<string, unknown>, departments, selectedDeptMap),
  );
}

export async function fetchCustomFormById(
  supabase: SupabaseClient,
  formId: string,
  departments: Department[],
  includeArchivedFields = false,
): Promise<CustomForm | null> {
  const { data: formRow, error: formError } = await supabase
    .from("custom_forms")
    .select("*")
    .eq("id", formId)
    .maybeSingle();

  if (formError) {
    throw new Error(`Failed to load custom form: ${formError.message}`);
  }
  if (!formRow) return null;

  let fieldsQuery = supabase
    .from("custom_form_fields")
    .select("*")
    .eq("form_id", formId)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (!includeArchivedFields) {
    fieldsQuery = fieldsQuery.eq("is_archived", false);
  }

  const [{ data: fieldRows, error: fieldsError }, { data: accessRows }] =
    await Promise.all([
      fieldsQuery,
      supabase
        .from("custom_form_department_access")
        .select("department_id")
        .eq("form_id", formId),
    ]);

  if (fieldsError) {
    throw new Error(`Failed to load form fields: ${fieldsError.message}`);
  }

  const selectedDeptMap = new Map<string, string[]>();
  selectedDeptMap.set(
    formId,
    (accessRows || []).map((r) => String(r.department_id)),
  );

  const mappedFields = (fieldRows || []).map((r) =>
    mapFieldRow(r as Record<string, unknown>),
  );

  return mapFormRow(
    formRow as Record<string, unknown>,
    departments,
    selectedDeptMap,
    mappedFields,
  );
}

export interface SaveCustomFormPayload {
  formId?: string | null;
  title: string;
  description: string;
  instructions: string;
  introText: string;
  slug?: string | null;
  status: CustomFormStatus;
  visibility: CustomFormVisibility;
  owningDepartmentId: string | null;
  selectedDepartmentIds: string[];
  settings: CustomFormSettings;
  fields: CustomFormField[];
}

export async function saveCustomFormWithFields(
  supabase: SupabaseClient,
  payload: SaveCustomFormPayload,
): Promise<{
  id: string;
  slug: string;
  status: CustomFormStatus;
  publishedAt: string | null;
}> {
  const { data, error } = await supabase.rpc("save_custom_form_with_fields", {
    p_form_id: payload.formId || null,
    p_title: payload.title.trim(),
    p_description: payload.description,
    p_instructions: payload.instructions,
    p_intro_text: payload.introText,
    p_slug: payload.slug?.trim() || null,
    p_status: payload.status,
    p_visibility: payload.visibility,
    p_owning_department_id: payload.owningDepartmentId || null,
    p_selected_department_ids: payload.selectedDepartmentIds,
    p_settings: payload.settings,
    p_fields: payload.fields.map((f, index) => ({
      fieldKey: f.fieldKey,
      label: f.label.trim(),
      fieldType: f.fieldType,
      description: f.description || "",
      placeholder: f.placeholder || "",
      isRequired: Boolean(f.isRequired),
      options: f.options || [],
      validationRules: f.validationRules || {},
      displayOrder: index,
    })),
  });

  if (error || !data) {
    throw new Error(error?.message || "Failed to save custom form.");
  }

  return data as {
    id: string;
    slug: string;
    status: CustomFormStatus;
    publishedAt: string | null;
  };
}

export async function updateCustomFormStatus(
  supabase: SupabaseClient,
  formId: string,
  status: CustomFormStatus,
): Promise<void> {
  const { error } = await supabase
    .from("custom_forms")
    .update({ status })
    .eq("id", formId);

  if (error) {
    throw new Error(`Failed to update form status: ${error.message}`);
  }
}

export async function deleteCustomForm(
  supabase: SupabaseClient,
  formId: string,
): Promise<void> {
  const { error } = await supabase
    .from("custom_forms")
    .delete()
    .eq("id", formId);

  if (error) {
    throw new Error(`Failed to delete custom form: ${error.message}`);
  }
}

export async function fetchFormSubmissions(
  supabase: SupabaseClient,
  formId: string,
): Promise<CustomFormSubmission[]> {
  const { data, error } = await supabase
    .from("custom_form_submissions")
    .select("*")
    .eq("form_id", formId)
    .order("submitted_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to load submissions: ${error.message}`);
  }

  return (data || []).map((row) => ({
    id: String(row.id),
    organizationId: String(row.organization_id),
    formId: String(row.form_id),
    responses: (row.responses || {}) as CustomFormSubmission["responses"],
    fieldSnapshot: Array.isArray(row.field_snapshot)
      ? (row.field_snapshot as CustomFormSubmission["fieldSnapshot"])
      : [],
    submittedAt: String(row.submitted_at),
    updatedAt: String(row.updated_at || row.submitted_at),
  }));
}

export async function deleteFormSubmission(
  supabase: SupabaseClient,
  submissionId: string,
): Promise<void> {
  const { error } = await supabase
    .from("custom_form_submissions")
    .delete()
    .eq("id", submissionId);

  if (error) {
    throw new Error(`Failed to delete submission: ${error.message}`);
  }
}

export async function fetchAdminDepartmentAssignments(
  supabase: SupabaseClient,
  organizationId: string,
): Promise<AdminDepartmentAssignment[]> {
  const { data, error } = await supabase
    .from("admin_department_assignments")
    .select("*")
    .eq("organization_id", organizationId);

  if (error) {
    throw new Error(
      `Failed to load department assignments: ${error.message}`,
    );
  }

  return (data || []).map((r) => ({
    id: String(r.id),
    organizationId: String(r.organization_id),
    adminId: String(r.admin_id),
    departmentId: String(r.department_id),
    createdAt: String(r.created_at),
  }));
}

export async function saveAdminDepartments(
  supabase: SupabaseClient,
  adminId: string,
  departmentIds: string[],
): Promise<void> {
  const { error } = await supabase.rpc("set_admin_departments", {
    p_admin_id: adminId,
    p_department_ids: departmentIds,
  });

  if (error) {
    throw new Error(error.message || "Failed to update department access.");
  }
}
