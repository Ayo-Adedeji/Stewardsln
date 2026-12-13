import PublicCustomFormView from "@/components/custom-forms/public-custom-form-view";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Light Nation Form",
  description:
    "Submit information securely through Light Nation Church's official forms portal.",
};

export default async function PublicCustomFormPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <PublicCustomFormView slug={slug} />;
}
