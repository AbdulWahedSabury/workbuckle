// Fake people for the public talent pool on a local database: one per field
// (healthcare, trades, IT, marketing, legal, logistics...), each with a full
// sample CV stored as cv_text and as a ready anonymised talent profile, so no
// OpenAI extraction is needed. Each CV is embedded (one small OpenAI embeddings
// call per person) so the talent pool search ranks them too. A second set of
// people (./fake-applicant-data.ts) applies to the jobs already in the database,
// matched by title, so job pages show applicants.
// Usage (with the local DATABASE_URL=... DIRECT_URL=... prefix):
//   pnpm seed:talent            add or refresh the fake talent
//   pnpm seed:talent --clean    remove it again (with their applications)
//
// Local databases only (see ./local-db.ts). No CV files are uploaded, since the
// storage in .env is production, so "Open CV" doesn't work for these people.
// Fixed ids (5eed0000-...-0b... talent, -0c... applicants) make re-runs update
// the same rows and --clean remove only those.
import 'dotenv/config';
import { prisma } from '@/lib/prisma';
import { embedText } from '@/lib/matching/embed';
import { toVectorLiteral } from '@/lib/matching/vector';
import type { TalentProfile } from '@/schemas/TalentProfileSchema';
import { talentProfileSchema } from '@/schemas/TalentProfileSchema';
import { FAKE_APPLICANTS, type FakeApplicant } from './fake-applicant-data';
import { FAKE_TALENT, type FakeTalent } from './fake-talent-data';
import { requireLocalDatabase } from './local-db';

const SLUG_PREFIX = 'fake-talent-';
const KIND = { talent: '0b', applicant: '0c' } as const;
type Kind = keyof typeof KIND;
const fakeId = (kind: Kind, n: number): string => `5eed0000-0000-4000-8000-${KIND[kind]}${String(n).padStart(10, '0')}`;
const allIds = (): string[] => [
  ...FAKE_TALENT.map((_, i) => fakeId('talent', i + 1)),
  ...FAKE_APPLICANTS.map((_, i) => fakeId('applicant', i + 1)),
];

/** The profile as plain CV text, the way an extracted CV file would read. */
function cvText(p: FakeTalent): string {
  const { profile: cv } = p;
  const lines = [`${p.first} ${p.last}`, cv.headline, '', 'PROFILE', cv.summary, '', 'SKILLS', cv.skills.join(', '), '', 'EXPERIENCE'];
  for (const job of cv.experience) {
    lines.push([job.title, job.employer, job.location, job.period].filter(Boolean).join(' | '));
    lines.push(...job.highlights.map((h) => `- ${h}`));
  }
  lines.push('', 'EDUCATION', ...cv.education.map((e) => [e.qualification, e.institution, e.period].filter(Boolean).join(' | ')));
  lines.push('', 'LANGUAGES', cv.languages.map((l) => (l.level ? `${l.language} (${l.level})` : l.language)).join(', '));
  if (cv.certifications.length) lines.push('', 'CERTIFICATIONS', ...cv.certifications.map((c) => `- ${c}`));
  return lines.join('\n');
}

/** The position for this person's role, created once under a fake- slug. */
async function positionId(name: string): Promise<string> {
  const slug = `${SLUG_PREFIX}${name.toLowerCase().replace(/\W+/g, '-')}`;
  const position = await prisma.position.upsert({ where: { slug }, create: { name, slug }, update: { name }, select: { id: true } });
  return position.id;
}

/** Creates or refreshes the person, their position, profile and CV vector. Returns their id. */
async function seedPerson(p: FakeTalent, kind: Kind, i: number): Promise<string> {
  const id = fakeId(kind, i + 1);
  const profile: TalentProfile = talentProfileSchema.parse(p.profile);
  const person = {
    firstName: p.first,
    lastName: p.last,
    phone: `+357 96 ${kind === 'talent' ? 2 : 3}${String(i).padStart(5, '0')}`,
    cvUrl: `https://fake-cv.invalid/${id}.pdf`,
    cvPath: `fake-cv/${id}.pdf`,
    status: 'open',
    talentProfile: profile,
    // Staggered so the newest-first list keeps a stable order.
    talentProfileAt: new Date(Date.now() - i * 60_000),
  };
  const email = `${p.first}.${p.last}@fake-talent.test`.toLowerCase();
  await prisma.candidate.upsert({ where: { id }, create: { id, email, ...person }, update: person });

  const position = await positionId(p.position);
  await prisma.candidatePosition.upsert({
    where: { candidateId_positionId: { candidateId: id, positionId: position } },
    create: { candidateId: id, positionId: position },
    update: {},
  });

  const text = cvText(p);
  const vector = await embedText(text);
  if (!vector) throw new Error(`No embedding for ${p.first} ${p.last}.`);
  await prisma.$executeRaw`
    UPDATE "candidates"
    SET "cv_text" = ${text}, "embedding" = ${toVectorLiteral(vector)}::vector, "embedded_at" = now()
    WHERE "id" = ${id}::uuid`;
  return id;
}

/** Published-or-not jobs in this database by lower-cased title. */
async function jobsByTitle(): Promise<Map<string, string>> {
  const jobs = await prisma.job.findMany({ select: { id: true, title: true } });
  return new Map(jobs.map((j) => [j.title.trim().toLowerCase(), j.id]));
}

/** An application from this person to their job, unless they already have one. */
async function apply(candidateId: string, jobId: string, a: FakeApplicant): Promise<boolean> {
  const existing = await prisma.jobApplication.findUnique({ where: { candidateId_jobId: { candidateId, jobId } } });
  if (existing) return false;
  await prisma.jobApplication.create({
    data: {
      candidateId,
      jobId,
      status: a.status,
      cvUrl: `https://fake-cv.invalid/${candidateId}.pdf`,
      cvPath: `fake-cv/${candidateId}.pdf`,
      coverLetter: `I would like to apply for the ${a.job} role. ${a.profile.summary}`,
      events: { create: { field: 'status', toValue: a.status, note: 'Fake test data' } },
    },
  });
  return true;
}

async function seedApplicants(): Promise<void> {
  const jobs = await jobsByTitle();
  let created = 0;
  for (const [i, a] of FAKE_APPLICANTS.entries()) {
    const id = await seedPerson(a, 'applicant', i);
    const jobId = jobs.get(a.job.toLowerCase());
    if (!jobId) {
      console.log(`  ${a.first} ${a.last}: no job titled "${a.job}", added to the talent pool only`);
      continue;
    }
    if (await apply(id, jobId, a)) created += 1;
  }
  console.log(`  ${FAKE_APPLICANTS.length} applicants, ${created} new applications`);
}

async function clean(host: string): Promise<void> {
  const people = await prisma.candidate.deleteMany({ where: { id: { in: allIds() } } });
  const positions = await prisma.position.deleteMany({
    where: { slug: { startsWith: SLUG_PREFIX }, jobs: { none: {} }, candidates: { none: {} } },
  });
  console.log(`Removed ${people.count} fake people (and their applications) and ${positions.count} positions from ${host}.`);
}

async function main(): Promise<void> {
  const host = requireLocalDatabase();
  if (process.argv.includes('--clean')) return clean(host);
  console.log(`Adding ${FAKE_TALENT.length} fake talent and ${FAKE_APPLICANTS.length} applicants to ${host}...`);
  for (const [i, p] of FAKE_TALENT.entries()) await seedPerson(p, 'talent', i);
  console.log(`  ${FAKE_TALENT.length} talent profiles`);
  await seedApplicants();
  console.log('Done. Open /talent-pool, or a job in the admin panel to see its applicants.');
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
