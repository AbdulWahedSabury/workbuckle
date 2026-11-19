import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TemplatePicker } from "@/components/cv-builder/start/TemplatePicker";
import { loadCvBuilder } from "@/lib/cv-builder/get-copy";

// CV Builder template picker: every template with a live thumbnail. Reached from "Start fresh" and
// "Change template"; choosing one opens the editor. A step of the tool, so kept out of search.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata.pages.cv_builder_templates");
  return { title: t("title"), description: t("description"), robots: { index: false } };
}

export default async function CvTemplatesPage() {
  const { copy } = await loadCvBuilder();
  const { templates } = copy;

  return (
    <section className="section-spacing">
      <div className="container-site">
        <div className="mb-10 max-w-2xl">
          <span className="inline-flex items-center rounded-full bg-primary/10 px-4 py-1.5 text-xs font-semibold tracking-wider text-primary-dark uppercase sm:text-sm">
            {templates.eyebrow}
          </span>
          <h1 className="mt-4 text-4xl tracking-tight text-balance text-ink sm:text-5xl">{templates.title}</h1>
          <p className="mt-4 max-w-[68ch] font-body text-base text-gray-2 sm:text-lg">{templates.lead}</p>
        </div>
        <TemplatePicker copy={copy} />
      </div>
    </section>
  );
}
