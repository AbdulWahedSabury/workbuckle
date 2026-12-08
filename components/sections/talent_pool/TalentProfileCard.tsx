import type { JSX } from "react";
import { useTranslations } from "next-intl";
import MatchBadge from "@/components/admin/jobs/MatchBadge";
import type { PublicTalent } from "@/lib/talent-pool/public-talent";
import { cn } from "@/lib/utils";
import { EducationList, ExperienceList, LanguagesLine, ProfileSection, ProfileTags } from "./ProfileParts";
import ShowPersonalInfoButton from "./ShowPersonalInfoButton";
import TalentProfileDialog from "./TalentProfileDialog";

const MAX_TAGS = 10;

/** Headline and years of experience: the compact card and the dialog header. */
function ProfileHeader({ talent, as: Heading }: { talent: PublicTalent; as: "h2" | "h3" }): JSX.Element {
  const t = useTranslations("pages.talent_pool");
  const { headline, yearsOfExperience } = talent.profile;
  const { match } = talent;

  return (
    <header className={cn("flex items-start justify-between gap-4", Heading === "h2" && "pr-10")}>
      <div className="min-w-0">
        <Heading className="text-xl font-semibold tracking-tight text-ink">{headline}</Heading>
        {yearsOfExperience !== null && (
          <p className="mt-1 text-sm font-medium text-primary-dark">
            {t("years_experience", { count: yearsOfExperience })}
          </p>
        )}
      </div>
      {match !== undefined && (
        <MatchBadge match={match} size={52} label={t("match.badge_label", { match })} title={t("match.badge_title")} />
      )}
    </header>
  );
}

/**
 * One anonymised CV. The grid shows only the headline and years of experience;
 * clicking opens the full profile (summary, skills, experience, education, languages). No personal data.
 */
export default function TalentProfileCard({ talent }: { talent: PublicTalent }): JSX.Element {
  const t = useTranslations("pages.talent_pool");
  const { profile } = talent;
  const tags = [...new Set([...talent.positions, ...profile.skills])].slice(0, MAX_TAGS);

  return (
    <TalentProfileDialog
      title={profile.headline}
      labels={{ open: t("view_profile"), close: t("close_profile") }}
      summary={<ProfileHeader talent={talent} as="h3" />}
    >
      <ProfileHeader talent={talent} as="h2" />

      {profile.summary && <p className="text-base leading-relaxed text-pretty text-gray-2">{profile.summary}</p>}
      <ProfileTags tags={tags} />

      {profile.experience.length > 0 && (
        <ProfileSection title={t("experience")}>
          <ExperienceList jobs={profile.experience} />
        </ProfileSection>
      )}
      {profile.education.length > 0 && (
        <ProfileSection title={t("education")}>
          <EducationList items={profile.education} />
        </ProfileSection>
      )}
      {profile.languages.length > 0 && (
        <ProfileSection title={t("languages")}>
          <LanguagesLine languages={profile.languages} />
        </ProfileSection>
      )}

      <div className="pt-2">
        <ShowPersonalInfoButton candidateId={talent.id} />
      </div>
    </TalentProfileDialog>
  );
}
