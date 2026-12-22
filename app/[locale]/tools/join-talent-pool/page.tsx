import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import FadeUp from "@/components/motion/FadeUp";
import RevealSection from "@/components/motion/RevealSection";
import { TOOLS_HERO_IMAGE } from "@/components/sections/tools/ToolsHero";
import TalentPoolForm from "@/components/tools/talent-pool/TalentPoolForm";
import ImageHero from "@/components/ui/ImageHero";
import { listTalentPoolPositions } from "@/lib/talent-pool/join";

// Join the Talent Pool: the visitor sends their details and CV and is saved to the talent pool
// (lib/talent-pool/join.ts, through the joinTalentPool Server Action).

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata.pages.join_talent_pool");
  return { title: t("title"), description: t("description") };
}

export default async function JoinTalentPoolPage() {
  const [t, tools, positions] = await Promise.all([
    getTranslations("pages.tools.talent_pool"),
    getTranslations("pages.tools"),
    listTalentPoolPositions(),
  ]);

  return (
    <>
      <ImageHero
        image={TOOLS_HERO_IMAGE}
        imageAlt={tools("hero_image_alt")}
        eyebrow={t("eyebrow")}
        title={t("title")}
        description={t("description")}
      />

      <RevealSection className="section-spacing px-4 sm:px-6">
        <div className="container-site mx-auto max-w-3xl">
          <FadeUp>
            <TalentPoolForm positions={positions} />
          </FadeUp>
        </div>
      </RevealSection>
    </>
  );
}
