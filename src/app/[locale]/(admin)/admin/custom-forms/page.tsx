import CustomFormsDashboard from "@/components/custom-forms/custom-forms-dashboard";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Custom Forms",
  description:
    "Create, publish, and manage standalone custom data collection forms across Light Nation departments.",
};

export default function CustomFormsPage() {
  return <CustomFormsDashboard />;
}
