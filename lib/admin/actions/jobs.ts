'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { CACHE_TAGS, revalidatePublicJobPages } from '@/lib/public-cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin/auth';
import { setFlash } from '@/lib/admin/flash-server';
import type { ActionState, DeleteResult } from '@/lib/admin/action-state';
import { FIX_FIELDS_MESSAGE, formValues, isNotFound } from '@/lib/admin/form';
import { parseTranslations, type ParsedTranslations } from '@/lib/admin/translations';
import { cvObjectPath } from '@/lib/cv-storage';
import { removeCvsIfUnused } from '@/lib/admin/cv-files';
import { givePositionToApplicants } from '@/lib/admin/positions';
import { sanitizeRichText } from '@/lib/rich-text';
import { isUuid } from '@/lib/utils';
import {
  isBlankRichText,
  JOB_RICH_TEXT_FIELDS,
  jobSchema,
  jobTranslationSchema,
  newJobSchema,
} from '@/schemas/AdminSchemas';
import type { z } from 'zod';

const LIST_PATH = '/admin/jobs';

type JobInput = z.infer<typeof jobSchema>;
type JobTranslations = ParsedTranslations<z.infer<typeof jobTranslationSchema>>;

/** The job list, the dashboard counts and the campaigns' job counts. */
function revalidateJobs() {
  revalidatePath(LIST_PATH);
  revalidatePath('/admin');
  revalidatePath('/admin/campaigns');
  // Publishing, closing or recategorising a job changes the public filters' counts.
  updateTag(CACHE_TAGS.jobCatalog);
  revalidatePublicJobPages();
}

/** New jobs must have a structured salary; edits may keep relying on the legacy text. */
function parse(formData: FormData, schema: typeof jobSchema | typeof newJobSchema) {
  const values = formValues(formData);
  // Sanitize before validating, so markup that's stripped (e.g. a lone
  // <script>) can't satisfy the "required" check.
  const input: Record<string, string> = { ...values };
  for (const field of JOB_RICH_TEXT_FIELDS) {
    input[field] = sanitizeRichText(values[field] ?? '');
  }
  return {
    values,
    result: schema.safeParse(input),
    translations: parseTranslations(jobTranslationSchema, values, normalizeTranslation),
  };
}

/** Translated rich text is sanitized like the English fields; an empty editor counts as blank. */
function normalizeTranslation(field: string, value: string): string {
  if (!(JOB_RICH_TEXT_FIELDS as readonly string[]).includes(field)) return value;
  const html = sanitizeRichText(value);
  return isBlankRichText(html) ? '' : html;
}

/** Field errors from the English fields and the translated ones, in one response. */
function invalidForm(
  values: Record<string, string>,
  result: z.SafeParseReturnType<unknown, JobInput>,
  translations: JobTranslations
): ActionState {
  return {
    message: FIX_FIELDS_MESSAGE,
    errors: {
      ...(result.success ? {} : (result.error.flatten().fieldErrors as ActionState['errors'])),
      ...(translations.success ? {} : translations.errors),
    },
    values,
  };
}

/** The selects can go stale (another admin deleted a city, …); flag the field instead of a FK error. */
async function missingRelations(data: JobInput): Promise<ActionState['errors']> {
  const [client, city, jobType, category, position, campaign] = await Promise.all([
    prisma.client.count({ where: { id: data.clientId } }),
    prisma.city.count({ where: { id: data.cityId } }),
    prisma.jobType.count({ where: { id: data.jobTypeId } }),
    prisma.jobCategory.count({ where: { id: data.jobCategoryId } }),
    prisma.position.count({ where: { id: data.positionId } }),
    data.campaignId ? prisma.campaign.count({ where: { id: data.campaignId } }) : 1,
  ]);
  const errors: NonNullable<ActionState['errors']> = {};
  if (!client) errors.clientId = ['This client no longer exists.'];
  if (!city) errors.cityId = ['This city no longer exists.'];
  if (!jobType) errors.jobTypeId = ['This job type no longer exists.'];
  if (!category) errors.jobCategoryId = ['This category no longer exists.'];
  if (!position) errors.positionId = ['This position no longer exists.'];
  if (!campaign) errors.campaignId = ['This campaign no longer exists.'];
  return Object.keys(errors).length ? errors : undefined;
}

/**
 * Openings can't drop below the hires already made, and a full job can't be
 * published again until openings are raised. Closing and reopening are manual.
 */
async function capacityErrors(id: string, data: JobInput): Promise<ActionState['errors']> {
  const job = await prisma.job.findUnique({ where: { id }, select: { filledPositions: true } });
  if (!job) return undefined;
  const filled = job.filledPositions;
  if (data.totalPositions < filled) {
    return { totalPositions: [`${filled} ${filled === 1 ? 'candidate is' : 'candidates are'} already hired; openings can't be lower.`] };
  }
  if (data.status === 'published' && data.totalPositions === filled) {
    return { status: ['All positions are filled. Raise the number of openings to publish this job again.'] };
  }
  return undefined;
}

function createdJobMessage({ title, status }: JobInput): string {
  if (status === 'published') return `Job "${title}" published.`;
  if (status === 'draft') return `Job "${title}" saved as a draft.`;
  return `Job "${title}" created.`;
}

export async function createJob(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireAdmin();

  const { values, result, translations } = parse(formData, newJobSchema);
  if (!result.success || !translations.success) return invalidForm(values, result, translations);

  const errors = await missingRelations(result.data);
  if (errors) return { message: FIX_FIELDS_MESSAGE, errors, values };

  await prisma.job.create({
    data: { ...result.data, translations: { create: translations.rows } },
    select: { id: true },
  });

  revalidateJobs();
  await setFlash(createdJobMessage(result.data));
  redirect(LIST_PATH);
}

export async function updateJob(
  id: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireAdmin();

  const { values, result, translations } = parse(formData, jobSchema);
  if (!result.success || !translations.success) return invalidForm(values, result, translations);

  const errors = await missingRelations(result.data);
  if (errors) return { message: FIX_FIELDS_MESSAGE, errors, values };

  const capacity = await capacityErrors(id, result.data);
  if (capacity) return { message: FIX_FIELDS_MESSAGE, errors: capacity, values };

  const previous = await prisma.job.findUnique({
    where: { id },
    select: { title: true, experience: true, requirements: true, responsibilities: true, description: true, positionId: true, jobTypeId: true, jobCategoryId: true },
  });
  if (!previous) return { message: 'This job changed while you were editing. Refresh and try again.', values };
  const embeddingSourceChanged =
    previous.title !== result.data.title ||
    previous.experience !== result.data.experience ||
    previous.requirements !== result.data.requirements ||
    previous.responsibilities !== result.data.responsibilities ||
    previous.description !== result.data.description ||
    previous.positionId !== result.data.positionId ||
    previous.jobTypeId !== result.data.jobTypeId ||
    previous.jobCategoryId !== result.data.jobCategoryId;

  try {
    await prisma.$transaction([
      // Re-checked in the write: a hire between the check above and here can't push filled past total.
      prisma.job.update({
        where: {
          id,
          filledPositions: result.data.status === 'published'
            ? { lt: result.data.totalPositions }
            : { lte: result.data.totalPositions },
        },
        // Clear the source marker in the same write when embedding inputs change.
        // Match queries then exclude the old vector until background indexing finishes.
        data: { ...result.data, ...(embeddingSourceChanged ? { embeddingHash: null } : {}) },
      }),
      ...translations.rows.map(({ locale, ...text }) =>
        prisma.jobTranslation.upsert({
          where: { jobId_locale: { jobId: id, locale } },
          create: { jobId: id, locale, ...text },
          update: text,
        })
      ),
      // Every field of a language left blank: show the English text again.
      prisma.jobTranslation.deleteMany({
        where: { jobId: id, locale: { in: translations.emptyLocales } },
      }),
    ]);
    // Everyone who already applied gets the job's position too (no-op for those who have it).
    await prisma.$transaction((tx) => givePositionToApplicants(tx, id, result.data.positionId));
  } catch (error) {
    // Deleted, or a hire landed after capacityErrors() and the openings no longer fit.
    if (isNotFound(error)) {
      return { message: 'This job changed while you were editing (deleted, or someone was just hired). Refresh and try again.', values };
    }
    throw error;
  }

  revalidateJobs();
  await setFlash(`Job "${result.data.title}" updated.`);
  redirect(LIST_PATH);
}

const JOB_HAS_HIRES =
  'This job has hired candidates, so it can’t be deleted: the hires are the record behind its filled positions. Close the job instead.';

/**
 * Deletes a job with its applications. A job with a hire stays: deleting it
 * would leave that person marked hired with no job behind it (and like
 * deleteApplication, a hire is the record behind a filled position).
 */
export async function deleteJob(id: string): Promise<DeleteResult> {
  await requireAdmin();
  if (!isUuid(id)) return {};

  // Applications cascade with the job; their CVs are in storage, so remove them
  // too or nothing would point at those files any more.
  const applications = await prisma.jobApplication.findMany({
    where: { jobId: id },
    select: { status: true, cvPath: true, cvUrl: true },
  });
  if (applications.some((a) => a.status === 'hired')) return { error: JOB_HAS_HIRES };
  // Re-checked in the delete itself, so a hire made in the meantime still blocks it.
  const deleted = await prisma.job.deleteMany({ where: { id, applications: { none: { status: 'hired' } } } });
  if (!deleted.count) {
    return (await prisma.job.count({ where: { id } })) ? { error: JOB_HAS_HIRES } : {};
  }
  // A pool candidate's own CV may be the same file; removeCvsIfUnused keeps those.
  await removeCvsIfUnused(applications.map(cvObjectPath));

  revalidateJobs();
  return {};
}
