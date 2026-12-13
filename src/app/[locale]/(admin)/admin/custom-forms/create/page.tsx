import CustomFormBuilder from "@/components/custom-forms/custom-form-builder";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "Create Custom Form",
  description:
    "Build a new standalone custom form for Light Nation Church activities.",
};

export default function CreateCustomFormPage() {
  return (
    <Suspense>
      <CustomFormBuilder />
    </Suspense>
  );
}
