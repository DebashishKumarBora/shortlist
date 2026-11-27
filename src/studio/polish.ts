// Optional wording polish with the browser's own on-device AI (Chrome's Prompt API). Free, private, no key.
// It only ever suggests: the truth check runs on every suggestion, and you accept or discard it.
/* eslint-disable @typescript-eslint/no-explicit-any */

export type AiState = 'none' | 'available' | 'downloadable' | 'downloading' | 'unavailable';

const LM = (): any => (globalThis as any).LanguageModel;

const OPTS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

export async function aiState(): Promise<AiState> {
  const api = LM();
  if (!api || typeof api.availability !== 'function') return 'none';
  try {
    const a = await api.availability(OPTS);
    return a === 'available' || a === 'downloadable' || a === 'downloading' ? a : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

const RULES = [
  'You edit job application text.',
  'Rewrite the text so it reads clearly, confidently and professionally for the job named.',
  'Use only facts that appear in the text or in the facts list. Never add a skill, tool, employer, job title, degree, certificate, number, percentage or date.',
  'Keep every number exactly as written.',
  'Do not use long dashes. Use plain sentences.',
].join(' ');

/** Must be called from a click: the first use may download the model. */
export async function polish(kind: 'summary' | 'letter', text: string, context: { job: string; company: string; facts: string }, onProgress?: (pct: number) => void): Promise<string> {
  const api = LM();
  if (!api) throw new Error('On-device AI is not available in this browser.');
  const session = await api.create({
    ...OPTS,
    initialPrompts: [{ role: 'system', content: RULES + (kind === 'summary' ? ' This is a CV summary: two or three sentences, no "I", under 70 words.' : ' This is a cover letter paragraph: first person, warm and direct, under 120 words.') }],
    monitor(m: any) {
      m.addEventListener('downloadprogress', (e: any) => onProgress?.(Math.round((e.loaded || 0) * 100)));
    },
  });
  try {
    const prompt = 'Job: ' + context.job + (context.company ? ' at ' + context.company : '') + '\nFacts you may use:\n' + context.facts.slice(0, 3000) + '\n\nText to rewrite:\n' + text;
    const out = await session.prompt(prompt, {
      responseConstraint: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    });
    const parsed = JSON.parse(String(out));
    return String(parsed.text || '').replace(/\u2014/g, ', ').trim();
  } finally {
    session.destroy?.();
  }
}
