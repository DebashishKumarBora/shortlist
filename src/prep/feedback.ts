// Feedback on a practice answer, from the words alone: length and pace, filler words, whether a "tell me about a
// time" answer has its situation, task, action and result, a number to show the result, and the job's skills.
export interface Feedback {
  words: number;
  secs: number;
  wpm: number;
  fillers: { word: string; n: number }[];
  fillerRate: number;
  star: { situation: boolean; task: boolean; action: boolean; result: boolean };
  numbers: number;
  skills: string[];
  /** "I" said for every "we": owning your part. */
  iRatio: number;
  score: number;
  good: string[];
  tips: string[];
}

const FILLERS = ['um', 'uh', 'erm', 'like', 'you know', 'basically', 'actually', 'sort of', 'kind of', 'i mean', 'literally', 'so yeah'];

const SITUATION = /\b(when|while|at (my|our|the) (last|previous|current|old) (job|company|role|team)|in my (last|previous|current|first) (role|job|team)|last (year|quarter|month)|the (situation|problem|challenge|issue) was|we had|there was|our (team|company|client) (had|was|needed))\b/i;
const TASK = /\b(my (job|task|goal|role|responsibility|aim) was|i (had|needed|was asked|was responsible|was tasked|was hired) to|the goal was|we needed to|i had to|i set out to)\b/i;
const ACTION = /\b(i (built|led|created|wrote|designed|set up|ran|talked|spoke|met|analy[sz]ed|decided|proposed|changed|started|organi[sz]ed|worked|made|used|automated|fixed|tested|launched|introduced|rewrote|negotiated|trained|asked|called|reviewed|mapped|planned|split|moved))\b/i;
const RESULT = /\b(as a result|result(ed)? in|which (led|meant|cut|saved|grew|increased|reduced|helped)|in the end|by the end|so that|increase[ds]?|reduce[ds]?|grew|saved|cut|improved|went (up|down) from|went from|doubled|halved|on time|ahead of)\b|\d+ ?(%|percent)/i;
const NUMBER = /(?:^|[^\w])(\d[\d,.]*)\s*(%|percent|k\b|lakh|crore|million|hours?|days?|weeks?|months?|x\b|times\b|people|customers|users|clients)?/gi;
// Spoken numbers: "two days", "twenty minutes", "doubled". "One" alone is too common to count.
const NUMBER_WORD = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|millions?|lakhs?|crores?|half|halved|doubled|tripled|twice|percent)\b/gi;

function count(text: string, phrase: string): number {
  const re = new RegExp('(^|[^a-z])' + phrase.replace(/ /g, '\\s+') + '(?=[^a-z]|$)', 'gi');
  return (text.match(re) || []).length;
}

/**
 * secs: how long you spoke (0 when typed). skills: the job's skills by name. behavioral: a "tell me about a time"
 * question, where structure matters most.
 */
export function feedback(answer: string, secs: number, o: { skills?: string[]; behavioral?: boolean } = {}): Feedback {
  const text = ' ' + String(answer || '').replace(/\s+/g, ' ').trim() + ' ';
  const lower = text.toLowerCase();
  const words = (text.match(/[A-Za-z0-9'%-]+/g) || []).length;
  const wpm = secs >= 10 ? Math.round(words / (secs / 60)) : 0;
  const fillers = FILLERS.map((w) => ({ word: w, n: count(lower, w) })).filter((f) => f.n > 0).sort((a, b) => b.n - a.n);
  // "Like" is a filler only when it is not a verb: "I like data" keeps it. A rough guard.
  const likeVerb = count(lower, 'i like') + count(lower, 'would like') + count(lower, 'we like');
  const fill = fillers.reduce((n, f) => n + f.n, 0) - Math.min(likeVerb, fillers.find((f) => f.word === 'like')?.n || 0);
  const fillerRate = words ? fill / words : 0;
  const star = { situation: SITUATION.test(text), task: TASK.test(text), action: ACTION.test(text), result: RESULT.test(text) };
  const numbers = (text.match(NUMBER) || []).length + (text.match(NUMBER_WORD) || []).length;
  const skills = (o.skills || []).filter((s) => s.length > 1 && new RegExp('(^|[^a-z0-9])' + s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[^a-z0-9]|$)').test(lower));
  const iCount = count(lower, 'i') + count(lower, "i'm") + count(lower, "i've") + count(lower, 'my');
  const weCount = count(lower, 'we') + count(lower, "we're") + count(lower, 'our');
  const iRatio = weCount ? iCount / weCount : iCount ? 9 : 0;

  let score = 100;
  const good: string[] = [];
  const tips: string[] = [];
  if (words < 40) {
    score -= 30;
    tips.push('Say more: a strong answer runs about one to two minutes, roughly 150 to 300 words.');
  } else if (words < 90) {
    score -= 12;
    tips.push('A little short. Add what you did and what changed because of it.');
  } else if (words > 380) {
    score -= 10;
    tips.push('Long. Aim to finish within two minutes, then let them ask for more.');
  } else good.push('A good length.');
  if (wpm) {
    if (wpm > 185) {
      score -= 10;
      tips.push('Fast, about ' + wpm + ' words a minute. Slow down to around 140.');
    } else if (wpm < 95) {
      score -= 5;
      tips.push('Slow, about ' + wpm + ' words a minute. Practising once more usually speeds it up.');
    } else good.push('A clear pace, about ' + wpm + ' words a minute.');
  }
  if (fillerRate > 0.04) {
    score -= 15;
    tips.push('Many filler words (' + fillers.slice(0, 3).map((f) => '"' + f.word + '" ' + f.n).join(', ') + '). A short pause sounds more sure than "um".');
  } else if (fillerRate > 0.015) {
    score -= 6;
    tips.push('A few filler words: ' + fillers.slice(0, 2).map((f) => '"' + f.word + '"').join(' and ') + '.');
  } else if (words >= 40) good.push('Almost no filler words.');
  if (o.behavioral) {
    const missing = (['situation', 'task', 'action', 'result'] as const).filter((k) => !star[k]);
    score -= missing.length * 8;
    if (!missing.length) good.push('Situation, task, action and result: all there.');
    else tips.push('Missing the ' + missing.join(' and ') + '. Tell it in order: what was going on, what you had to do, what you did, what changed.');
    if (!numbers) {
      score -= 10;
      tips.push('Add a number to the result: how much, how many, how fast, or how often.');
    } else good.push('The result has a number.');
    if (weCount > 2 && iRatio < 0.5) {
      score -= 6;
      tips.push('Lots of "we". Say what you did yourself: "I set up", "I decided".');
    }
  }
  if (o.skills?.length && words >= 40) {
    if (skills.length) good.push('Mentions ' + skills.slice(0, 3).join(', ') + ' from the job.');
    else {
      score -= 5;
      tips.push('Name a skill the job asks for, where it is true: ' + o.skills.slice(0, 3).join(', ') + '.');
    }
  }
  return { words, secs, wpm, fillers, fillerRate, star, numbers, skills, iRatio, score: Math.max(0, Math.min(100, Math.round(score))), good, tips };
}
