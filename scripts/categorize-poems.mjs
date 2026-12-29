import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { parseArgs } from 'node:util';
import { MongoClient, MongoError, ServerApiVersion } from 'mongodb';
import { keywordSuggestions } from '../src/lib/categorization/keywords.ts';
import {
  AUTO_THRESHOLD, CLASSIFIER_VERSION, REVIEW_THRESHOLD, canonicalHash, classificationHash, digest, existingSlugs,
  idKey, literaryInput, mergeSuggestions, noUsage, thresholds, validateSuggestions,
} from '../src/lib/categorization/model.ts';
import { semanticProvider } from '../src/lib/categorization/provider.ts';
import {
  addUsage, aggregateUsage, beginRun, finishRun, readJson, readOptional, reportRoot, runDirectory, validateRows, writeJson,
} from '../src/lib/categorization/reports.ts';
import {
  applyClassification, authoritativeTaxonomy, confirmAssignment, listReceipts, readSources, rollbackClassification,
  selectSources, snapshot, sourceIdentity, verifySnapshot,
} from '../src/lib/categorization/store.ts';

const { values } = parseArgs({
  options: {
    'dry-run': { type: 'boolean' }, apply: { type: 'boolean' }, rollback: { type: 'boolean' },
    confirm: { type: 'boolean' }, resume: { type: 'boolean' }, estimate: { type: 'boolean' },
    'run-id': { type: 'string' }, 'poem-id': { type: 'string' }, slug: { type: 'string' },
    limit: { type: 'string' }, 'uncategorized-only': { type: 'boolean' },
    'batch-size': { type: 'string' }, concurrency: { type: 'string' }, rpm: { type: 'string' },
    'review-threshold': { type: 'string' }, 'auto-threshold': { type: 'string' },
    provider: { type: 'string' }, 'allow-external': { type: 'boolean' }, 'max-cost': { type: 'string' },
  },
});

for (const file of ['.env.local', '.env']) {
  try { loadEnvFile(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function numeric(value, fallback, label, { min = 1, whole = true } = {}) {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isFinite(parsed) || parsed < min || (whole && !Number.isSafeInteger(parsed))) {
    throw new Error('Invalid ' + label + '.');
  }
  return parsed;
}

function checkOptions() {
  const modes = [values.apply, values.rollback, values.confirm, values.resume, values.estimate].filter(Boolean);
  if (modes.length > 1 || (values['dry-run'] && (values.apply || values.rollback || values.confirm))) {
    throw new Error('Choose one operation.');
  }
  if (Boolean(values['run-id']) !== Boolean(values.resume || values.apply || values.rollback || values.confirm)) {
    throw new Error('Use --run-id with --resume, --apply, --rollback or --confirm.');
  }
  if (values.confirm && (!values['poem-id'] || !values.slug)) throw new Error('Confirmation requires --poem-id and --slug.');
  if (values.apply || values.rollback || values.confirm) {
    const allowed = new Set(['apply', 'rollback', 'confirm', 'run-id', ...(values.confirm ? ['poem-id', 'slug'] : [])]);
    if (Object.keys(values).some((key) => !allowed.has(key))) throw new Error('Apply, rollback and confirmation use the recorded run without analysis overrides.');
  } else if (values.slug || (values['poem-id'] && (values.limit || values['uncategorized-only']))
      || (values.resume && (values.limit || values['poem-id'] || values['uncategorized-only']
        || values['auto-threshold'] || values['review-threshold']))) {
    throw new Error('Choose one poem or a corpus selection. A resumed run keeps its original selection and thresholds.');
  }
}

function providerFor(taxonomy) {
  const { CATEGORIZATION_BASE_URL, CATEGORIZATION_MODEL, CATEGORIZATION_API_KEY } = process.env;
  const name = values.provider ?? (CATEGORIZATION_BASE_URL ? 'semantic' : 'keywords');
  if (name === 'keywords') {
    if (values.estimate || values['allow-external'] || values['max-cost']) throw new Error('External cost options require the semantic provider.');
    return { kind: 'keywords', model: 'deterministic rules', identity: 'keywords-' + CLASSIFIER_VERSION };
  }
  if (name !== 'semantic' || !CATEGORIZATION_BASE_URL || !CATEGORIZATION_MODEL) {
    throw new Error('Use --provider=keywords or configure CATEGORIZATION_BASE_URL and CATEGORIZATION_MODEL for --provider=semantic.');
  }
  const price = (name) => process.env[name] === undefined ? undefined : Number(process.env[name]);
  return semanticProvider({
    endpoint: CATEGORIZATION_BASE_URL, model: CATEGORIZATION_MODEL, key: CATEGORIZATION_API_KEY,
    estimateOnly: values.estimate, allowExternal: values['allow-external'] === true,
    inputPrice: price('CATEGORIZATION_INPUT_USD_PER_MILLION'), outputPrice: price('CATEGORIZATION_OUTPUT_USD_PER_MILLION'),
    maxCost: values['max-cost'] === undefined ? undefined : Number(values['max-cost']),
    rpm: numeric(values.rpm, 30, 'requests per minute'),
    maxOutputTokens: numeric(process.env.CATEGORIZATION_MAX_OUTPUT_TOKENS, 500, 'model output limit'),
    timeoutMs: numeric(process.env.CATEGORIZATION_TIMEOUT_MS, 180000, 'provider timeout'),
  }, taxonomy);
}

function checkManifest(manifest, runId, source) {
  if (manifest.schema !== 1 || manifest.runId !== runId || manifest.source !== source
      || !Array.isArray(manifest.selection) || new Set(manifest.selection.map((row) => row.poemKey)).size !== manifest.selection.length) {
    throw new Error('The recorded run is invalid or belongs to another database.');
  }
  thresholds(manifest.review, manifest.auto);
}

async function analyze(db, source) {
  const taxonomy = await authoritativeTaxonomy(db);
  const taxonomyHash = digest(taxonomy);
  const provider = providerFor(taxonomy);
  const modelInfo = { kind: provider.kind, model: provider.model, identity: provider.identity };
  let manifest;
  let dir;
  let existing = [];
  let rows;
  if (values.resume) {
    dir = runDirectory(values['run-id']);
    manifest = await readJson(join(dir, 'manifest.json'));
    checkManifest(manifest, values['run-id'], source);
    if (manifest.taxonomyHash !== taxonomyHash || manifest.provider.identity !== provider.identity
        || manifest.classifierVersion !== CLASSIFIER_VERSION) {
      throw new Error('The taxonomy, classifier or provider changed. Start a new run.');
    }
    existing = await readOptional(join(dir, 'results.json')) ?? [];
    validateRows(manifest, existing, Boolean(manifest.completedAt));
    if (provider.kind === 'external') provider.accountForPriorSpend(aggregateUsage(existing).costUsd);
    const successful = new Set(existing.filter(({ classification }) => !classification.error).map(({ poemKey }) => poemKey));
    rows = await readSources(db, manifest.selection.filter(({ poemKey }) => !successful.has(poemKey)).map(({ poemKey }) => poemKey));
  } else {
    const limit = values.limit !== undefined ? numeric(values.limit, 50, 'sample size') : values['uncategorized-only'] ? undefined : 50;
    rows = await selectSources(db, { limit, uncategorized: values['uncategorized-only'], poemId: values['poem-id'] });
    if (values.estimate) {
      const estimate = rows.map(provider.estimate).reduce((total, quote) => ({
        inputTokenCeiling: total.inputTokenCeiling + quote.inputTokenCeiling,
        outputTokenCeiling: total.outputTokenCeiling + quote.outputTokenCeiling,
        costUsd: total.costUsd + quote.costUsd,
      }), { inputTokenCeiling: 0, outputTokenCeiling: 0, costUsd: 0 });
      console.log(JSON.stringify({ poems: rows.length, provider: modelInfo.kind, model: modelInfo.model, oneAttemptPerPoem: estimate }, null, 2));
      return;
    }
    const review = numeric(values['review-threshold'], REVIEW_THRESHOLD, 'review threshold', { min: 0.5, whole: false });
    const auto = numeric(values['auto-threshold'], AUTO_THRESHOLD, 'automation threshold', { min: 0.5, whole: false });
    thresholds(review, auto);
    manifest = {
      schema: 1, runId: randomUUID(), startedAt: new Date().toISOString(), classifierVersion: CLASSIFIER_VERSION,
      database: db.databaseName, source, taxonomyHash, provider: modelInfo, review, auto,
      selection: rows.map((poem) => ({ poemKey: idKey(poem._id), contentHash: classificationHash(poem), canonicalHash: canonicalHash(poem) })),
    };
    dir = await beginRun(manifest);
  }
  const batchSize = numeric(values['batch-size'], 10, 'batch size');
  const concurrency = numeric(values.concurrency, 2, 'concurrency');
  const complete = new Map(existing.map((row) => [row.poemKey, row]));
  const sourceByKey = new Map(rows.map((poem) => [idKey(poem._id), poem]));
  const pending = manifest.selection.filter(({ poemKey }) => !complete.has(poemKey) || complete.get(poemKey).classification.error);
  const cacheDir = join(reportRoot, '_cache');
  if (provider.kind !== 'keywords') await mkdir(cacheDir, { recursive: true, mode: 0o700 });

  async function classify(selected) {
    const poem = sourceByKey.get(selected.poemKey);
    const already = poem ? existingSlugs(poem, taxonomy) : [];
    let usage = noUsage();
    let cached = false;
    let error;
    let semantic = [];
    if (!poem || classificationHash(poem) !== selected.contentHash || canonicalHash(poem) !== selected.canonicalHash) {
      error = 'The selected poem changed or disappeared. Generate a fresh report for this poem.';
    } else if (provider.kind !== 'keywords') {
      const key = digest([CLASSIFIER_VERSION, provider.identity, taxonomyHash, selected.contentHash]);
      const path = join(cacheDir, key + '.json');
      const hit = await readOptional(path);
      if (hit) {
        semantic = validateSuggestions(hit, taxonomy);
        cached = true;
      } else {
        const result = await provider.analyze(poem);
        semantic = result.suggestions;
        usage = result.usage;
        error = result.error;
        if (!error) await writeJson(path, { suggestions: semantic });
      }
    }
    const { suggestions, duplicates } = mergeSuggestions(
      [...(poem ? keywordSuggestions(poem, taxonomy) : []), ...semantic], already, taxonomy, manifest.review,
    );
    return {
      poemKey: selected.poemKey,
      classification: {
        poemId: poem ? String(poem._id) : selected.poemKey.replace(/^(object|string):/, ''),
        title: poem?.title ?? '', number: poem?.poemNumber, date: poem ? literaryInput(poem).date : undefined,
        classifierVersion: CLASSIFIER_VERSION, classifiedAt: new Date().toISOString(), contentHash: selected.contentHash,
        canonicalHash: selected.canonicalHash, existing: already, suggestions, duplicateSuggestions: duplicates, cacheHit: cached, usage, error,
      },
    };
  }

  const orderedResults = () => manifest.selection.flatMap(({ poemKey }) => complete.get(poemKey) ?? []);
  console.log('Run ' + manifest.runId + ' · ' + manifest.selection.length + ' selected poems · ' + provider.kind);
  for (let start = 0; start < pending.length; start += batchSize) {
    const batch = pending.slice(start, start + batchSize);
    for (let chunk = 0; chunk < batch.length; chunk += concurrency) {
      const results = await Promise.all(batch.slice(chunk, chunk + concurrency).map(classify));
      for (const result of results) {
        const prior = complete.get(result.poemKey);
        if (prior) result.classification.usage = addUsage(prior.classification.usage, result.classification.usage);
        complete.set(result.poemKey, result);
      }
      await writeJson(join(dir, 'results.json'), orderedResults());
    }
    console.log('Processed ' + Math.min(start + batchSize, pending.length) + ' of ' + pending.length + ' pending poems.');
  }
  const summary = await finishRun(dir, manifest, orderedResults(), taxonomy);
  console.log(JSON.stringify({ runId: manifest.runId, ...summary, reports: dir }, null, 2));
  if (summary.failures) process.exitCode = 1;
}

async function writeRun(client, db, source) {
  const runId = values['run-id'];
  const dir = runDirectory(runId);
  const manifest = await readJson(join(dir, 'manifest.json'));
  checkManifest(manifest, runId, source);
  const rows = await readJson(join(dir, 'results.json'));
  validateRows(manifest, rows, true);

  if (values.confirm) {
    const [poem] = await selectSources(db, { poemId: values['poem-id'] });
    const result = await confirmAssignment(client, db, runId, idKey(poem._id), values.slug);
    console.log(JSON.stringify(result));
    return;
  }

  const taxonomy = values.apply ? await authoritativeTaxonomy(db) : [];
  if (values.apply && digest(taxonomy) !== manifest.taxonomyHash) throw new Error('The stored taxonomy changed. Generate a fresh report.');
  if (values.apply) {
    for (const { classification } of rows) validateSuggestions(classification, taxonomy);
  }

  const operation = values.apply ? 'apply' : 'rollback';
  const mark = join(dir, operation + '-' + randomUUID());
  await mkdir(mark, { mode: 0o700 });
  const before = await snapshot(db);
  const beforePath = join(mark, 'before.json');
  await writeJson(beforePath, { source, snapshotHash: digest(before), poems: before });
  const recovery = await readJson(beforePath);
  if (recovery.source !== source || recovery.snapshotHash !== digest(before) || digest(recovery.poems) !== recovery.snapshotHash) {
    throw new Error('Could not verify the category recovery snapshot.');
  }

  const operations = [];
  let failure;
  try {
    if (values.apply) {
      for (const { poemKey, classification } of rows) operations.push(await applyClassification(
        client, db, runId, poemKey, classification, taxonomy, manifest.taxonomyHash,
        manifest.provider.kind + '/' + manifest.provider.model, manifest.auto,
      ));
      if (digest(await authoritativeTaxonomy(db)) !== manifest.taxonomyHash) {
        throw new Error('Critical integrity failure: the taxonomy changed during application.');
      }
    } else {
      for (const { poemKey } of await listReceipts(db, runId)) {
        operations.push(await rollbackClassification(client, db, runId, poemKey));
      }
    }
  } catch (error) {
    failure = error;
  }

  let after;
  let verified = false;
  try {
    after = await snapshot(db);
    verifySnapshot(before, after, operations);
    verified = true;
  } catch (error) {
    failure = error;
  }
  const conflicts = operations.filter(({ status }) => status === 'conflict' || status === 'stale').length;
  await writeJson(join(mark, 'result.json'), {
    operation, runId, at: new Date().toISOString(), verified, conflicts, operations,
    afterHash: after ? digest(after) : undefined, failure: failure ? errorText(failure) : undefined,
  });
  console.log(JSON.stringify({ operation, runId, checked: operations.length, conflicts, verified, report: mark,
    changed: operations.reduce((sum, row) => sum + (row.added?.length ?? 0) + (row.removed?.length ?? 0), 0) }, null, 2));
  if (failure) throw failure;
  if (conflicts) process.exitCode = 1;
}

function errorText(error) {
  if (error instanceof MongoError) return 'MongoDB operation failed: ' + (error.code ?? error.name);
  return error instanceof Error ? error.message : 'Unexpected categorization error.';
}

let client;
try {
  checkOptions();
  if (!process.env.MONGODB_URI) throw new Error('Set MONGODB_URI for the intended archive database.');
  client = new MongoClient(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 6000,
    serverApi: { version: ServerApiVersion.v1, strict: true },
  });
  const db = client.db(process.env.MONGODB_DB || 'poetry_db');
  const source = sourceIdentity(client, db);
  if (values.apply || values.rollback || values.confirm) await writeRun(client, db, source);
  else await analyze(db, source);
} catch (error) {
  console.error(errorText(error));
  process.exitCode = 1;
} finally {
  await client?.close();
}
