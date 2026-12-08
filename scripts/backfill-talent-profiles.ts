// Builds the anonymised talent pool profile for candidates whose CV text is
// extracted but who have no profile yet. The same CV file (same SHA-256) is
// sent to OpenAI only once; later copies reuse the cached extraction. Run
// embeddings:backfill first for CVs that were never read (it also sets the hash).
// Usage: npm run talent:backfill                 only candidates without a profile
//        npm run talent:backfill -- --force      every candidate, cache still used
//        npm run talent:backfill -- --force --fresh  every candidate, OpenAI called again
// A database that isn't on this machine (production) also needs --yes.
import 'dotenv/config';
import { prisma } from '@/lib/prisma';
import { generateTalentProfile, type ProfileSource } from '@/lib/talent-pool/anonymize';
import { requireConfirmedDatabase } from './local-db';

const force = process.argv.includes('--force');
const fresh = process.argv.includes('--fresh');

async function main() {
  requireConfirmedDatabase();

  const people = await prisma.candidate.findMany({
    where: { cvText: { not: null }, ...(force ? {} : { talentProfileAt: null }) },
    select: { id: true },
  });
  console.log(`Generating ${people.length} talent profiles${force ? ' (all, --force)' : ''}${fresh ? ' without the cache' : ''}.`);

  const counts: Record<ProfileSource | 'failed', number> = { cache: 0, openai: 0, none: 0, failed: 0 };
  for (const [i, { id }] of people.entries()) {
    try {
      const source = await generateTalentProfile(id, { fresh });
      if (source) counts[source] += 1;
    } catch (error) {
      counts.failed += 1;
      console.error(`  candidate ${id} failed:`, error instanceof Error ? error.message : error);
    }
    if ((i + 1) % 10 === 0 || i + 1 === people.length) console.log(`  ${i + 1}/${people.length}`);
  }

  console.log(
    `Done. ${counts.openai} from OpenAI, ${counts.cache} reused from cache, ${counts.none} without CV text, ${counts.failed} failed.`
  );
  if (counts.failed > 0) process.exitCode = 1;
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
