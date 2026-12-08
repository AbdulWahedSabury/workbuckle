// The CV's sections, each left out when it has nothing to show.
// - MainBody: profile, experience and education, then the short sections it is given.
// - SideSection: one short section as it looks in a sidebar (lines, stacked languages).
import type { JSX } from "react";
import type { CvContent } from "@/components/cv-builder/document/content";
import { Entry } from "@/components/cv-builder/document/Entry";
import { CertificateList, LanguageList, LineList } from "@/components/cv-builder/document/lists";
import { Section } from "@/components/cv-builder/document/Section";
import { contactItems, type Ctx, type Tone } from "@/components/cv-builder/document/sheet-context";
import type { SidebarSection } from "@/components/cv-builder/document/sidebar-plan";
import { dateRange, joinParts, toBullets, type CvData } from "@/lib/cv-builder/model";

type ShortSection = Exclude<SidebarSection, "contact">;

type BodyProps = { ctx: Ctx; content: CvContent; tone: Tone };

const ExperienceSection = ({ ctx, content, tone }: BodyProps): JSX.Element | null =>
  content.jobs.length === 0 ? null : (
    <Section ctx={ctx} title={ctx.copy.experience} tone={tone}>
      {content.jobs.map((job) => (
        <Entry
          key={job.id}
          ctx={ctx}
          tone={tone}
          title={job.role.trim() || job.employer.trim()}
          place={joinParts([job.role.trim() ? job.employer : "", job.city])}
          dates={dateRange(job.start, job.end, job.current, ctx.copy.present)}
          bullets={toBullets(job.description)}
        />
      ))}
    </Section>
  );

const EducationSection = ({ ctx, content, tone }: BodyProps): JSX.Element | null =>
  content.schools.length === 0 ? null : (
    <Section ctx={ctx} title={ctx.copy.education} tone={tone}>
      {content.schools.map((school) => (
        <Entry
          key={school.id}
          ctx={ctx}
          tone={tone}
          title={school.qualification.trim() || school.school.trim()}
          place={joinParts([school.qualification.trim() ? school.school : "", school.city])}
          dates={dateRange(school.start, school.end, false, ctx.copy.present)}
          bullets={toBullets(school.description)}
        />
      ))}
    </Section>
  );

/** A short section in the main column: skills on one line, languages in a row. */
const MainShortSection = ({ ctx, content, tone, section }: BodyProps & { section: ShortSection }): JSX.Element | null => {
  const { Text } = ctx.ui;
  if (section === "skills") {
    return content.skills.length === 0 ? null : (
      <Section ctx={ctx} title={ctx.copy.skills} tone={tone}>
        <Text>{content.skills.join("   ·   ")}</Text>
      </Section>
    );
  }
  if (section === "languages") {
    return content.languages.length === 0 ? null : (
      <Section ctx={ctx} title={ctx.copy.languages} tone={tone}>
        <LanguageList ctx={ctx} items={content.languages} tone={tone} stacked={false} />
      </Section>
    );
  }
  return content.certificates.length === 0 ? null : (
    <Section ctx={ctx} title={ctx.copy.certificates} tone={tone}>
      <CertificateList ctx={ctx} items={content.certificates} tone={tone} />
    </Section>
  );
};

export const MAIN_SHORT_SECTIONS: ShortSection[] = ["certificates", "skills", "languages"];

/** Profile, experience, education, then `extra` short sections in the order given. */
export const MainBody = ({ extra, ...props }: BodyProps & { extra: SidebarSection[] }): JSX.Element => {
  const { Text } = props.ctx.ui;
  return (
    <>
      {props.content.summary && (
        <Section ctx={props.ctx} title={props.ctx.copy.profile} tone={props.tone}>
          <Text>{props.content.summary}</Text>
        </Section>
      )}
      <ExperienceSection {...props} />
      <EducationSection {...props} />
      {extra.map((section) =>
        section === "contact" ? null : <MainShortSection key={section} {...props} section={section} />,
      )}
    </>
  );
};

/** One section in a sidebar. The planner only places sections that have content. */
export const SideSection = ({
  section,
  cv,
  ...props
}: BodyProps & { section: SidebarSection; cv: CvData }): JSX.Element | null => {
  const { ctx, content, tone } = props;
  const { copy } = ctx;
  switch (section) {
    case "contact": {
      const contact = contactItems(cv);
      return contact.length === 0 ? null : (
        <Section ctx={ctx} title={copy.contact} tone={tone}>
          <LineList ctx={ctx} items={contact} tone={tone} />
        </Section>
      );
    }
    case "skills":
      return (
        <Section ctx={ctx} title={copy.skills} tone={tone}>
          <LineList ctx={ctx} items={content.skills} tone={tone} />
        </Section>
      );
    case "languages":
      return (
        <Section ctx={ctx} title={copy.languages} tone={tone}>
          <LanguageList ctx={ctx} items={content.languages} tone={tone} stacked />
        </Section>
      );
    case "certificates":
      return (
        <Section ctx={ctx} title={copy.certificates} tone={tone}>
          <CertificateList ctx={ctx} items={content.certificates} tone={tone} />
        </Section>
      );
  }
};
