import 'server-only';
import { isPanelRole } from '@/lib/auth/roles';
import type { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';

/**
 * What every panel request knows about the signed-in user. `memberships` is the only
 * source of client access (lib/admin/scope.ts); the legacy users.client_id is not loaded,
 * so nothing can authorize with it by accident.
 */
const panelUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  memberships: { select: { clientId: true, role: true } },
} satisfies Prisma.UserSelect;

export type PanelUser = Prisma.UserGetPayload<{ select: typeof panelUserSelect }>;

/** The user with their client memberships, or null when they can't open the panel. One indexed query. */
export async function loadPanelUser(userId: string): Promise<PanelUser | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: panelUserSelect });
  return user && isPanelRole(user.role) ? user : null;
}
