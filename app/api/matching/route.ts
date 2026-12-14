import { NextResponse, type NextRequest } from 'next/server';
import { sha256Hex } from '@/lib/hashes';
import { prisma } from '@/lib/prisma';

/** Polls a public matching request using its high-entropy, short-lived bearer token. */
export async function GET(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const row = await prisma.publicMatchRequest.findUnique({
    where: { tokenHash: sha256Hex(token) },
    select: { status: true, result: true, expiresAt: true },
  });
  if (!row || row.expiresAt <= new Date()) {
    return NextResponse.json({ error: 'Request expired or unavailable.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  if (row.status === 'failed') {
    return NextResponse.json({ status: 'failed' }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (row.status !== 'complete') {
    return NextResponse.json({ status: 'pending' }, { headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json({ status: 'complete', result: row.result }, { headers: { 'Cache-Control': 'no-store' } });
}
