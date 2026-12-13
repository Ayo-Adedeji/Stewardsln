import { createClient } from "@/lib/supabase/server";
import type { PublicCustomFormPayload } from "@/types/custom-forms";
import { validateAllCustomFormResponses } from "@/utils/custom-forms";
import { createHash } from "crypto";
import { type NextRequest, NextResponse } from "next/server";

// In-memory sliding-window rate limiter per IP + slug (complements DB rate limiter)
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 15;
const rateBucket = new Map<string, number[]>();

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

function hashValue(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 32);
}

function checkMemoryRateLimit(key: string): boolean {
  const now = Date.now();
  const timestamps = (rateBucket.get(key) || []).filter(
    (ts) => now - ts < RATE_WINDOW_MS,
  );
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    rateBucket.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBucket.set(key, timestamps);

  // Prevent unbounded map growth
  if (rateBucket.size > 2000) {
    for (const [k, list] of rateBucket.entries()) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) {
        rateBucket.delete(k);
      }
    }
  }
  return true;
}

function deriveRespondentFingerprint(
  formId: string,
  fields: NonNullable<PublicCustomFormPayload["form"]>["fields"],
  responses: Record<string, unknown>,
  clientFingerprint: string,
  ipHash: string,
): string {
  // Prefer deterministic identifier from email/phone fields if present
  const emailField = fields.find((f) => f.fieldType === "email");
  const emailVal = emailField ? responses[emailField.fieldKey] : null;
  if (typeof emailVal === "string" && emailVal.trim()) {
    return hashValue(`${formId}:email:${emailVal.trim().toLowerCase()}`);
  }

  const phoneField = fields.find((f) => f.fieldType === "phone");
  const phoneVal = phoneField ? responses[phoneField.fieldKey] : null;
  if (typeof phoneVal === "string" && phoneVal.trim()) {
    const digits = phoneVal.replace(/\D/g, "");
    if (digits.length >= 7) {
      return hashValue(`${formId}:phone:${digits}`);
    }
  }

  if (clientFingerprint) {
    return hashValue(`${formId}:client:${clientFingerprint}`);
  }

  return hashValue(`${formId}:ip:${ipHash}`);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const cleanSlug = decodeURIComponent(slug || "").trim();
    if (!cleanSlug) {
      return NextResponse.json(
        { outcome: "not-found", message: "Form not found." },
        { status: 404 },
      );
    }

    const ip = getClientIp(request);
    const ipHash = hashValue(ip);
    const rateKey = `${cleanSlug}:${ipHash}`;

    if (!checkMemoryRateLimit(rateKey)) {
      return NextResponse.json(
        {
          outcome: "rate-limited",
          message:
            "Too many submission attempts from your device. Please wait a minute and try again.",
        },
        { status: 429 },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      responses?: Record<string, unknown>;
      fingerprint?: string;
      _hp?: string;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { outcome: "validation-error", message: "Invalid request payload." },
        { status: 400 },
      );
    }

    // Honeypot check against automated spam bots
    if (typeof body._hp === "string" && body._hp.trim().length > 0) {
      return NextResponse.json(
        { outcome: "validation-error", message: "Submission rejected." },
        { status: 400 },
      );
    }

    const responses =
      body.responses &&
      typeof body.responses === "object" &&
      !Array.isArray(body.responses)
        ? body.responses
        : {};

    const supabase = await createClient();

    // Server-side pre-fetch & validation against current form configuration
    const { data: formPayloadRaw, error: fetchError } = await supabase.rpc(
      "get_public_custom_form_by_slug",
      { p_slug: cleanSlug },
    );

    if (fetchError || !formPayloadRaw) {
      return NextResponse.json(
        { outcome: "not-found", message: "Form not found." },
        { status: 404 },
      );
    }

    const formPayload = formPayloadRaw as PublicCustomFormPayload;
    if (formPayload.outcome === "not-found" || !formPayload.form) {
      return NextResponse.json(
        { outcome: "not-found", message: "Form not found." },
        { status: 404 },
      );
    }

    if (formPayload.outcome !== "open") {
      return NextResponse.json(
        { outcome: formPayload.outcome },
        { status: 403 },
      );
    }

    const fieldErrors = validateAllCustomFormResponses(
      formPayload.form.fields,
      responses,
    );
    if (Object.keys(fieldErrors).length > 0) {
      const firstError = Object.values(fieldErrors)[0];
      return NextResponse.json(
        {
          outcome: "validation-error",
          message: firstError,
          fieldErrors,
        },
        { status: 400 },
      );
    }

    const clientFp =
      typeof body.fingerprint === "string" ? body.fingerprint.trim() : "";
    const fingerprint = deriveRespondentFingerprint(
      formPayload.form.id,
      formPayload.form.fields,
      responses,
      clientFp,
      ipHash,
    );

    const { data: submitResult, error: submitError } = await supabase.rpc(
      "submit_public_custom_form",
      {
        p_slug: cleanSlug,
        p_responses: responses,
        p_fingerprint: fingerprint,
        p_rate_key: ipHash,
      },
    );

    if (submitError || !submitResult) {
      return NextResponse.json(
        {
          outcome: "validation-error",
          message: submitError?.message || "Failed to record submission.",
        },
        { status: 500 },
      );
    }

    const result = submitResult as { outcome: string; message?: string };
    const statusMap: Record<string, number> = {
      success: 201,
      duplicate: 409,
      "not-open": 403,
      closed: 403,
      "not-found": 404,
      "rate-limited": 429,
      "validation-error": 400,
    };

    return NextResponse.json(submitResult, {
      status: statusMap[result.outcome] ?? 200,
    });
  } catch {
    return NextResponse.json(
      {
        outcome: "validation-error",
        message: "Unable to process submission. Please try again.",
      },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const cleanSlug = decodeURIComponent(slug || "").trim();
    if (!cleanSlug) {
      return NextResponse.json(
        { outcome: "not-found", message: "Form not found." },
        { status: 404 },
      );
    }

    const ip = getClientIp(request);
    const ipHash = hashValue(ip);
    if (!checkMemoryRateLimit(`edit:${cleanSlug}:${ipHash}`)) {
      return NextResponse.json(
        {
          outcome: "rate-limited",
          message: "Too many edit attempts. Please wait a minute and try again.",
        },
        { status: 429 },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      submissionId?: string;
      editToken?: string;
      responses?: Record<string, unknown>;
    } | null;

    if (
      !body ||
      typeof body.submissionId !== "string" ||
      typeof body.editToken !== "string" ||
      !body.responses ||
      typeof body.responses !== "object"
    ) {
      return NextResponse.json(
        { outcome: "validation-error", message: "Invalid edit payload." },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    const { data: formPayloadRaw } = await supabase.rpc(
      "get_public_custom_form_by_slug",
      { p_slug: cleanSlug },
    );

    const formPayload = formPayloadRaw as PublicCustomFormPayload | null;
    if (!formPayload || formPayload.outcome === "not-found" || !formPayload.form) {
      return NextResponse.json(
        { outcome: "not-found", message: "Form not found." },
        { status: 404 },
      );
    }

    if (formPayload.outcome !== "open") {
      return NextResponse.json(
        { outcome: formPayload.outcome },
        { status: 403 },
      );
    }

    const fieldErrors = validateAllCustomFormResponses(
      formPayload.form.fields,
      body.responses,
    );
    if (Object.keys(fieldErrors).length > 0) {
      return NextResponse.json(
        {
          outcome: "validation-error",
          message: Object.values(fieldErrors)[0],
          fieldErrors,
        },
        { status: 400 },
      );
    }

    const { data: editResult, error: editError } = await supabase.rpc(
      "update_public_custom_form_submission",
      {
        p_slug: cleanSlug,
        p_submission_id: body.submissionId,
        p_edit_token: body.editToken,
        p_responses: body.responses,
      },
    );

    if (editError || !editResult) {
      return NextResponse.json(
        {
          outcome: "validation-error",
          message: editError?.message || "Failed to update response.",
        },
        { status: 500 },
      );
    }

    const resObj = editResult as { outcome: string };
    return NextResponse.json(editResult, {
      status: resObj.outcome === "success" ? 200 : 400,
    });
  } catch {
    return NextResponse.json(
      { outcome: "validation-error", message: "Unable to update submission." },
      { status: 500 },
    );
  }
}
