import "server-only";
import { ZodError } from "zod";
import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { findCachedProfile, saveCachedProfile } from "@/lib/talent-pool/extraction-cache";
import { scrubContactsDeep } from "@/lib/talent-pool/scrub";
import {
  talentProfileFromModelSchema,
  talentProfileJsonSchema,
  talentProfileSchema,
  type TalentProfile,
} from "@/schemas/TalentProfileSchema";

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const MODEL = process.env.OPENAI_TALENT_MODEL ?? "gpt-4.1-mini";
const TIMEOUT_MS = 60_000;
/** Bump when SYSTEM_PROMPT or the profile schema changes: older cached extractions then count as misses. */
const PROMPT_VERSION = 1;
/** What produced a cached extraction (lib/talent-pool/extraction-cache.ts). */
export const EXTRACTION_VERSION = `${MODEL}@v${PROMPT_VERSION}`;

const SYSTEM_PROMPT = `You turn a CV into an anonymised professional profile for a public recruitment talent pool in Cyprus.

Keep only professional content: target role, summary, skills, work experience, education, languages and certifications.

Remove completely, everywhere (including inside summaries and highlights):
- the person's name, initials, signature or nickname
- email, phone, WhatsApp, Skype, social media handles, websites, LinkedIn or any URL
- home address, postcode, city of residence
- date of birth, age, gender, marital status, children, nationality, religion, health, photo descriptions
- passport, ID, visa, social insurance, driving licence or any other document numbers
- names of referees and their contact details

Write in the third person without pronouns that reveal gender ("Experienced chef with..."), in English, concise and factual. Do not invent anything that is not in the CV. Use null or an empty list when something is missing. headline is the target role or most recent job title. period is free text such as "2019 - 2023".`;

interface ChatCompletionResponse {
  choices?: { message?: { content?: string | null; refusal?: string | null } }[];
}

/** Calls OpenAI with Structured Outputs and returns the validated, scrubbed profile. */
export async function anonymizeCvText(cvText: string): Promise<TalentProfile> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set.");

  const response = await fetch(OPENAI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `CV text:\n"""\n${cvText}\n"""` },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "talent_profile", strict: true, schema: talentProfileJsonSchema },
      },
    }),
  });
  if (!response.ok) throw new Error(`OpenAI returned ${response.status}: ${(await response.text()).slice(0, 300)}`);

  const message = ((await response.json()) as ChatCompletionResponse).choices?.[0]?.message;
  if (!message?.content) throw new Error(`OpenAI returned no profile${message?.refusal ? `: ${message.refusal}` : "."}`);

  const fitted = talentProfileFromModelSchema.parse(scrubContactsDeep(JSON.parse(message.content)));
  return talentProfileSchema.parse(fitted);
}

/** Waits before the 2nd and 3rd attempt when OpenAI fails (error status, timeout, network). */
const RETRY_DELAYS_MS = [2_000, 8_000];

/** A failure another attempt can fix: not a missing key, and not an answer that failed validation. */
function isTransient(error: unknown): boolean {
  return Boolean(process.env.OPENAI_API_KEY) && !(error instanceof ZodError) && !(error instanceof SyntaxError);
}

/** anonymizeCvText, tried up to 3 times so one bad OpenAI response doesn't keep a person off the talent pool. */
async function anonymizeWithRetry(cvText: string): Promise<TalentProfile> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await anonymizeCvText(cvText);
    } catch (error) {
      if (attempt >= RETRY_DELAYS_MS.length || !isTransient(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }
}

/** How a profile was produced: from the cache, by OpenAI, or none (no CV text). */
export type ProfileSource = "cache" | "openai" | "none";

/**
 * The profile for this CV: the cached extraction of the same file when there
 * is one, otherwise a new OpenAI call whose validated result is cached. A CV
 * without a hash (indexed before hashing existed) can't be cached. `fresh`
 * skips the cache lookup, e.g. to redo a bad extraction.
 */
async function profileFor(
  cvText: string,
  fileHash: string | null,
  fresh: boolean
): Promise<{ profile: TalentProfile; source: ProfileSource }> {
  const cached = fileHash && !fresh ? await findCachedProfile(fileHash, EXTRACTION_VERSION) : null;
  if (cached) return { profile: cached, source: "cache" };

  const profile = await anonymizeWithRetry(cvText);
  if (fileHash) await saveCachedProfile(fileHash, EXTRACTION_VERSION, profile);
  return { profile, source: "openai" };
}

/**
 * Builds and stores a candidate's anonymised profile from their extracted CV
 * text, reusing an earlier extraction of the same file. A candidate without CV
 * text gets a null profile. Skipped if the CV changed while this ran (that
 * change schedules its own run).
 */
export async function generateTalentProfile(
  candidateId: string,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<ProfileSource | null> {
  const person = await prisma.candidate.findUnique({
    where: { id: candidateId },
    select: { cvText: true, cvHash: true },
  });
  if (!person) return null;

  const result = person.cvText ? await profileFor(person.cvText, person.cvHash, fresh) : null;
  await prisma.candidate.updateMany({
    where: { id: candidateId, cvText: person.cvText, cvHash: person.cvHash },
    data: { talentProfile: result?.profile ?? Prisma.DbNull, talentProfileAt: new Date() },
  });
  return result?.source ?? "none";
}
