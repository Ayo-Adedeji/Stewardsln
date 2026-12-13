import type {
  CustomFormField,
  CustomFormFieldType,
  CustomFormSettings,
  CustomFormStatus,
} from "@/types/custom-forms";

export interface CustomFormFieldTypeOption {
  type: CustomFormFieldType;
  label: string;
  shortLabel: string;
  description: string;
  hasOptions: boolean;
  supportsNumericRange: boolean;
  supportsTextLength: boolean;
  supportsDateRange: boolean;
}

export const CUSTOM_FORM_FIELD_TYPES: CustomFormFieldTypeOption[] = [
  {
    type: "short_text",
    label: "Short Text",
    shortLabel: "Short Text",
    description: "Single-line text answer (name, city, title)",
    hasOptions: false,
    supportsNumericRange: false,
    supportsTextLength: true,
    supportsDateRange: false,
  },
  {
    type: "long_text",
    label: "Long Text",
    shortLabel: "Long Text",
    description: "Multi-line paragraph or detailed notes",
    hasOptions: false,
    supportsNumericRange: false,
    supportsTextLength: true,
    supportsDateRange: false,
  },
  {
    type: "email",
    label: "Email",
    shortLabel: "Email",
    description: "Validated email address with email keyboard",
    hasOptions: false,
    supportsNumericRange: false,
    supportsTextLength: false,
    supportsDateRange: false,
  },
  {
    type: "phone",
    label: "Phone Number",
    shortLabel: "Phone",
    description: "Mobile or telephone number with tel keyboard",
    hasOptions: false,
    supportsNumericRange: false,
    supportsTextLength: false,
    supportsDateRange: false,
  },
  {
    type: "number",
    label: "Number",
    shortLabel: "Number",
    description: "Numeric quantity with optional min/max limits",
    hasOptions: false,
    supportsNumericRange: true,
    supportsTextLength: false,
    supportsDateRange: false,
  },
  {
    type: "dropdown",
    label: "Dropdown / Select",
    shortLabel: "Dropdown",
    description: "Compact dropdown menu for selecting one option",
    hasOptions: true,
    supportsNumericRange: false,
    supportsTextLength: false,
    supportsDateRange: false,
  },
  {
    type: "radio",
    label: "Radio Buttons",
    shortLabel: "Radio",
    description: "Visible list of options where one can be chosen",
    hasOptions: true,
    supportsNumericRange: false,
    supportsTextLength: false,
    supportsDateRange: false,
  },
  {
    type: "checkboxes",
    label: "Checkboxes",
    shortLabel: "Checkboxes",
    description: "Multiple selections allowed from a list",
    hasOptions: true,
    supportsNumericRange: false,
    supportsTextLength: false,
    supportsDateRange: false,
  },
  {
    type: "single_choice",
    label: "Single-Choice Selection",
    shortLabel: "Single Choice",
    description: "Touch-friendly choice cards for one selection",
    hasOptions: true,
    supportsNumericRange: false,
    supportsTextLength: false,
    supportsDateRange: false,
  },
  {
    type: "yes_no",
    label: "Yes / No",
    shortLabel: "Yes / No",
    description: "Simple binary Yes or No toggle buttons",
    hasOptions: false,
    supportsNumericRange: false,
    supportsTextLength: false,
    supportsDateRange: false,
  },
  {
    type: "date",
    label: "Date Picker",
    shortLabel: "Date",
    description: "Calendar date with optional earliest/latest date limits",
    hasOptions: false,
    supportsNumericRange: false,
    supportsTextLength: false,
    supportsDateRange: true,
  },
  {
    type: "time",
    label: "Time Picker",
    shortLabel: "Time",
    description: "Time of day (arrival, departure, slot)",
    hasOptions: false,
    supportsNumericRange: false,
    supportsTextLength: false,
    supportsDateRange: false,
  },
  {
    type: "datetime",
    label: "Date & Time",
    shortLabel: "Date & Time",
    description: "Combined date and time selector",
    hasOptions: false,
    supportsNumericRange: false,
    supportsTextLength: false,
    supportsDateRange: true,
  },
];

export function getFieldTypeMeta(
  fieldType: CustomFormFieldType,
): CustomFormFieldTypeOption {
  return (
    CUSTOM_FORM_FIELD_TYPES.find((t) => t.type === fieldType) ??
    CUSTOM_FORM_FIELD_TYPES[0]
  );
}

export function fieldTypeRequiresOptions(fieldType: CustomFormFieldType): boolean {
  return (
    fieldType === "dropdown" ||
    fieldType === "radio" ||
    fieldType === "checkboxes" ||
    fieldType === "single_choice"
  );
}

export function slugifyCustomFormTitle(title: string): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
  return slug || "custom-form";
}

export function createFieldKey(label: string, existingKeys: string[]): string {
  const base =
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/^[^a-z]+/, "")
      .slice(0, 32) || "question";

  let candidate = base;
  let idx = 2;
  while (existingKeys.includes(candidate)) {
    candidate = `${base.slice(0, 26)}_${idx}`;
    idx += 1;
  }
  return candidate;
}

export function isLocalhostUrl(urlStr?: string | null): boolean {
  if (!urlStr) return true;
  const trimmed = urlStr.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host === "[::1]" ||
      host.endsWith(".local")
    );
  } catch {
    return true;
  }
}

export interface ProductionUrlResolution {
  isConfigured: boolean;
  baseUrl: string | null;
  publicUrl: string | null;
  relativePath: string;
  configHint: string;
}

/**
 * Resolves the production public URL for a Custom Form.
 * Strictly avoids generating localhost QR codes.
 */
export function resolveCustomFormPublicUrl(
  slug: string,
  orgPublicBaseUrl?: string | null,
): ProductionUrlResolution {
  const cleanSlug = encodeURIComponent(slug.trim());
  const relativePath = `/forms/${cleanSlug}`;

  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const orgUrl = orgPublicBaseUrl?.trim();
  const browserOrigin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin.trim()
      : "";

  const candidates = [envUrl, orgUrl, browserOrigin].filter(
    (u): u is string => Boolean(u),
  );

  const validProductionBase = candidates.find((u) => !isLocalhostUrl(u));

  if (!validProductionBase) {
    return {
      isConfigured: false,
      baseUrl: null,
      publicUrl: null,
      relativePath,
      configHint:
        "Set NEXT_PUBLIC_APP_URL in your deployment environment (e.g. https://your-domain.com) or update Public QR Registration Base URL in Settings before generating a production QR code.",
    };
  }

  const normalizedBase = validProductionBase.replace(/\/+$/, "");
  return {
    isConfigured: true,
    baseUrl: normalizedBase,
    publicUrl: `${normalizedBase}${relativePath}`,
    relativePath,
    configHint: "",
  };
}

export function computeCustomFormAvailability(
  status: CustomFormStatus,
  settings?: Partial<CustomFormSettings> | null,
): "open" | "not-open" | "closed" | "unavailable" {
  if (status === "draft" || status === "archived") return "unavailable";
  if (status === "closed" || settings?.isEnabled === false) return "closed";

  const now = Date.now();
  if (settings?.opensAt) {
    const openMs = new Date(settings.opensAt).getTime();
    if (!Number.isNaN(openMs) && now < openMs) return "not-open";
  }
  if (settings?.closesAt) {
    const closeMs = new Date(settings.closesAt).getTime();
    if (!Number.isNaN(closeMs) && now >= closeMs) return "closed";
  }

  return "open";
}

export function validateCustomFormFieldValue(
  field: CustomFormField,
  rawValue: unknown,
): string | null {
  const isEmpty =
    rawValue === undefined ||
    rawValue === null ||
    rawValue === "" ||
    (Array.isArray(rawValue) && rawValue.length === 0);

  if (isEmpty) {
    return field.isRequired ? `"${field.label}" is required.` : null;
  }

  const rules = field.validationRules || {};

  if (field.fieldType === "checkboxes") {
    if (!Array.isArray(rawValue)) {
      return `"${field.label}" must be a list of selected options.`;
    }
    const invalidOption = rawValue.find(
      (item) => typeof item !== "string" || !field.options.includes(item),
    );
    if (invalidOption !== undefined) {
      return `Please select valid options for "${field.label}".`;
    }
    return null;
  }

  if (field.fieldType === "yes_no") {
    const str = String(rawValue).trim().toLowerCase();
    if (str !== "yes" && str !== "no" && str !== "true" && str !== "false") {
      return `Please select Yes or No for "${field.label}".`;
    }
    return null;
  }

  if (field.fieldType === "number") {
    const num = Number(rawValue);
    if (Number.isNaN(num) || !Number.isFinite(num)) {
      return `"${field.label}" must be a valid number.`;
    }
    if (
      rules.min !== null &&
      rules.min !== undefined &&
      num < Number(rules.min)
    ) {
      return `"${field.label}" must be at least ${rules.min}.`;
    }
    if (
      rules.max !== null &&
      rules.max !== undefined &&
      num > Number(rules.max)
    ) {
      return `"${field.label}" must be at most ${rules.max}.`;
    }
    return null;
  }

  const text = String(rawValue).trim();

  if (field.fieldType === "email") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) || text.length > 254) {
      return `Please enter a valid email address for "${field.label}".`;
    }
    return null;
  }

  if (field.fieldType === "phone") {
    const digits = text.replace(/\D/g, "");
    if (
      !/^\+?[0-9][0-9 ()-]{5,22}$/.test(text) ||
      digits.length < 7 ||
      digits.length > 15
    ) {
      return `Please enter a valid phone number for "${field.label}".`;
    }
    return null;
  }

  if (
    field.fieldType === "dropdown" ||
    field.fieldType === "radio" ||
    field.fieldType === "single_choice"
  ) {
    if (!field.options.includes(text)) {
      return `Please choose a valid option for "${field.label}".`;
    }
    return null;
  }

  if (field.fieldType === "short_text" || field.fieldType === "long_text") {
    if (
      rules.minLength !== null &&
      rules.minLength !== undefined &&
      text.length < Number(rules.minLength)
    ) {
      return `"${field.label}" must be at least ${rules.minLength} characters.`;
    }
    const defaultMax = field.fieldType === "short_text" ? 500 : 5000;
    const effectiveMax =
      rules.maxLength !== null && rules.maxLength !== undefined
        ? Number(rules.maxLength)
        : defaultMax;
    if (text.length > effectiveMax) {
      return `"${field.label}" must be at most ${effectiveMax} characters.`;
    }
    return null;
  }

  if (field.fieldType === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      return `Please enter a valid date for "${field.label}".`;
    }
    if (rules.minDate && text < rules.minDate) {
      return `"${field.label}" cannot be earlier than ${rules.minDate}.`;
    }
    if (rules.maxDate && text > rules.maxDate) {
      return `"${field.label}" cannot be later than ${rules.maxDate}.`;
    }
    return null;
  }

  if (field.fieldType === "time") {
    if (!/^\d{2}:\d{2}(:\d{2})?$/.test(text)) {
      return `Please enter a valid time for "${field.label}".`;
    }
    return null;
  }

  if (field.fieldType === "datetime") {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) {
      return `Please enter a valid date and time for "${field.label}".`;
    }
    const datePart = text.slice(0, 10);
    if (rules.minDate && datePart < rules.minDate.slice(0, 10)) {
      return `"${field.label}" cannot be earlier than ${rules.minDate.slice(0, 10)}.`;
    }
    if (rules.maxDate && datePart > rules.maxDate.slice(0, 10)) {
      return `"${field.label}" cannot be later than ${rules.maxDate.slice(0, 10)}.`;
    }
    return null;
  }

  return null;
}

export function validateAllCustomFormResponses(
  fields: CustomFormField[],
  responses: Record<string, unknown>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of fields) {
    if (field.isArchived) continue;
    const err = validateCustomFormFieldValue(field, responses[field.fieldKey]);
    if (err) {
      errors[field.fieldKey] = err;
    }
  }
  return errors;
}

export function formatCustomFormAnswerValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (Array.isArray(value)) {
    return value.length > 0 ? value.join(", ") : "—";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  const str = String(value);
  if (str === "yes") return "Yes";
  if (str === "no") return "No";
  return str;
}

/**
 * Exports rows as an Excel-compatible SpreadsheetML 2003 (.xls) file
 * without requiring additional npm dependencies.
 */
export function exportToExcelSpreadsheet(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number)[][],
) {
  const escapeXml = (val: string | number) =>
    String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const safeSheet = escapeXml(sheetName.slice(0, 30) || "Submissions");

  const headerCells = headers
    .map(
      (h) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`,
    )
    .join("");

  const bodyRows = rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          const isNum = typeof cell === "number" && Number.isFinite(cell);
          return `<Cell><Data ss:Type="${isNum ? "Number" : "String"}">${escapeXml(cell)}</Data></Cell>`;
        })
        .join("");
      return `<Row>${cells}</Row>`;
    })
    .join("");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1"/>
      <Interior ss:Color="#FFF3ED" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="${safeSheet}">
    <Table>
      <Row>${headerCells}</Row>
      ${bodyRows}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".xls") ? filename : `${filename}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
