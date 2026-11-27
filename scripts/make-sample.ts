// Builds demo data from the pretend market, using the real crawler and index code.
import path from 'node:path';
import fs from 'node:fs';
import { runRadar } from '../src/crawler/run.ts';
import { sampleBoards, sampleFetch } from './sample-world.ts';

const root = process.cwd();
const out = path.resolve(process.argv[2] || 'dist/site/data');
const stateFile = path.join(root, '.radar', 'sample-state.json.gz');
fs.rmSync(stateFile, { force: true });
const now = Math.floor(Date.now() / 1000);
const report = await runRadar({
  root,
  outDir: out,
  stateFile,
  boards: sampleBoards(),
  fetchImpl: sampleFetch(now),
  now,
  sample: true,
  config: { timeBudgetMinutes: 5, concurrency: 8 },
  log: () => {},
});
fs.rmSync(stateFile, { force: true });
console.log('Sample data: ' + report.jobs + ' jobs in ' + out);
