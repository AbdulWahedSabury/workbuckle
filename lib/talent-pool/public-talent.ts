import "server-only";
import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { talentProfileSchema, type TalentProfile } from "@/schemas/TalentProfileSchema";

export const TALENT_PAGE_SIZE = 12;

/** One talent pool card. Deliberately holds no personal or contact field. */
export interface PublicTalent {
  id: string;
  profile: TalentProfile;
  positions: string[];
  /** 0–100 match against the employer's search; only set on search results. */
  match?: number;
}

export interface PublicTalentPage {
  items: PublicTalent[];
  page: number;
  totalPages: number;
}

const where: Prisma.CandidateWhereInput = {
  status: "open",
  talentProfile: { not: Prisma.DbNull },
};

/** Only the id, the profile and position names: names, email, phone and CV links never leave the database. */
export const publicTalentSelect = {
  id: true,
  talentProfile: true,
  positions: { select: { position: { select: { name: true } } } },
} satisfies Prisma.CandidateSelect;

type PublicTalentRow = Prisma.CandidateGetPayload<{ select: typeof publicTalentSelect }>;

/** A card for the row, or null when its stored profile no longer fits the schema. */
export function toPublicTalent(row: PublicTalentRow): PublicTalent | null {
  const parsed = talentProfileSchema.safeParse(row.talentProfile);
  if (!parsed.success) return null;
  return { id: row.id, profile: parsed.data, positions: row.positions.map((p) => p.position.name) };
}

/** `page` clamped to 1..totalPages for `total` items. */
export function pageBounds(page: number, total: number): { current: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(total / TALENT_PAGE_SIZE));
  return { current: Math.min(Math.max(1, page), totalPages), totalPages };
}

/** Open candidates with an anonymised profile, newest first. */
export async function getPublicTalent(page: number): Promise<PublicTalentPage> {
  const { current, totalPages } = pageBounds(page, await prisma.candidate.count({ where }));

  const rows = await prisma.candidate.findMany({
    where,
    orderBy: { talentProfileAt: "desc" },
    skip: (current - 1) * TALENT_PAGE_SIZE,
    take: TALENT_PAGE_SIZE,
    select: publicTalentSelect,
  });

  const items = rows.map(toPublicTalent).filter((talent): talent is PublicTalent => talent !== null);
  return { items, page: current, totalPages };
}
