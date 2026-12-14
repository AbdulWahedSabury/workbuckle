import 'server-only';
import type { Prisma } from '@/lib/generated/prisma/client';
import { ClientMembershipRole, Role } from '@/lib/generated/prisma/enums';
import type { PanelUser } from '@/lib/admin/panel-user';

// Row-level scoping for client (EMPLOYER) users. Every query that returns jobs
// or applications to the panel merges one of these into its `where`, so a
// client user can't load another client's data even by guessing an id.
// Admins and viewers (agency staff) get an empty filter (everything).
//
// Client access comes only from the user's client memberships (client_memberships),
// never from the legacy users.client_id or anything the browser sends.

/**
 * A client's logins: memberships of EMPLOYER users (a staff account given a membership
 * by mistake is not one). For `memberships` includes and `_count` selects on Client.
 */
export const CLIENT_LOGINS = {
  where: { user: { role: Role.EMPLOYER } },
} satisfies { where: Prisma.ClientMembershipWhereInput };

/** Matches no rows: an EMPLOYER account with no membership sees nothing. */
const NOTHING = { id: { in: [] as string[] } };

type ScopedUser = Pick<PanelUser, 'role' | 'memberships'>;

export const isClientUser = (user: Pick<PanelUser, 'role'>): boolean => user.role === Role.EMPLOYER;

/** Clients whose data this client user may see (any membership role). */
export function memberClientIds(user: ScopedUser): string[] {
  return user.memberships.map((m) => m.clientId);
}

/**
 * May this user run the interview and the hiring decision for this client's applications?
 * Agency admins always; a client user only with a MANAGER membership of that client.
 * Viewers (agency or client) never.
 */
export function canManageForClient(user: ScopedUser, clientId: string): boolean {
  if (user.role === Role.ADMIN) return true;
  if (!isClientUser(user)) return false;
  return user.memberships.some((m) => m.clientId === clientId && m.role === ClientMembershipRole.MANAGER);
}

/**
 * Combine a scope with a query's own filter. Always use this rather than
 * spreading: a spread lets the query's keys (e.g. `id`) overwrite the scope's.
 */
export function scoped<W extends object>(scope: W, where: W = {} as W): { AND: W[] } {
  return { AND: [scope, where] };
}

/** Jobs this user may see. */
export function jobScope(user: ScopedUser): Prisma.JobWhereInput {
  if (!isClientUser(user)) return {};
  const clientIds = memberClientIds(user);
  return clientIds.length ? { clientId: { in: clientIds } } : NOTHING;
}

/** Applications this user may see: for a client user, its clients' jobs, and only once submitted to them. */
export function applicationScope(user: ScopedUser): Prisma.JobApplicationWhereInput {
  if (!isClientUser(user)) return {};
  const clientIds = memberClientIds(user);
  return clientIds.length ? { job: { clientId: { in: clientIds } }, submittedAt: { not: null } } : NOTHING;
}
