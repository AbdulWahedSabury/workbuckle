import type { JSX, ReactNode } from "react";
import type { TalentProfile } from "@/schemas/TalentProfileSchema";

/** A titled block inside a talent profile card. */
export function ProfileSection({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="border-t border-ink/10 pt-4">
      <h4 className="mb-2 text-xs font-semibold tracking-wider text-ink/60 uppercase">{title}</h4>
      {children}
    </section>
  );
}

/** Brand-tinted chips, e.g. positions and skills. */
export function ProfileTags({ tags }: { tags: string[] }): JSX.Element | null {
  if (tags.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {tags.map((tag) => (
        <li key={tag} className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary-dark">
          {tag}
        </li>
      ))}
    </ul>
  );
}

/** Job titles with employer, location and period on the line below. */
export function ExperienceList({ jobs }: { jobs: TalentProfile["experience"] }): JSX.Element {
  return (
    <ul className="space-y-3">
      {jobs.map((job, i) => (
        <li key={`${job.title}-${i}`}>
          <p className="font-medium text-ink">{job.title}</p>
          <p className="text-sm text-gray-2">{[job.employer, job.location, job.period].filter(Boolean).join(" · ")}</p>
        </li>
      ))}
    </ul>
  );
}

/** Qualifications with their institution. */
export function EducationList({ items }: { items: TalentProfile["education"] }): JSX.Element {
  return (
    <ul className="space-y-1 text-sm text-gray-2">
      {items.map((edu, i) => (
        <li key={`${edu.qualification}-${i}`}>
          <span className="font-medium text-ink">{edu.qualification}</span>
          {edu.institution && `, ${edu.institution}`}
        </li>
      ))}
    </ul>
  );
}

/** "English (advanced), Greek (basic)". */
export function LanguagesLine({ languages }: { languages: TalentProfile["languages"] }): JSX.Element {
  return (
    <p className="text-sm text-gray-2">
      {languages.map((l) => (l.level ? `${l.language} (${l.level})` : l.language)).join(", ")}
    </p>
  );
}
