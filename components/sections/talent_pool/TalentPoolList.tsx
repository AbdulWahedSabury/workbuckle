import type { JSX } from "react";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import FadeUp from "@/components/motion/FadeUp";
import RevealSection from "@/components/motion/RevealSection";
import Pagination from "@/components/ui/Pagination";
import SectionHeader from "@/components/ui/SectionHeader";
import { matchTalent } from "@/lib/talent-pool/match-talent";
import { getPublicTalent, type PublicTalentPage } from "@/lib/talent-pool/public-talent";
import TalentMatchForm from "./TalentMatchForm";
import RefreshWhilePending from "./RefreshWhilePending";
import TalentProfileCard from "./TalentProfileCard";

type Notice = "rate_limited" | "failed" | "pending" | null;

/**
 * Ranked by the employer's search when there is one; otherwise newest first.
 * If the search can't run (rate limit, OpenAI down) the plain list shows with a notice.
 */
async function loadTalent(page: number, query: string | null): Promise<{ data: PublicTalentPage; notice: Notice }> {
  if (!query) return { data: await getPublicTalent(page), notice: null };
  const matched = await matchTalent(query, page, await headers());
  if (matched.status === "ok") return { data: matched.result, notice: null };
  if (matched.status === "pending") return { data: await getPublicTalent(page), notice: "pending" };
  return { data: await getPublicTalent(page), notice: matched.status };
}

/** Grid of anonymised CVs from the open talent pool, paged with ?page= and searched with ?q=. */
export default async function TalentPoolList({ page, query }: { page: number; query: string | null }): Promise<JSX.Element> {
  const [t, { data, notice }] = await Promise.all([getTranslations("pages.talent_pool"), loadTalent(page, query)]);
  const { items, page: current, totalPages } = data;
  const searched = query !== null && notice === null;

  return (
    <RevealSection id="talent" className="section-spacing">
      <div className="container-site">
        <SectionHeader eyebrow={t("list_eyebrow")} title={t("list_title")} description={t("list_description")} align="center" />
        <TalentMatchForm query={query} />
        <RefreshWhilePending pending={notice === "pending"} />

        {notice && (
          <p role="status" className="mb-8 text-center text-sm font-medium text-primary-dark">
            {t(`match.${notice}`)}
          </p>
        )}

        {items.length === 0 ? (
          <p className="text-center text-gray-2">{searched ? t("match.no_results") : t("empty")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-8">
            {items.map((talent) => (
              <FadeUp key={talent.id}>
                <TalentProfileCard talent={talent} />
              </FadeUp>
            ))}
          </div>
        )}

        <Pagination
          page={current}
          pageCount={totalPages}
          hrefForPage={(p) => ({ pathname: "/talent-pool", query: query ? { q: query, page: p } : { page: p } })}
          labels={{
            label: t("pagination.label"),
            previous: t("pagination.previous"),
            next: t("pagination.next"),
            page: (p) => t("pagination.page", { page: p }),
            pageOf: (p, count) => t("pagination.page_of", { page: p, count }),
          }}
        />
      </div>
    </RevealSection>
  );
}
