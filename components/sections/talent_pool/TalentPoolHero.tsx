import type { JSX } from "react";
import { useTranslations } from "next-intl";
import ImageHero from "@/components/ui/ImageHero";

/** The photo used by the Talent Pool page hero. */
export const TALENT_POOL_HERO_IMAGE = "/images/talent/hero.jpg";

/** Full-width image hero for the Talent Pool page. */
export default function TalentPoolHero(): JSX.Element {
  const t = useTranslations("pages.talent_pool");

  return (
    <ImageHero
      image={TALENT_POOL_HERO_IMAGE}
      imageAlt={t("hero_image_alt")}
      eyebrow={t("hero_eyebrow")}
      title={t("title")}
      description={t("description")}
    />
  );
}
