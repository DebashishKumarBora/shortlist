// Word lists used to judge CV writing the way recruiters do.

export const ACTION_VERBS = new Set(
  ('accelerated achieved acquired adapted added addressed administered advanced advised advocated aligned allocated analyzed analysed ' +
    'anticipated applied appointed architected arranged assembled assessed assigned attained audited authored automated balanced ' +
    'boosted briefed brought budgeted built calculated campaigned captured centralized chaired championed charted clarified ' +
    'closed coached collaborated collected combined commissioned communicated compiled completed composed computed conceived ' +
    'conceptualized condensed conducted consolidated constructed consulted contracted contributed controlled converted ' +
    'convinced coordinated corrected counseled crafted created cultivated curated cut debugged decreased defined delegated ' +
    'delivered demonstrated deployed designed detected determined developed devised diagnosed directed discovered dispatched ' +
    'documented doubled drafted drove earned edited educated elevated eliminated enabled encouraged engaged engineered enhanced ' +
    'ensured established estimated evaluated examined exceeded executed expanded expedited experimented explained explored ' +
    'facilitated finalized fixed forecasted formalized formed formulated fostered founded generated grew guided halved handled ' +
    'headed helped hired identified implemented improved incorporated increased influenced informed initiated innovated ' +
    'inspected inspired installed instituted instructed integrated interpreted interviewed introduced invented investigated ' +
    'launched led leveraged lifted lowered maintained managed mapped marketed maximized measured mediated mentored merged migrated ' +
    'minimized mobilized modeled modelled modernized monitored motivated navigated negotiated nurtured observed obtained onboarded ' +
    'opened operated optimized orchestrated organized originated outperformed overhauled oversaw owned partnered performed ' +
    'persuaded piloted pioneered planned positioned predicted prepared presented prevented prioritized processed procured produced ' +
    'programmed projected promoted proposed prototyped proved provided published purchased qualified quantified raised ranked ' +
    'rebuilt recommended reconciled recorded recruited redesigned reduced refactored refined reformed regulated rehabilitated ' +
    'reinforced released remodeled rendered reorganized repaired replaced reported represented researched resolved restored ' +
    'restructured retained revamped reviewed revised revitalized saved scaled scheduled screened secured segmented selected ' +
    'served set shaped shipped simplified sold solved spearheaded specified standardized steered streamlined strengthened ' +
    'structured succeeded supervised supported surpassed surveyed sustained synthesized systematized tailored targeted taught ' +
    'tested tracked trained transformed translated tripled troubleshot uncovered unified upgraded used utilized validated ' +
    'verified visualized won wrote ran cleaned hosted sourced answered drafted modelled scoped shortlisted pitched closed ' +
    'tuned benchmarked prospected qualified upsold cross-sold localized translated illustrated photographed filmed').split(/\s+/),
);

export const WEAK_STARTS = [
  'responsible for', 'worked on', 'working on', 'helped', 'assisted', 'involved in', 'duties included', 'tasked with',
  'in charge of', 'participated in', 'handled', 'did', 'was part of', 'part of', 'took part in', 'exposure to', 'worked as',
  'worked with', 'job included', 'my role', 'role included',
];

export const BUZZWORDS = [
  'hard-working', 'hardworking', 'hard working', 'team player', 'detail-oriented', 'detail oriented', 'go-getter', 'synergy',
  'results-driven', 'results driven', 'think outside the box', 'dynamic', 'self-motivated', 'self motivated', 'passionate',
  'motivated individual', 'proven track record', 'go-to person', 'best of breed', 'thought leader', 'value add', 'value-add',
  'rockstar', 'ninja', 'guru', 'out of the box', 'fast-paced', 'fast paced', 'go above and beyond', 'goal-oriented',
  'excellent communication skills', 'seasoned professional', 'perfectionist', 'enthusiastic', 'highly motivated', 'quick learner',
];

export function startsWithActionVerb(line: string): boolean {
  const w = line.trim().replace(/^[^A-Za-z]+/, '').split(/[\s,]+/)[0]?.toLowerCase() || '';
  return ACTION_VERBS.has(w);
}
