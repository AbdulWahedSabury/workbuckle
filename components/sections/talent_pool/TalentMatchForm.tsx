import type { JSX } from "react";
import Form from "next/form";
import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { MAX_TALENT_QUERY_LENGTH } from "@/schemas/TalentMatchSchema";

/**
 * "Who are you hiring?" box bound to `?q=`. A GET form: submitting navigates to
 * the same page with the new search (and page 1), so it works without JavaScript.
 */
export default function TalentMatchForm({ query }: { query: string | null }): JSX.Element {
  const t = useTranslations("pages.talent_pool.match");

  return (
    <div className="mx-auto mb-10 max-w-3xl">
      <Form
        action=""
        scroll={false}
        role="search"
        className="flex flex-col gap-2 rounded-2xl border border-ink/10 bg-white p-2 shadow-sm transition-colors focus-within:border-primary/60 sm:flex-row sm:items-center sm:rounded-full"
      >
        <label className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 sm:px-4">
          <Search aria-hidden="true" className="size-5 flex-none text-ink/40" />
          <span className="sr-only">{t("label")}</span>
          <input
            key={query ?? ""}
            type="search"
            name="q"
            defaultValue={query ?? ""}
            minLength={3}
            maxLength={MAX_TALENT_QUERY_LENGTH}
            autoComplete="off"
            placeholder={t("placeholder")}
            className="w-full min-w-0 bg-transparent text-base text-ink outline-none placeholder:text-ink/40"
          />
        </label>
        <Button type="submit" size="lg" className="rounded-full font-semibold">
          {t("submit")}
        </Button>
      </Form>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center text-sm text-gray-2">
        <p>{query ? t("results_for", { query }) : t("hint")}</p>
        {query && (
          <Link
            href={{ pathname: "/talent-pool", hash: "talent" }}
            scroll={false}
            className="inline-flex items-center gap-1 font-semibold text-primary-dark hover:underline"
          >
            <X aria-hidden="true" className="size-4" />
            {t("clear")}
          </Link>
        )}
      </div>
    </div>
  );
}
