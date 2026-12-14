import 'server-only';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requirePanelUser, type PanelUser } from '@/lib/admin/auth';
import { applicationScope, canManageForClient, isClientUser, scoped } from '@/lib/admin/scope';
import { canEdit } from '@/lib/auth/roles';

/**
 * Who may run the interview and the hiring decision on one application:
 * admins, and MANAGER members of the application's client for applications
 * submitted to it. Viewers (agency, or VIEWER members of the client) and everyone
 * else are sent back to the dashboard, like requireAdmin.
 */
export async function requireApplicationManager(applicationId: string): Promise<PanelUser> {
  const user = await requirePanelUser();
  if (canEdit(user.role)) return user;
  if (isClientUser(user) && typeof applicationId === 'string') {
    // Scoped read: an application outside the user's clients is not found at all.
    const visible = await prisma.jobApplication.findFirst({
      where: scoped(applicationScope(user), { id: applicationId }),
      select: { job: { select: { clientId: true } } },
    });
    if (visible && canManageForClient(user, visible.job.clientId)) return user;
  }
  redirect('/admin');
}
