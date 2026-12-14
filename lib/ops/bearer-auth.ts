import 'server-only';
import { timingSafeEqual } from 'node:crypto';

/** True when the request carries `Authorization: Bearer <expected>`; false when the secret is unset. */
export function hasBearerSecret(request: Request, expected: string | undefined): boolean {
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!expected || !supplied) return false;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}
