import type { LucideIcon } from "lucide-react";
import { FileText, Sparkles, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import FadeUp from "@/components/motion/FadeUp";
import RevealSection from "@/components/motion/RevealSection";
import CtaButton from "@/components/ui/CtaButton";
import SectionHeader from "@/components/ui/SectionHeader";
import { CV_BUILDER_HREFS } from "@/lib/cv-builder/routes";

interface Tool {
  /** Key under pages.tools.items in lang/*.json. */
  key: "job_matching" | "cv_builder" | "talent_pool";
  icon: LucideIcon;
  /** Where the tool lives. Tools without one show "Coming soon"; tools with one need items.<key>.cta. */
  href?: string;
}

const TOOLS: Tool[] = [
  { key: "job_matching", icon: Sparkles, href: "/tools/job-matching" },
  { key: "cv_builder", icon: FileText, href: CV_BUILDER_HREFS.start },
  { key: "talent_pool", icon: UserPlus, href: "/tools/join-talent-pool" },
];

/** Grid of the tools offered on the Career Tools page. */
export default function ToolsList() {
  const t = useTranslations("pages.tools");

  return (
    <RevealSection className="section-spacing">
      <div className="container-site">
        <SectionHeader
          eyebrow={t("list_eyebrow")}
          title={t("list_title")}
          description={t("list_description")}
          align="center"
        />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {TOOLS.map(({ key, icon: Icon, href }) => (
            <FadeUp key={key}>
              <article className="flex h-full flex-col rounded-card border border-ink/10 bg-white p-6 shadow-sm sm:p-8">
                <div className="mb-6 flex items-center justify-between gap-4">
                  <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary-dark">
                    <Icon className="size-6" aria-hidden="true" />
                  </span>
                  {!href && (
                    <span className="rounded-full bg-ink/5 px-3 py-1 text-xs font-semibold tracking-wider text-ink/70 uppercase">
                      {t("coming_soon")}
                    </span>
                  )}
                </div>
                <h3 className="mb-3 text-2xl font-semibold tracking-tight text-ink">
                  {t(`items.${key}.title`)}
                </h3>
                <p className="flex-1 text-base leading-relaxed text-pretty text-gray-2">
                  {t(`items.${key}.description`)}
                </p>
                {href && (
                  <CtaButton href={href} className="mt-6 self-start">
                    {t(`items.${key}.cta`)}
                  </CtaButton>
                )}
              </article>
            </FadeUp>
          ))}
        </div>
      </div>
    </RevealSection>
  );
}
