import { NextResponse, type NextRequest } from 'next/server';
import { submitPublicMatch } from '@/lib/matching/public-match';
import { defaultLocale, locales, type Locale } from '@/types/locale';
import type { ApiResponse } from '@/types/response';
import { getCorsHeaders } from '@/utils/cors';

const METHODS = 'POST, OPTIONS';

/** The CV limit is 10 MB (cvFileSchema); the rest of the form is small. Same cap as /api/jobs/[id]/apply. */
const MAX_BODY_BYTES = 11 * 1024 * 1024;

// Reading the CV and running the model happen in the request (the visitor waits for the matches),
// and the model may download on a cold server.
export const maxDuration = 60;

type Failure = { ok: false; message: string };

export async function OPTIONS(req: NextRequest) {
  return new Response(null, { status: 204, headers: getCorsHeaders(req.headers.get('origin'), METHODS) });
}

/**
 * Public Job Matching (Mavromatis site): multipart form with the person's details and CV.
 * Saves them to the talent pool and answers with the published jobs closest to the CV.
 * `?locale=` picks the language of the job titles (default English).
 */
export async function POST(req: NextRequest) {
  const headers = getCorsHeaders(req.headers.get('origin'), METHODS);
  const requested = req.nextUrl.searchParams.get('locale');
  const locale: Locale = locales.includes(requested as Locale) ? (requested as Locale) : defaultLocale;

  // Checked before the body is read, so an oversized upload is never buffered in memory.
  const declared = Number(req.headers.get('content-length'));
  if (!Number.isFinite(declared) || declared <= 0 || declared > MAX_BODY_BYTES) {
    return NextResponse.json<ApiResponse<Failure>>(
      { data: { ok: false, message: 'The form is too large. The CV can be up to 10 MB.' } },
      { status: 413, headers },
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json<ApiResponse<Failure>>(
      { data: { ok: false, message: 'Could not read the form.' } },
      { status: 400, headers },
    );
  }

  try {
    const result = await submitPublicMatch(formData, req.headers, locale);
    return NextResponse.json<ApiResponse<typeof result>>({ data: result }, { status: result.ok ? 200 : 400, headers });
  } catch (error) {
    console.error('Public job matching failed:', error);
    return NextResponse.json<ApiResponse<Failure>>(
      { data: { ok: false, message: 'We could not match your CV. Please try again.' } },
      { status: 500, headers },
    );
  }
}
