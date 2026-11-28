import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runRadar } from '../src/crawler/run.ts';
import { sampleBoards, sampleFetch } from '../scripts/sample-world.ts';
import { disallowed } from '../src/sources/http.ts';
import { jsonLdBlocks, embeddedBoards } from '../src/sources/site.ts';
import { workdayAge, workdayFocusFacet } from '../src/sources/ats.ts';
import { looksLikeCode, nameFromTitle } from '../src/crawler/run.ts';

const root = path.resolve(import.meta.dirname, '..');

test('the full crawl runs on every source and builds the index', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-'));
  const now = 1_790_000_000;
  const opts = { root, outDir: path.join(dir, 'data'), stateFile: path.join(dir, 'state.gz'), boards: sampleBoards(), fetchImpl: sampleFetch(now), now, log: () => {} };
  const r1 = await runRadar(opts);
  assert.equal(r1.boardsFailed, 0);
  assert.ok(r1.jobs > 450, 'jobs ' + r1.jobs);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'meta.json'), 'utf8'));
  for (const src of ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee', 'workday', 'site', 'remotive', 'arbeitnow', 'himalayas', 'remotejobs', 'workingnomads', 'jobicy', 'remoteok', 'fourdayweek']) assert.ok(meta.bySource[src] > 0, 'missing ' + src);
  assert.ok(fs.readdirSync(path.join(dir, 'data', 'shards')).includes('in-data.json'));
  // Company marks and pages: a site or logo slot for every company, never a job board, and the files that hold its jobs.
  const companies: string[] = meta.dict.companies;
  const logos: string[] = meta.dict.logos;
  assert.equal(logos.length, companies.length);
  assert.ok(logos.filter(Boolean).length > 5, 'company sites found: ' + logos.filter(Boolean).length);
  assert.ok(logos.every((l) => !l || /^https:\/\//.test(l) || !/greenhouse|lever|ashby|workday|smartrecruiters|workable|recruitee/.test(l)), 'no applicant tracking system as a company site');
  const coIndex = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'companies.json'), 'utf8'));
  assert.equal(coIndex.list.length, companies.length);
  const shardFiles = new Set(fs.readdirSync(path.join(dir, 'data', 'shards')));
  for (const [n, keys] of coIndex.list as [number, string][]) {
    assert.ok(n > 0);
    for (const k of keys.split(',')) assert.ok(shardFiles.has(k + '.json'), 'shard ' + k);
  }
  // Where-you-can-apply counts, and the evidence behind remote jobs.
  const fit = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'fit.json'), 'utf8'));
  assert.ok(fit.c.IN.n > 50, 'India jobs ' + fit.c.IN.n);
  assert.ok(fit.anywhere.n > 5, 'anywhere ' + fit.anywhere.n);
  assert.ok(fit.unclear.n > 0, 'unclear ' + fit.unclear.n);
  assert.ok(fit.c.US.n > 0);
  assert.ok(Object.keys(fit.c.IN.where).some((k) => k.startsWith('city:')), 'India cities');
  assert.ok(fit.c.IN.where['remote:IN'] > 0, 'remote jobs open to India');
  assert.ok(fit.c.IN.h > 0 && fit.c.IN.h < fit.c.IN.n);
  const details = fs.readdirSync(path.join(dir, 'data', 'detail')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, 'data', 'detail', f), 'utf8')));
  const ev = details.flatMap((d) => Object.values(d) as { ev?: string }[]).filter((d) => d.ev);
  // The sentence that decided who can apply is kept as proof: a US limit, and a refusal of India.
  assert.ok(ev.some((d) => /authorized to work in the United States|located in Canada or the US|anywhere in the United States/.test(d.ev!)), 'evidence quotes kept');
  assert.ok(ev.some((d) => /not able to hire in India/.test(d.ev!)), 'refusal quotes kept');
  // The focus pass found the Workday site's India filter and saved it.
  const state = (await import('../src/crawler/state.ts')).loadState(opts.stateFile);
  const wdBoard = Object.entries(state.boards).find(([k]) => k.startsWith('workday:'));
  assert.equal(wdBoard?.[1].fx?.p, 'locationCountry');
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

test('company names for boards known only by a code', () => {
  assert.equal(looksLikeCode('alphagrepsecurities', 'alphagrepsecurities'), true);
  assert.equal(looksLikeCode('Uobgroup', 'uobgroup|wd3|uobexternal'), true);
  assert.equal(looksLikeCode('Razorpay', 'razorpaysoftwareprivatelimited'), false);
  assert.equal(looksLikeCode('Dun & Bradstreet', 'dnb'), false);
  assert.equal(nameFromTitle('<html><head><title>JumpCloud</title></head></html>'), 'JumpCloud');
  assert.equal(nameFromTitle('<title>Jobs at Plane</title>'), 'Plane');
  assert.equal(nameFromTitle('<title>Acme Careers</title>'), 'Acme');
  assert.equal(nameFromTitle('<title>Mindtickle - Jobs</title>'), 'Mindtickle');
  assert.equal(nameFromTitle('<meta property="og:title" content="Atlan"><title>Jobs</title>'), 'Atlan');
  assert.equal(nameFromTitle('<title>Jobs</title>'), undefined);
  assert.equal(nameFromTitle('<title>404 Not Found</title>'), undefined);
});

test('Workday focus filter: country filter first, city filters as a fallback', () => {
  const countryFirst = workdayFocusFacet([{ facetParameter: 'locationMainGroup', values: [{ facetParameter: 'locationCountry', values: [{ descriptor: 'India', id: 'IN1', count: 9 }, { descriptor: 'Germany', id: 'DE1', count: 4 }] }, { facetParameter: 'locations', values: [{ descriptor: 'Pune', id: 'P1', count: 2 }] }] }], ['IN']);
  assert.deepEqual(countryFirst, { p: 'locationCountry', ids: ['IN1'] });
  const citiesOnly = workdayFocusFacet([{ facetParameter: 'locations', values: [{ descriptor: 'IND - Bengaluru', id: 'B1', count: 3 }, { descriptor: 'Hyderabad, Telangana', id: 'H1', count: 2 }, { descriptor: 'Austin, TX', id: 'A1', count: 7 }, { descriptor: 'India Remote', id: 'R1', count: 1 }] }, { facetParameter: 'remoteType', values: [{ descriptor: 'India', id: 'X', count: 1 }] }], ['IN']);
  assert.equal(citiesOnly.p, 'locations');
  assert.deepEqual(citiesOnly.ids?.sort(), ['B1', 'H1', 'R1']);
  assert.deepEqual(workdayFocusFacet(undefined, ['IN']), {});
});
