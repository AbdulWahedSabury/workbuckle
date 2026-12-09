import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import FadeUp from "@/components/motion/FadeUp";
import RevealSection from "@/components/motion/RevealSection";
import { TOOLS_HERO_IMAGE } from "@/components/sections/tools/ToolsHero";
import JobMatchingTool from "@/components/tools/job-matching/JobMatchingTool";
import ImageHero from "@/components/ui/ImageHero";

// Job Matching: the visitor sends their details and CV, joins the talent pool and sees the open
// jobs closest to their CV (lib/matching/public-match.ts, through the matchJobs Server Action).

// The Server Action reads the CV and calls the embedding model while the visitor waits.
export const maxDuration = 60;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata.pages.job_matching");
  return { title: t("title"), description: t("description") };
}

export default async function JobMatchingPage() {
  const [t, tools] = await Promise.all([getTranslations("pages.job_matching"), getTranslations("pages.tools")]);

  return (
    <>
      <ImageHero
        image={TOOLS_HERO_IMAGE}
        imageAlt={tools("hero_image_alt")}
        eyebrow={t("hero_eyebrow")}
        title={t("title")}
        description={t("description")}
      />

      <RevealSection className="section-spacing px-4 sm:px-6">
        <div className="container-site mx-auto max-w-3xl">
          <FadeUp>
            <JobMatchingTool />
          </FadeUp>
        </div>
      </RevealSection>
    </>
  );
}
