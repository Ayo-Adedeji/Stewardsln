import { createClient } from "@/lib/supabase/server";
import type { PublicCustomFormPayload } from "@/types/custom-forms";
import { type NextRequest, NextResponse } from "next/server";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const cleanSlug = decodeURIComponent(slug || "").trim();

    if (!cleanSlug) {
      return NextResponse.json(
        { outcome: "not-found" } satisfies PublicCustomFormPayload,
        { status: 404 },
      );
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "get_public_custom_form_by_slug",
      {
        p_slug: cleanSlug,
      },
    );

    if (error || !data) {
      return NextResponse.json(
        {
          outcome: "not-found",
          error: error?.message || "Form could not be loaded.",
        },
        { status: 404 },
      );
    }

    const payload = data as PublicCustomFormPayload;
    if (payload.outcome === "not-found") {
      return NextResponse.json(payload, { status: 404 });
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch {
    return NextResponse.json(
      { outcome: "not-found", error: "Unable to load form." },
      { status: 500 },
    );
  }
}
