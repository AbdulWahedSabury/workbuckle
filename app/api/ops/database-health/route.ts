import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getDatabaseHealthReport } from '@/lib/ops/database-health';

export const runtime = 'nodejs';

function authorized(request: NextRequest): boolean {
  const expected = process.env.OPERATIONS_HEALTH_TOKEN;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!expected || !supplied) return false;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    return NextResponse.json(await getDatabaseHealthReport(), {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch {
    // Never return SQL, query parameters, connection strings, or driver messages.
    console.error('Database health check failed.');
    return NextResponse.json({ status: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
