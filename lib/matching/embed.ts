import 'server-only';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, truncateWords } from './vector';

// CV and job vectors come from OpenAI's embeddings API. The API is called once
// per save (a job or a CV), never per search: matching itself is a pgvector
// query. `dimensions` keeps the vector at 384 numbers, the size of the
// vector(384) columns, so the database and every query stay as they are.
const OPENAI_URL = 'https://api.openai.com/v1/embeddings';
const MODEL = EMBEDDING_MODEL;
const TIMEOUT_MS = 20_000;
const RETRY_DELAY_MS = 2_000;

interface EmbeddingResponse {
  model?: string;
  data?: { embedding?: number[] }[];
}

/** POSTs to the embeddings API, retrying once on a rate limit or server error. */
async function postEmbedding(input: string, apiKey: string): Promise<Response> {
  const send = () =>
    fetch(OPENAI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({ model: MODEL, input, dimensions: EMBEDDING_DIMENSIONS, encoding_format: 'float' }),
    });
  const first = await send();
  if (first.status !== 429 && first.status < 500) return first;
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  return send();
}

/**
 * A unit-length 384-number vector for `text`, or null when there's no text.
 * Text past MAX_EMBED_WORDS is dropped; throws if the API fails.
 */
export async function embedText(text: string): Promise<number[] | null> {
  const input = truncateWords(text);
  if (!input) return null;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not set.');

  const response = await postEmbedding(input, apiKey);
  if (!response.ok) throw new Error(`OpenAI returned ${response.status}: ${(await response.text()).slice(0, 300)}`);

  const result = (await response.json()) as EmbeddingResponse;
  if (result.model && result.model !== MODEL) {
    throw new Error(`OpenAI returned model ${result.model}, expected ${MODEL}.`);
  }
  const vector = result.data?.[0]?.embedding;
  if (vector?.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`${MODEL} returned ${vector?.length ?? 0} dimensions, expected ${EMBEDDING_DIMENSIONS}.`);
  }
  return vector;
}
