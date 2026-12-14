# AI candidate-to-job matching

`ai_matching_results` stores one current score per candidate, job, and scoring `model_version` (`weighted-v1`). The score is a review aid; it must not make or automate shortlist, rejection, interview, or hiring decisions. Recruiters must review the CV and the candidate's application.

## Scoring method

Every component and the overall score is an integer from 0 to 100. The database enforces those bounds and requires an object in `explanation`.

| Component | Weight | Method |
|---|---:|---|
| Semantic | 35% | Cosine similarity from the current versioned CV and job vectors, clamped to 0–100. It measures text similarity, not qualification or likelihood of success. |
| Skills | 35% | Reuses `lib/skills/scoring.ts`: job skill importance (1–5), required skills weighted twice as heavily as optional skills, and candidate proficiency credit. Missing required and optional skills are listed separately. If a job has no structured skills, this component is neutral (50) and the explanation says it was not assessed. |
| Experience | 15% | Parses explicit minimum years from the job's experience field and compares with the anonymized CV profile's estimated years, or recorded years on relevant confirmed candidate skills. A requirement that is not machine-readable or missing candidate evidence receives a neutral 50 with an explanation. |
| Position/category relevance | 15% | Stored in `explanation.relevance`: 65% exact/lexical relevance to the job position and 35% lexical overlap between prior experience titles and the job category. Missing evidence is neutral. |

The 15% relevance component is part of `overall_score` and is in the explanation JSON because the requested result columns do not have a separate relevance column. The UI shows overall, skill, experience, and semantic scores.

Location and work arrangement are not scored. Jobs have a city, but candidates have no structured residence/commute preference, and the job model has no remote/hybrid arrangement field. Past work locations are not used as a proxy for where someone can work.

## Batch processing and freshness

Database triggers invalidate matching results and enqueue work when job source fields, CV/profile source fields, skills, positions, or current embeddings change. Recompute uses an idempotent upsert keyed by candidate, job, and scoring version. Reads also check that the stored CV hash and job embedding hash still equal the current source hashes, and that the embedding model version matches; stale results are hidden immediately.

The migration creates a keyset cursor rather than synchronously enqueueing or scoring the existing corpus. Run the bounded worker repeatedly from a scheduler:

```sh
pnpm run ai-matching:process -- --batch-size=5 --yes
```

Each invocation discovers up to 100 older published jobs and claims up to five work items. Claims use `FOR UPDATE SKIP LOCKED`, work retries use exponential backoff, and stale processing leases can be reclaimed. The worker considers up to 250 semantic neighbors plus skill/position candidates per entity; it does not materialize every possible candidate/job pair. This bounds cost at the expense of recall outside the candidate shortlist. Monitor the JSON status counts printed by the command and inspect `ai_matching_work` for failed or delayed items.

Embeddings are reused from `candidate_embeddings` and `job_embeddings`; the scoring worker makes no LLM calls. The embedding generation/backfill worker remains separate.

## Authorization

The matching read service requires the agency `people` section (`requireView('people')`), which current role rules deny to client logins. Results contain candidate identifiers and score evidence only, not contact details or CV text. Result, queue, and embedding tables have RLS enabled and no Data API policies; access is through server-side Prisma code. The worker is an internal server task, not a user-facing action.

## Limitations

- Semantic similarity can reward shared wording and miss transferable skills. The skills component only knows catalog skills that have been entered and confirmed.
- The experience estimate comes from an anonymized AI-generated CV profile and can be incomplete or wrong. Structured skill years may also be missing.
- Category and position lexical overlap is a simple heuristic; it is not a validated occupational taxonomy.
- Scores are not calibrated probabilities, do not assess protected characteristics, and are not validated against hiring outcomes. They should not be compared across scoring versions.
- Only shortlisted pairs are materialized. A low or absent score is not evidence that a person is unsuitable.
- `weighted-v1` and its weights are a versioned methodology. Any formula, feature, or normalization change must use a new version and be reviewed with fairness and outcome analysis before operational use.
