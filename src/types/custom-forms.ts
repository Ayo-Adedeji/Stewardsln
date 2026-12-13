export type CustomFormStatus = "draft" | "published" | "closed" | "archived";

export type CustomFormVisibility =
  | "all_admins"
  | "owning_department"
  | "selected_departments";

export type CustomFormFieldType =
  | "short_text"
  | "long_text"
  | "email"
  | "phone"
  | "number"
  | "dropdown"
  | "radio"
  | "checkboxes"
  | "date"
  | "time"
  | "datetime"
  | "yes_no"
  | "single_choice";

export interface CustomFormFieldValidation {
  min?: number | null;
  max?: number | null;
  minLength?: number | null;
  maxLength?: number | null;
  minDate?: string | null;
  maxDate?: string | null;
}

export interface CustomFormField {
  id: string;
  formId?: string;
  fieldKey: string;
  label: string;
  fieldType: CustomFormFieldType;
  description: string;
  placeholder: string;
  isRequired: boolean;
  options: string[];
  validationRules: CustomFormFieldValidation;
  displayOrder: number;
  isArchived?: boolean;
  createdAt?: string;
}

export interface CustomFormSettings {
  allowMultipleSubmissions: boolean;
  opensAt: string | null;
  closesAt: string | null;
  confirmationMessage: string;
  isEnabled: boolean;
  allowResponseEditing: boolean;
}

export interface CustomForm {
  id: string;
  organizationId: string;
  title: string;
  description: string;
  instructions: string;
  introText: string;
  slug: string;
  status: CustomFormStatus;
  visibility: CustomFormVisibility;
  owningDepartmentId: string | null;
  owningDepartmentName?: string | null;
  selectedDepartmentIds: string[];
  settings: CustomFormSettings;
  submissionCount: number;
  createdBy: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  closedAt: string | null;
  archivedAt: string | null;
  fields?: CustomFormField[];
}

export interface CustomFormResponseItem {
  fieldId?: string;
  fieldKey: string;
  label: string;
  fieldType: CustomFormFieldType;
  value: string | number | string[] | boolean | null;
}

export interface CustomFormFieldSnapshotItem {
  fieldKey: string;
  label: string;
  fieldType: CustomFormFieldType;
  isRequired?: boolean;
}

export interface CustomFormSubmission {
  id: string;
  organizationId: string;
  formId: string;
  responses: Record<string, CustomFormResponseItem>;
  fieldSnapshot: CustomFormFieldSnapshotItem[];
  submittedAt: string;
  updatedAt: string;
}

export interface AdminDepartmentAssignment {
  id: string;
  organizationId: string;
  adminId: string;
  departmentId: string;
  createdAt: string;
}

export interface PublicCustomFormPayload {
  outcome: "open" | "not-open" | "closed" | "not-found";
  serverNow?: string;
  churchName?: string;
  branchName?: string;
  timezone?: string;
  form?: {
    id: string;
    slug: string;
    title: string;
    description: string;
    instructions: string;
    introText: string;
    status: CustomFormStatus;
    settings: CustomFormSettings;
    fields: CustomFormField[];
  };
}
