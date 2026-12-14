import { NextResponse, type NextRequest } from 'next/server';
import { drainBackgroundWork } from '@/lib/outbox/drain';
import { hasBearerSecret } from '@/lib/ops/bearer-auth';

// Vercel Cron calls this every minute (vercel.json) with `Authorization: Bearer $CRON_SECRET`.
// It replaces the long-running `outbox:worker` script on Vercel, which has no persistent process.
export const runtime = 'nodejs';
export const maxDuration = 60;

/** Stop starting new batches after this, leaving room for the last one to finish. */
const TIME_BUDGET_MS = 40_000;
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  if (!hasBearerSecret(request, process.env.CRON_SECRET)) {
    return new NextResponse(null, { status: 404, headers: NO_STORE });
  }
  try {
    return NextResponse.json(await drainBackgroundWork(TIME_BUDGET_MS), { headers: NO_STORE });
  } catch {
    // Events stay durable in the database and are retried by the next run.
    // Never return SQL, payloads or driver messages.
    console.error('Outbox cron run failed.');
    return NextResponse.json({ status: 'failed' }, { status: 500, headers: NO_STORE });
  }
}
