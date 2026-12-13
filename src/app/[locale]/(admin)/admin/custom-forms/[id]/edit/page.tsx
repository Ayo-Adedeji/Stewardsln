import CustomFormBuilder from "@/components/custom-forms/custom-form-builder";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "Edit Custom Form",
  description:
    "Edit questions, settings, public link, and QR code for a Light Nation custom form.",
};

export default async function EditCustomFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense>
      <CustomFormBuilder formId={id} />
    </Suspense>
  );
}
