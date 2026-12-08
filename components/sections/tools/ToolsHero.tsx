import { useTranslations } from "next-intl";
import ImageHero from "@/components/ui/ImageHero";

/** The photo used by the Career & Life Tools pages' heroes. */
export const TOOLS_HERO_IMAGE = "/images/tools/hero.jpg";

/** Full-width image hero for the Career & Life Tools page. */
export default function ToolsHero() {
  const t = useTranslations("pages.tools");

  return (
    <ImageHero
      image={TOOLS_HERO_IMAGE}
      imageAlt={t("hero_image_alt")}
      eyebrow={t("hero_eyebrow")}
      title={t("title")}
      description={t("description")}
    />
  );
}
