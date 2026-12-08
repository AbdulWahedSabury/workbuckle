// Which short sections fit in a sidebar on page 1, and which move to the main column.
// The sidebar cannot continue onto page 2 (it sits beside the main column, which flows on its own),
// so anything that would run past the bottom of page 1 moves under the main sections instead of
// being cut off. Heights are estimates in points, on the safe side.
import type { CvContent } from "@/components/cv-builder/document/content";
import { contactItems, sizesFor } from "@/components/cv-builder/document/sheet-context";
import type { CvDocumentCopy } from "@/lib/cv-builder/copy";
import { joinParts, type CvData } from "@/lib/cv-builder/model";
import { A4, type CvTemplateSpec } from "@/lib/cv-builder/templates";

/** The sections a sidebar can hold, top to bottom. Contact always stays in the sidebar. */
export type SidebarSection = "contact" | "skills" | "languages" | "certificates";

/** About 26 characters fit on a sidebar line at the small size. */
const lineCount = (text: string, perLine = 26): number => Math.max(1, Math.ceil(text.trim().length / perLine));

const sumLines = (items: string[]): number => items.reduce((sum, item) => sum + lineCount(item), 0);

/** Estimated height of each section in the sidebar, or 0 when it has nothing to show. */
const sectionHeights = (
  cv: CvData,
  content: CvContent,
  copy: CvDocumentCopy,
  spec: CvTemplateSpec,
): Record<SidebarSection, number> => {
  const s = sizesFor(spec.compact);
  const line = s.small * 1.45 + 2.5;
  const height = (title: string, lines: number): number =>
    lineCount(title, 20) * (s.caps * 1.45) + 7 + lines * line + s.section;
  const contact = contactItems(cv);
  const certificateLines = content.certificates.reduce(
    (sum, item) => sum + lineCount(item.name) + lineCount(joinParts([item.issuer, item.year])) + 0.4,
    0,
  );

  return {
    contact: contact.length ? height(copy.contact, sumLines(contact)) : 0,
    skills: content.skills.length ? height(copy.skills, sumLines(content.skills)) : 0,
    languages: content.languages.length ? height(copy.languages, content.languages.length * 2.3) : 0,
    certificates: content.certificates.length ? height(copy.certificates, certificateLines) : 0,
  };
};

export const planSidebar = (
  cv: CvData,
  content: CvContent,
  copy: CvDocumentCopy,
  spec: CvTemplateSpec,
): { side: SidebarSection[]; main: SidebarSection[] } => {
  const s = sizesFor(spec.compact);
  const heights = sectionHeights(cv, content, copy, spec);
  const portrait = spec.photo ? s.photo + 18 : 0;
  let room = A4.height - 2 * s.page - portrait - heights.contact;
  const side: SidebarSection[] = ["contact"];
  const main: SidebarSection[] = [];

  for (const key of ["skills", "languages", "certificates"] as const) {
    if (heights[key] === 0) continue;
    if (heights[key] <= room) {
      side.push(key);
      room -= heights[key];
    } else {
      main.push(key);
    }
  }
  return { side, main };
};
