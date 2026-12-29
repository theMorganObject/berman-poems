import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { digest, noUsage, type Classification, type TaxonomyEntry, type Usage } from './model.ts';

export const reportRoot = join('reports', 'categorization');

export interface Selection {
  poemKey: string;
  contentHash: string;
  canonicalHash: string;
}

export interface ReportRow {
  poemKey: string;
  classification: Classification;
}

export interface RunManifest {
  schema: 1;
  runId: string;
  startedAt: string;
  completedAt?: string;
  classifierVersion: string;
  database: string;
  source: string;
  taxonomyHash: string;
  provider: { kind: string; model: string; identity: string };
  review: number;
  auto: number;
  selection: Selection[];
  resultsHash?: string;
}

export function runDirectory(runId: string): string {
  if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(runId)) throw new Error('Use the UUID from a classification report.');
  return join(reportRoot, runId);
}

export async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

export async function readOptional<T>(path: string): Promise<T | undefined> {
  try { return await readJson<T>(path); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

export async function writePrivate(path: string, content: string): Promise<void> {
  const temporary = path + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, content, { mode: 0o600, flag: 'wx' });
  await rename(temporary, path);
}

export function writeJson(path: string, data: unknown) {
  return writePrivate(path, JSON.stringify(data, null, 2) + '\n');
}

function resultsFingerprint(rows: ReportRow[]): string {
  // Fingerprint the JSON representation so optional undefined fields cannot affect verification.
  return digest(JSON.parse(JSON.stringify(rows)));
}

export async function beginRun(manifest: RunManifest) {
  const dir = runDirectory(manifest.runId);
  await mkdir(reportRoot, { recursive: true, mode: 0o700 });
  await mkdir(dir, { mode: 0o700 });
  await writeJson(join(dir, 'manifest.json'), manifest);
  return dir;
}

export function validateRows(manifest: RunManifest, rows: ReportRow[], requireComplete = false) {
  if (!Array.isArray(rows)) throw new Error('The report results are invalid.');
  const selected = new Map(manifest.selection.map((row) => [row.poemKey, row]));
  const seen = new Set<string>();
  for (const row of rows) {
    const planned = selected.get(row.poemKey);
    if (!planned || seen.has(row.poemKey) || row.classification.contentHash !== planned.contentHash
      || row.classification.canonicalHash !== planned.canonicalHash
      || row.classification.classifierVersion !== manifest.classifierVersion) {
      throw new Error('The report results do not match their run manifest.');
    }
    seen.add(row.poemKey);
  }
  if (requireComplete && (seen.size !== selected.size || !manifest.completedAt || resultsFingerprint(rows) !== manifest.resultsHash)) {
    throw new Error('The report must be completed and match its fingerprint before it can be applied.');
  }
}

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    requests: a.requests + b.requests,
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    costUsd: a.costUsd + b.costUsd,
    unreportedUsage: a.unreportedUsage + b.unreportedUsage,
  };
}

export function aggregateUsage(rows: ReportRow[]): Usage {
  return rows.reduce((sum, { classification: { usage } }) => addUsage(sum, usage), noUsage());
}

function csvCell(value: string | number | undefined): string {
  const text = String(value ?? '');
  // Prevent formula evaluation when a reviewer opens the report in a spreadsheet.
  return '"' + (/^(?:[\s]*[=+\-@]|[\t\r\n])/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
}

export async function finishRun(
  dir: string, manifest: RunManifest, rows: ReportRow[], taxonomy: readonly TaxonomyEntry[],
  completedAt = new Date().toISOString(),
) {
  const distribution = new Map<string, { eligible: number; review: number }>();
  let eligible = 0;
  let review = 0;
  let noMatch = 0;
  let failures = 0;
  let duplicates = 0;
  const csv = [['Poem ID', 'Poem number', 'Title', 'Date', 'Suggested category', 'Confidence', 'Rationale', 'Review status']];
  for (const { classification } of rows) {
    const { poemId, title, number, date, suggestions, duplicateSuggestions, error } = classification;
    const prefix = [poemId, String(number ?? ''), title, date ?? ''];
    duplicates += duplicateSuggestions;
    if (error) {
      failures++;
      csv.push([...prefix, '', '', error, 'failed']);
      continue;
    }
    if (!suggestions.length) {
      noMatch++;
      csv.push([...prefix, '', '', '', 'no suitable category']);
    }
    for (const { slug, confidence, rationale } of suggestions) {
      const bucket = distribution.get(slug) ?? { eligible: 0, review: 0 };
      const automated = confidence >= manifest.auto;
      if (automated) { eligible++; bucket.eligible++; } else { review++; bucket.review++; }
      distribution.set(slug, bucket);
      csv.push([...prefix, slug, String(confidence), rationale, automated ? 'eligible' : 'needs review']);
    }
  }

  const usage = aggregateUsage(rows);
  const elapsed = (Date.parse(completedAt) - Date.parse(manifest.startedAt)) / 1000;
  const summary = [
    '# Poem categorization review',
    '',
    'The report is a dry run. Suggested assignments are awaiting review.',
    '',
    '| Measure | Count |',
    '| --- | ---: |',
    '| Poems analyzed | ' + rows.length + ' |',
    '| Successful classifications | ' + (rows.length - failures) + ' |',
    '| Poems with no suitable category | ' + noMatch + ' |',
    '| Eligible assignments | ' + eligible + ' |',
    '| Suggestions awaiting editorial review | ' + review + ' |',
    '| Failed classifications | ' + failures + ' |',
    '| Duplicate suggestions prevented | ' + duplicates + ' |',
    '| Cached results | ' + rows.filter(({ classification }) => classification.cacheHit).length + ' |',
    '| Processing time | ' + elapsed.toFixed(1) + ' seconds |',
    '',
    '## Classification policy',
    '',
    'Model ' + manifest.provider.model + ' (' + manifest.provider.kind + '). Review begins at ' + manifest.review.toFixed(2)
      + ' and eligibility begins at ' + manifest.auto.toFixed(2) + '. These are heuristic scores.',
    '',
    '## Category distribution',
    '',
    '| Category | Eligible | Review |',
    '| --- | ---: | ---: |',
    ...taxonomy.flatMap(({ name, slug }) => {
      const bucket = distribution.get(slug);
      return bucket ? ['| ' + name.replaceAll('|', '\\|') + ' (' + slug + ') | ' + bucket.eligible + ' | ' + bucket.review + ' |'] : [];
    }),
    '',
    '## Inference usage',
    '',
    '| Measure | Count |',
    '| --- | ---: |',
    '| Requests | ' + usage.requests + ' |',
    '| Reported input tokens | ' + usage.inputTokens + ' |',
    '| Reported output tokens | ' + usage.outputTokens + ' |',
    '| Requests without reported usage | ' + usage.unreportedUsage + ' |',
    '| Cost including reserved estimates | $' + usage.costUsd.toFixed(6) + ' USD |',
    '',
  ].join('\n');

  await writeJson(join(dir, 'results.json'), rows);
  await writePrivate(join(dir, 'review.csv'), csv.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n');
  await writePrivate(join(dir, 'summary.md'), summary);
  await writeJson(join(dir, 'manifest.json'), { ...manifest, completedAt, resultsHash: resultsFingerprint(rows) });
  return { poems: rows.length, eligible, review, failures, noMatch };
}
