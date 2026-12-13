import CustomFormSubmissionsView from "@/components/custom-forms/custom-form-submissions-view";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Form Submissions",
  description:
    "View, search, filter, and export submissions for a Light Nation custom form.",
};

export default async function CustomFormSubmissionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CustomFormSubmissionsView formId={id} />;
}
