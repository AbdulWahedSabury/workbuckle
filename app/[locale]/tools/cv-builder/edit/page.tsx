import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CvEditor } from "@/components/cv-builder/editor/CvEditor";
import { loadCvBuilder } from "@/lib/cv-builder/get-copy";

// CV Builder editor: the six steps with the live preview, ending with the PDF download. Everything
// happens in the visitor's browser. A step of the tool, so kept out of search.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata.pages.cv_builder_edit");
  return { title: t("title"), description: t("description"), robots: { index: false } };
}

export default async function CvEditPage() {
  const { copy, locale } = await loadCvBuilder();

  return (
    <section className="py-10 lg:py-14">
      <div className="container-site">
        <CvEditor copy={copy} locale={locale} />
      </div>
    </section>
  );
}
