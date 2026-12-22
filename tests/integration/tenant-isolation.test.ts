// Multi-tenant isolation: one client's users can't read or change another client's
// private records, whatever id, filter or search they send. Users act exactly as
// getPanelUser loads them (actAsStoredUser), so access comes from the memberships
// stored in client_memberships, not from anything set up in memory.
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { DEFAULT_PAGE_SIZE } from '@/lib/admin/list-params';
import {
  getAdminCounts,
  getApplication,
  getApplicationCv,
  getApplicationStatusCounts,
  getCandidateInsights,
  getCandidateJobOptions,
  getClient,
  getJob,
  getJobFormOptions,
  getJobStatusCounts,
  getPeopleCounts,
  getPerson,
  getPersonCv,
  getSiteSettings,
  getUser,
  listApplications,
  listClients,
  listJobs,
  listPeople,
  listUsers,
} from '@/lib/admin/queries';
import { getJobMatchDetail, getMatchedCandidates } from '@/lib/matching/queries';
import {
  deleteApplication,
  rejectApplication,
  saveApplicationScreeningNotes,
  saveInterview,
  updateApplicationStatus,
} from '@/lib/admin/actions/applications';
import { hireCandidate } from '@/lib/admin/actions/hiring';
import { updateClient } from '@/lib/admin/actions/clients';
import { updateSiteSettings } from '@/lib/admin/actions/settings';
import { GET as notificationStream } from '@/app/api/admin/notifications/stream/route';
import { POST as markNotificationsRead } from '@/app/api/admin/notifications/mark-read/route';
import { GET as applicationCvRoute } from '@/app/(admin)/admin/(panel)/candidates/[id]/cv/route';
import { actAsStoredUser, RedirectSignal } from '../setup/integration-mocks';
import { assertInvariants, createApplication, createCandidate, createJob, createJobFixtures, resetDatabase } from './helpers';

const page1 = { q: '', page: 1, sort: null, pageSize: DEFAULT_PAGE_SIZE } as const;
const interview = { interviewStatus: 'scheduled' as const, interviewAt: '2026-12-01T10:00', interviewNotes: '', employerFeedback: '' };

beforeEach(resetDatabase);
afterEach(assertInvariants);
afterAll(() => prisma.$disconnect());

/** An application already submitted to the employer (visible to the client's users). */
async function submitted(candidateName: string, jobId: string) {
  const app = await createApplication((await createCandidate(candidateName)).id, jobId);
  return prisma.jobApplication.update({ where: { id: app.id }, data: { status: 'submitted', submittedAt: new Date() } });
}

/**
 * Two clients, A and B, each with a job, a submitted and an unsubmitted application.
 * userA / userB: client logins of one client each (linked through users.client_id, as the
 * user form does today; the trigger turns that into a MANAGER membership).
 */
async function twoTenants() {
  const fa = await createJobFixtures();
  const fb = await createJobFixtures();
  const jobA = await createJob(fa, 2, 'Alpha job');
  const jobB = await createJob(fb, 2, 'Bravo job');
  const subA = await submitted('Alice', jobA.id);
  const subB = await submitted('Bob', jobB.id);
  const pendingB = await createApplication((await createCandidate('Brenda')).id, jobB.id);
  const userA = await prisma.user.create({ data: { email: 'hr@alpha.test', role: 'EMPLOYER', clientId: fa.client.id } });
  const userB = await prisma.user.create({ data: { email: 'hr@bravo.test', role: 'EMPLOYER', clientId: fb.client.id } });
  return { a: fa.client, b: fb.client, jobA, jobB, subA, subB, pendingB, userA, userB };
}

async function redirected(action: () => Promise<unknown>): Promise<string | null> {
  try {
    await action();
    return null;
  } catch (error) {
    if (error instanceof RedirectSignal) return error.url;
    throw error;
  }
}

const formOf = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return form;
};

describe('client_memberships: migration of users.client_id', () => {
  it('a user saved with client_id gets a MANAGER membership of that client', async () => {
    const t = await twoTenants();
    const rows = await prisma.clientMembership.findMany({ where: { userId: t.userA.id } });
    expect(rows.map((m) => [m.clientId, m.role])).toEqual([[t.a.id, 'MANAGER']]);
  });

  it('moving a user to another client moves the membership; clearing client_id removes it', async () => {
    const t = await twoTenants();
    await prisma.user.update({ where: { id: t.userA.id }, data: { clientId: t.b.id } });
    expect((await prisma.clientMembership.findMany({ where: { userId: t.userA.id } })).map((m) => m.clientId)).toEqual([t.b.id]);
    await prisma.user.update({ where: { id: t.userA.id }, data: { clientId: null } });
    expect(await prisma.clientMembership.count({ where: { userId: t.userA.id } })).toBe(0);
  });

  it('saving the user without changing client_id leaves memberships alone (keeps a VIEWER role)', async () => {
    const t = await twoTenants();
    await prisma.clientMembership.update({
      where: { clientId_userId: { clientId: t.a.id, userId: t.userA.id } },
      data: { role: 'VIEWER' },
    });
    await prisma.user.update({ where: { id: t.userA.id }, data: { clientId: t.a.id, name: 'Renamed' } });
    const [membership] = await prisma.clientMembership.findMany({ where: { userId: t.userA.id } });
    expect(membership.role).toBe('VIEWER');
  });

  it('one membership per user per client', async () => {
    const t = await twoTenants();
    await expect(prisma.clientMembership.create({ data: { clientId: t.a.id, userId: t.userA.id } })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('deleting the user removes their memberships; users.client_id is still there', async () => {
    const t = await twoTenants();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: t.userB.id } })).clientId).toBe(t.b.id);
    await prisma.user.delete({ where: { id: t.userA.id } });
    expect(await prisma.clientMembership.count({ where: { userId: t.userA.id } })).toBe(0);
  });
});

describe('client user of A cannot reach client B', () => {
  it('reads: lists, counts and dashboards show only A', async () => {
    const t = await twoTenants();
    await actAsStoredUser(t.userA.id);
    expect((await listJobs(page1)).rows.map((j) => j.title)).toEqual(['Alpha job']);
    expect((await listApplications(page1)).rows.map((r) => r.id)).toEqual([t.subA.id]);
    expect(await getJobStatusCounts()).toMatchObject({ published: 1 });
    expect(await getAdminCounts()).toMatchObject({ jobs: 1, publishedJobs: 1, candidates: 1 });
    const insights = await getCandidateInsights();
    expect(insights.statusCounts).toMatchObject({ submitted: 1, pending: 0 });
    expect(insights.latest.map((a) => a.id)).toEqual([t.subA.id]);
    expect(insights.topJobs.map((j) => j.id)).toEqual([t.jobA.id]);
  });

  it('reads by id: B records are not found', async () => {
    const t = await twoTenants();
    await actAsStoredUser(t.userA.id);
    expect(await getJob(t.jobB.id)).toBeNull();
    expect(await getApplication(t.subB.id)).toBeNull();
    expect(await getApplication(t.pendingB.id)).toBeNull();
    expect(await getApplicationCv(t.subB.id)).toBeNull();
  });

  it('filters and search sent from the browser cannot widen the scope', async () => {
    const t = await twoTenants();
    await actAsStoredUser(t.userA.id);
    // ?job=<B's job>: the scope still applies, so nothing.
    expect((await listApplications(page1, t.jobB.id)).rows).toEqual([]);
    expect((await listApplications(page1, t.jobB.id, 'submitted')).total).toBe(0);
    expect(await getApplicationStatusCounts('', t.jobB.id)).toMatchObject({ submitted: 0, pending: 0 });
    expect(await getApplicationStatusCounts('')).toMatchObject({ submitted: 1, pending: 0 });
    // Searching for B's candidate, job or client by name.
    for (const q of ['Bob', 'Bravo job', t.b.name]) {
      expect((await listApplications({ ...page1, q })).rows).toEqual([]);
      expect(await getApplicationStatusCounts(q)).toMatchObject({ submitted: 0, pending: 0 });
      expect((await listJobs({ ...page1, q })).rows).toEqual([]);
    }
  });

  it('the CV link route refuses B applications', async () => {
    const t = await twoTenants();
    await actAsStoredUser(t.userA.id);
    const response = await applicationCvRoute(new NextRequest('http://localhost/admin/candidates/x/cv'), {
      params: Promise.resolve({ id: t.subB.id }),
    });
    expect(response.status).toBe(404);
  });

  it('writes: interview, reject and hire on a B application are refused and change nothing', async () => {
    const t = await twoTenants();
    await actAsStoredUser(t.userA.id);
    expect(await redirected(() => saveInterview(t.subB.id, interview))).toBe('/admin');
    expect(await redirected(() => rejectApplication(t.subB.id))).toBe('/admin');
    expect(await redirected(() => hireCandidate(t.subB.id))).toBe('/admin');
    // Agency-only actions.
    expect(await redirected(() => updateApplicationStatus(t.subB.id, 'rejected'))).toBe('/admin');
    expect(await redirected(() => saveApplicationScreeningNotes(t.subB.id, 'x'))).toBe('/admin');
    expect(await redirected(() => deleteApplication(t.subB.id))).toBe('/admin');

    const after = await prisma.jobApplication.findUniqueOrThrow({ where: { id: t.subB.id } });
    expect([after.status, after.interviewStatus, after.screeningNotes]).toEqual(['submitted', 'not_scheduled', 'Strong fit.']);
    expect(await prisma.applicationEvent.count({ where: { applicationId: t.subB.id } })).toBe(0);
  });

  it('agency sections are closed: talent pool, matching, clients, users, settings', async () => {
    const t = await twoTenants();
    await actAsStoredUser(t.userA.id);
    const closed = [
      () => listPeople(page1),
      () => getPeopleCounts(),
      () => getPerson(t.subB.candidateId),
      () => getPersonCv(t.subB.candidateId),
      () => getJobMatchDetail(t.jobB.id),
      () => getMatchedCandidates(t.jobB.id),
      () => listClients(page1),
      () => getClient(t.b.id),
      () => listUsers(page1),
      () => getUser(t.userB.id),
      () => getSiteSettings(),
      () => getJobFormOptions(),
      () => getCandidateJobOptions(),
      () => updateClient(t.b.id, {}, formOf({ name: 'Hijacked' })),
      () => updateSiteSettings({}, formOf({ siteName: 'Hijacked' })),
    ];
    for (const call of closed) expect(await redirected(call)).toBe('/admin');
    expect((await prisma.client.findUniqueOrThrow({ where: { id: t.b.id } })).name).not.toBe('Hijacked');
  });

  it('notifications (agency-wide) are closed to client users', async () => {
    const t = await twoTenants();
    await prisma.adminNotification.create({ data: { title: 'New application', message: 'Bob applied for Bravo job' } });
    await actAsStoredUser(t.userA.id);
    const stream = await notificationStream(new NextRequest('http://localhost/api/admin/notifications/stream'));
    expect(stream.status).toBe(401);
    expect((await markNotificationsRead()).status).toBe(401);
    expect(await prisma.adminNotification.count({ where: { isRead: false } })).toBe(1);
  });
});

describe('users of several clients', () => {
  it('see every client they belong to, and only those', async () => {
    const t = await twoTenants();
    const fc = await createJobFixtures();
    await createJob(fc, 1, 'Charlie job');
    await prisma.clientMembership.create({ data: { clientId: t.b.id, userId: t.userA.id, role: 'VIEWER' } });
    await actAsStoredUser(t.userA.id);
    expect((await listJobs(page1)).rows.map((j) => j.title).sort()).toEqual(['Alpha job', 'Bravo job']);
    expect((await listApplications(page1)).rows.map((r) => r.id).sort()).toEqual([t.subA.id, t.subB.id].sort());
    expect(await getApplicationStatusCounts('')).toMatchObject({ submitted: 2 });
    // Unsubmitted applications stay with the agency, in every client.
    expect(await getApplication(t.pendingB.id)).toBeNull();
  });

  it('act according to their role in each client', async () => {
    const t = await twoTenants();
    await prisma.clientMembership.create({ data: { clientId: t.b.id, userId: t.userA.id, role: 'VIEWER' } });
    await actAsStoredUser(t.userA.id);

    expect((await getApplication(t.subA.id))?.viewerCanManage).toBe(true); // MANAGER of A
    expect((await getApplication(t.subB.id))?.viewerCanManage).toBe(false); // VIEWER of B

    expect(await redirected(() => saveInterview(t.subB.id, interview))).toBe('/admin');
    expect(await redirected(() => rejectApplication(t.subB.id))).toBe('/admin');
    expect(await redirected(() => hireCandidate(t.subB.id))).toBe('/admin');
    expect((await prisma.jobApplication.findUniqueOrThrow({ where: { id: t.subB.id } })).status).toBe('submitted');

    expect(await saveInterview(t.subA.id, interview)).toEqual({});
    expect((await prisma.jobApplication.findUniqueOrThrow({ where: { id: t.subA.id } })).status).toBe('interview');
  });

  it('removing a membership revokes that client at once', async () => {
    const t = await twoTenants();
    await prisma.clientMembership.create({ data: { clientId: t.b.id, userId: t.userA.id, role: 'MANAGER' } });
    await prisma.clientMembership.delete({ where: { clientId_userId: { clientId: t.b.id, userId: t.userA.id } } });
    await actAsStoredUser(t.userA.id);
    expect(await getJob(t.jobB.id)).toBeNull();
    expect(await getApplication(t.subB.id)).toBeNull();
  });
});

describe('authorization reads memberships only', () => {
  it('users.client_id alone grants nothing', async () => {
    const t = await twoTenants();
    // A legacy link with its membership gone (as if a sync had failed).
    await prisma.clientMembership.deleteMany({ where: { userId: t.userA.id } });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: t.userA.id } })).clientId).toBe(t.a.id);
    await actAsStoredUser(t.userA.id);
    expect((await listJobs(page1)).rows).toEqual([]);
    expect((await listApplications(page1)).rows).toEqual([]);
    expect(await getApplication(t.subA.id)).toBeNull();
    expect(await redirected(() => hireCandidate(t.subA.id))).toBe('/admin');
  });

  it('a staff account with a membership is still agency staff, not a client login', async () => {
    const t = await twoTenants();
    const viewer = await prisma.user.create({ data: { email: 'viewer@agency.test', role: 'VIEWER', clientId: t.a.id } });
    await actAsStoredUser(viewer.id);
    // Agency viewers see everything, read-only.
    expect((await listJobs(page1)).rows).toHaveLength(2);
    expect((await getApplication(t.subB.id))?.viewerCanManage).toBe(false);
    expect(await redirected(() => hireCandidate(t.subA.id))).toBe('/admin');
  });
});
