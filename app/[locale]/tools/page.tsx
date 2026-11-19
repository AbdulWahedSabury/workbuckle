import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import ToolsHero from "@/components/sections/tools/ToolsHero";
import ToolsList from "@/components/sections/tools/ToolsList";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata.pages.tools");
  return { title: t("title"), description: t("description") };
}

export default function ToolsPage() {
  return (
    <>
      <ToolsHero />
      <ToolsList />
    </>
  );
}
