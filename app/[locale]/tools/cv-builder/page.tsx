import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import FadeUp from "@/components/motion/FadeUp";
import RevealSection from "@/components/motion/RevealSection";
import { CvStartOptions } from "@/components/cv-builder/start/CvStartOptions";
import { TOOLS_HERO_IMAGE } from "@/components/sections/tools/ToolsHero";
import ImageHero from "@/components/ui/ImageHero";
import SectionHeading from "@/components/ui/SectionHeading";
import { loadCvBuilder } from "@/lib/cv-builder/get-copy";

// CV Builder start page: the hero, the two ways in (a new CV, or the one saved in this browser)
// and the three steps. The flow continues at /tools/cv-builder/templates and /edit, and ends with
// a PDF made in the visitor's browser.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata.pages.cv_builder");
  return { title: t("title"), description: t("description") };
}

export default async function CvBuilderPage() {
  const [{ copy }, t] = await Promise.all([loadCvBuilder(), getTranslations("pages.tools")]);
  const { start } = copy;

  return (
    <>
      <ImageHero
        image={TOOLS_HERO_IMAGE}
        imageAlt={t("hero_image_alt")}
        eyebrow={start.eyebrow}
        title={start.title}
        description={start.text}
      />

      <RevealSection className="section-spacing">
        <div className="container-site">
          <SectionHeading>{start.optionsTitle}</SectionHeading>
          <FadeUp>
            <CvStartOptions copy={start} />
          </FadeUp>
        </div>
      </RevealSection>

      <RevealSection className="section-spacing bg-gray-3">
        <div className="container-site">
          <SectionHeading>{start.stepsTitle}</SectionHeading>
          <FadeUp>
            <ol className="grid gap-4 md:grid-cols-3">
              {start.steps.map(({ title, text }, index) => (
                <li key={title} className="rounded-sm-card border border-ink/10 bg-white p-6">
                  <h3 className="flex items-center gap-3 font-heading text-xl font-semibold text-ink">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-base text-on-primary">
                      {index + 1}
                    </span>
                    {title}
                  </h3>
                  <p className="mt-3 font-body text-base text-gray-2">{text}</p>
                </li>
              ))}
            </ol>
          </FadeUp>
        </div>
      </RevealSection>
    </>
  );
}
