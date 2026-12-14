'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin/auth';
import { setFlash } from '@/lib/admin/flash-server';
import type { ActionState, DeleteResult } from '@/lib/admin/action-state';
import { formValues, isForeignKeyViolation, isNotFound, isUniqueViolation, validationError } from '@/lib/admin/form';
import { hashPassword } from '@/lib/auth/password';
import { Role } from '@/lib/generated/prisma/enums';
import { isUuid } from '@/lib/utils';
import { userCreateSchema, userUpdateSchema } from '@/schemas/AdminSchemas';

const LIST_PATH = '/admin/users';

/** Form values to echo back after a failed submit, minus the password. */
function parse(formData: FormData) {
  const { password, ...values } = formValues(formData);
  return { values, input: { ...values, password } };
}

const clientExists = async (id: string) => (await prisma.client.count({ where: { id } })) > 0;

export async function createUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();

  const { values, input } = parse(formData);
  const result = userCreateSchema.safeParse(input);
  if (!result.success) return validationError(result.error, values);

  const { password, ...data } = result.data;
  if (data.clientId && !(await clientExists(data.clientId))) {
    return { errors: { clientId: ['This client no longer exists.'] }, values };
  }
  try {
    await prisma.user.create({ data: { ...data, passwordHash: await hashPassword(password) } });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { errors: { email: ['A user with this email already exists.'] }, values };
    }
    throw error;
  }

  revalidatePath(LIST_PATH);
  await setFlash(`User ${data.email} created.`);
  redirect(LIST_PATH);
}

export async function updateUser(
  id: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdmin();

  const { values, input } = parse(formData);
  const result = userUpdateSchema.safeParse(input);
  if (!result.success) return validationError(result.error, values);

  const { password, ...data } = result.data;
  // The acting admin always stays an admin, so the panel can't be left
  // without one.
  if (id === admin.id && data.role !== Role.ADMIN) {
    return { errors: { role: ["You can't remove your own admin access."] }, values };
  }
  if (data.clientId && !(await clientExists(data.clientId))) {
    return { errors: { clientId: ['This client no longer exists.'] }, values };
  }

  try {
    await prisma.user.update({
      where: { id },
      data: { ...data, ...(password && { passwordHash: await hashPassword(password) }) },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { errors: { email: ['A user with this email already exists.'] }, values };
    }
    if (isNotFound(error)) {
      return { message: 'This user no longer exists.', values };
    }
    throw error;
  }

  revalidatePath(LIST_PATH);
  await setFlash(`User ${data.email} updated.`);
  redirect(LIST_PATH);
}

export async function deleteUser(id: string): Promise<DeleteResult> {
  const admin = await requireAdmin();
  if (!isUuid(id)) return { error: 'This user no longer exists.' };
  if (id === admin.id) return { error: "You can't delete your own account." };

  // Accounts and sessions cascade with the user. A candidate profile does not: its
  // foreign key is ON DELETE RESTRICT, so the database refuses the delete.
  try {
    await prisma.user.deleteMany({ where: { id } });
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      return { error: "This user has a candidate profile, so their account can't be deleted." };
    }
    throw error;
  }
  revalidatePath(LIST_PATH);
  return {};
}
