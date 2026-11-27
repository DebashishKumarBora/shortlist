import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runRadar } from '../src/crawler/run.ts';
import { sampleBoards, sampleFetch } from '../scripts/sample-world.ts';
import { disallowed } from '../src/sources/http.ts';
import { jsonLdBlocks, embeddedBoards } from '../src/sources/site.ts';
import { workdayAge } from '../src/sources/ats.ts';

const root = path.resolve(import.meta.dirname, '..');

test('the full crawl runs on every source and builds the index', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-'));
  const now = 1_790_000_000;
  const opts = { root, outDir: path.join(dir, 'data'), stateFile: path.join(dir, 'state.gz'), boards: sampleBoards(), fetchImpl: sampleFetch(now), now, log: () => {} };
  const r1 = await runRadar(opts);
  assert.equal(r1.boardsFailed, 0);
  assert.ok(r1.jobs > 450, 'jobs ' + r1.jobs);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'meta.json'), 'utf8'));
  for (const src of ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee', 'workday', 'site', 'remotive', 'arbeitnow']) assert.ok(meta.bySource[src] > 0, 'missing ' + src);
  assert.ok(fs.readdirSync(path.join(dir, 'data', 'shards')).includes('in-data.json'));
  // Second run an hour later: nothing new, nothing lost, nothing re-fetched from detail pages.
  const r2 = await runRadar({ ...opts, now: now + 3700, fetchImpl: sampleFetch(now) });
  assert.equal(r2.added, 0);
  assert.equal(r2.details, 0);
  assert.equal(r2.jobs, r1.jobs);
});

test('robots.txt, JSON-LD and embedded boards', () => {
  assert.deepEqual(disallowed('User-agent: *\nDisallow: /admin\n\nUser-agent: ShortlistBot\nDisallow: /jobs/private', 'shortlistbot'), ['/jobs/private']);
  const html = '<script type="application/ld+json">{"@graph":[{"@type":"JobPosting","title":"Analyst"}]}</script><iframe src="https://boards.greenhouse.io/embed/job_board?for=acme"></iframe>';
  assert.equal(jsonLdBlocks(html).find((x) => x['@type'] === 'JobPosting')?.title, 'Analyst');
  assert.equal(embeddedBoards(html)[0]?.token, 'acme');
  assert.equal(workdayAge('Posted 3 Days Ago', 1000000), 1000000 - 3 * 86400);
});
