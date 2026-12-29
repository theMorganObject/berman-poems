# Poem categorization

The classification CLI combines literary keywords with an optional semantic model. It writes review reports by default. The publishing pages read confirmed category slugs from the existing poem records on each request.

## Run a review sample

The classifier reads the stored, active taxonomy in MongoDB. The catalog can display its provisional seed before the categories are stored, so a visible category is not proof that the classification database is seeded. For a disposable review database, use the existing category seed to store the taxonomy before running the classifier. A representative sample takes evenly spaced poems from the archive’s poem-number order.

```sh
npm run categorize:poems -- --dry-run --limit=50
npm run categorize:poems -- --dry-run --uncategorized-only
npm run categorize:poems -- --dry-run --poem-id <id>
npm run categorize:poems -- --resume --run-id <run-id>
```

Reports are private workspace artifacts under `reports/categorization/<run-id>/`. Start with `summary.md` and `review.csv`. The JSON results and manifest hold the source fingerprints, exact suggested slugs, confidence, rationale, version, and run status. The report excludes poem bodies and the model’s evidence quotes. Resume uses the original selection and checks recorded fingerprints. Completed classifications are cached by the input hash, classifier, model, prompt, and taxonomy.

## Semantic providers

For offline inference, run a local model server with a chat-completions endpoint that supports structured JSON responses. For example, set `CATEGORIZATION_BASE_URL` to `http://127.0.0.1:18235/v1` and set `CATEGORIZATION_MODEL` to the server’s model name. Use `--provider=semantic` to require it or `--provider=keywords` to run just the deterministic rules. No model calls happen during public page rendering or when applying an existing report.

The semantic prompt treats the poems as source material and requires a textual basis for each suggested category. The CLI checks that evidence against the title, poem, or dedication. Composition location and date provide context. A category can be suggested for editorial review without a matching keyword cue. It cannot qualify for automatic application on that evidence alone. Scores are estimates of confidence, not calibrated probabilities.

Batch size, concurrency, requests per minute, and thresholds can be set with `--batch-size`, `--concurrency`, `--rpm`, `--review-threshold`, and `--auto-threshold`. The default review threshold is 0.50 and the eligibility threshold is 0.90.

External HTTPS endpoints require explicit approval before sending poem text. Set the input and output prices with `CATEGORIZATION_INPUT_USD_PER_MILLION` and `CATEGORIZATION_OUTPUT_USD_PER_MILLION`, then run the same command with `--estimate` to calculate a conservative byte-based token and cost ceiling for a single attempt per poem. This command makes no inference requests. After approval, use `--allow-external` and an approved `--max-cost` in USD. The limiter reserves cost for an attempt before sending it, accounts for retries, rejects redirects, and tracks reported usage. Store any `CATEGORIZATION_API_KEY` locally.

## Apply and recover

Only apply an approved report to its original database and taxonomy. The CLI applies eligible suggestions using additive slug updates. Lower-scoring entries stay in the review report. Reanalyze any poem that changed since review.

```sh
npm run categorize:poems -- --apply --run-id <run-id>
npm run categorize:poems -- --rollback --run-id <run-id>
npm run categorize:poems -- --confirm --run-id <run-id> --poem-id <id> --slug <slug>
```

Before applying or rolling back, the CLI writes and verifies a recoverable snapshot of the only field it can change, `categories`, along with the original IDs and canonical BSON fingerprints of all other fields. It compares the entire archive again after the operation. A transaction records the exact added associations in `poemCategorizationAudit` alongside the poem update. This requires a MongoDB replica set or sharded deployment. The audit collection records provenance, not category membership.

Rollback preserves original editorial assignments and explicit confirmations. Use `--confirm` when adopting an automated label as an editorial decision. If the poem or its category array changed since an application, rollback reports a conflict so an editor can resolve it. Later runs leave earlier associations in place and record only their own additions.

The initial report is a review checkpoint. The live taxonomy can remain visible even if the live database is missing its stored category definitions and assignments. Applying to production and selecting an external provider are separate decisions.
