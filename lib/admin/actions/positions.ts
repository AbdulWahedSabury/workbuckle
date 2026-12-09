'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin/auth';
import { setFlash } from '@/lib/admin/flash-server';
import type { ActionState, DeleteResult } from '@/lib/admin/action-state';
import { deleteUnlessUsedByJobs } from '@/lib/admin/delete-guard';
import { formValues, isNotFound, isUniqueViolation, slugify, validationError } from '@/lib/admin/form';
import { isUuid } from '@/lib/utils';
import { positionSchema } from '@/schemas/AdminSchemas';

const LIST_PATH = '/admin/positions';
const PEOPLE_PATH = '/admin/people';

function parse(formData: FormData) {
  const values = formValues(formData);
  // Blank slug → derive it from the name.
  const input = { ...values, slug: values.slug?.trim() || slugify(values.name ?? '') };
  return { values, result: positionSchema.safeParse(input) };
}

const SLUG_TAKEN = { slug: ['This slug is already in use.'] };

export async function createPosition(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const { values, result } = parse(formData);
  if (!result.success) return validationError(result.error, values);

  try {
    await prisma.position.create({ data: result.data });
  } catch (error) {
    if (isUniqueViolation(error)) return { errors: SLUG_TAKEN, values };
    throw error;
  }

  revalidatePath(LIST_PATH);
  await setFlash(`Position "${result.data.name}" created.`);
  redirect(LIST_PATH);
}

export async function updatePosition(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const { values, result } = parse(formData);
  if (!result.success) return validationError(result.error, values);

  try {
    await prisma.position.update({ where: { id }, data: result.data });
  } catch (error) {
    if (isUniqueViolation(error)) return { errors: SLUG_TAKEN, values };
    if (isNotFound(error)) return { message: 'This position no longer exists.', values };
    throw error;
  }

  revalidatePath(LIST_PATH);
  revalidatePath(PEOPLE_PATH, 'layout');
  await setFlash(`Position "${result.data.name}" updated.`);
  redirect(LIST_PATH);
}

/** Refused while jobs use it; people who had it simply lose it. */
export async function deletePosition(id: string): Promise<DeleteResult> {
  await requireAdmin();
  if (!isUuid(id)) return { error: 'This position no longer exists.' };
  const result = await deleteUnlessUsedByJobs('position', { positionId: id }, (tx) =>
    tx.position.deleteMany({ where: { id } })
  );
  if (!result.error) {
    revalidatePath(LIST_PATH);
    revalidatePath(PEOPLE_PATH, 'layout');
  }
  return result;
}
