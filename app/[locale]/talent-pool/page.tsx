import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import TalentPoolHero from "@/components/sections/talent_pool/TalentPoolHero";
import TalentPoolList from "@/components/sections/talent_pool/TalentPoolList";
import { scheduleMissingTalentProfiles } from "@/lib/talent-pool/heal-profiles";
import { parsePageParam, parseQueryParam } from "@/lib/talent-pool/params";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata.pages.talent_pool");
  return { title: t("title"), description: t("description") };
}

export default async function TalentPoolPage({ searchParams }: PageProps<"/[locale]/talent-pool">) {
  const { page, q } = await searchParams;
  scheduleMissingTalentProfiles();

  return (
    <>
      <TalentPoolHero />
      <TalentPoolList page={parsePageParam(page)} query={parseQueryParam(q)} />
    </>
  );
}
