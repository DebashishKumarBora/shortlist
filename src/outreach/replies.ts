// Reads a reply the way you would: is it an interview, a polite no, a request to stop, a bounce or an out of office
// message? The mailer in your Google account runs this same code on new replies, and Shortlist acts on the answer:
// an interview moves the job on your tracker, a "please stop" ends every later email to that address.

export type ReplyKind = 'interview' | 'positive' | 'negative' | 'optout' | 'auto' | 'bounce' | 'other';

export interface ReplyRead {
  kind: ReplyKind;
  /** The words that decided it, for the "why" line. */
  why: string;
}

export const REPLY_LABEL: Record<ReplyKind, string> = {
  interview: 'Wants to talk',
  positive: 'Friendly reply',
  negative: 'Not moving forward',
  optout: 'Asked not to be contacted',
  auto: 'Automatic reply',
  bounce: 'Bounced',
  other: 'Replied',
};

const BOUNCE_FROM = /\b(mailer-daemon|postmaster|mail delivery (subsystem|system)|microsoftexchange)\b/i;
const BOUNCE = /\b(delivery status notification|delivery has failed|delivery incomplete|address not found|(wasn'?t|was not|could not be|couldn'?t be) delivered|undeliverable|mailbox (unavailable|not found|full|does not exist)|user unknown|no such user|recipient (address )?rejected|message (blocked|rejected)|550[ -]5\.\d\.\d)\b/i;
const AUTO_SUBJECT = /^(automatic reply|auto(matic)?[- ]?reply|autoreply|out of (the )?office|ooo\b|away from (the )?office|vacation reply|on leave)/i;
const AUTO = /\b(out of (the )?office|automatic reply|auto-?reply|on (annual |parental |maternity |paternity |sick )?leave|away from (the |my )?(office|desk)|limited (access to )?(my )?e-?mail|(i|i'?m|i am) (currently )?(out|away|travell?ing)|back (in the office|on) |will (be back|return) (on|by)|this (is an )?automated (message|response)|thank you for (your )?(e-?mail|message)\. ?(i|we) (will|shall) (respond|get back) (to you )?(as soon|shortly|within))/i;
const OPTOUT = /\b(unsubscribe|remove me|take me off|(do not|don'?t|please don'?t|please do not) (contact|e-?mail|write|reach|message)|stop (e-?mailing|contacting|sending|writing)|no longer (work(ing)? (here|there|at|with)|with (the company|[A-Z][\w&]+))|not the right (person|contact|inbox|email|address)|wrong (person|inbox|e-?mail|address|contact)|not interested in (receiving|hearing)|we do not accept (unsolicited|cold)|(cease|refrain from) (contacting|e-?mailing))/i;
const NEGATIVE = /\b(unfortunately|regret to (inform|say|let)|(not|won'?t|will not) (be )?(moving|move|proceed(ing)?) (forward|ahead)|decided (not )?to (move|go|proceed) (forward|ahead) with (other|another)|(position|role|opening|vacancy) (has been|was|is now|is) (filled|closed|on hold)|no longer (open|available|hiring|accepting)|(not|isn'?t) (a|the) (good |right |strong )?(fit|match)|pursue other candidates|other candidates whose|keep your (cv|resume|details|profile) on file|not (be )?(able|in a position) to (offer|move|proceed))\b/i;
const INTERVIEW = /\b(interview(s|ing)?|(let'?s|let us|happy to|would love to|(we|i)'?d (like|love) to|(we|i) would (like|love) to|keen to|glad to) (talk|chat|speak|connect|meet|discuss)|(talk|chat|speak|meet|connect) (next week|this week|tomorrow|soon|on (mon|tues|wednes|thurs|fri)day)|(schedule|set up|arrange|book|find|grab) (a |an |some )?(quick |short |brief |time for a )?(call|chat|time|meeting|conversation|slot)|your availability|available (for|to) (a |an )?(call|chat|talk|speak|meet|discussion)|when (are|would) you (be )?(free|available)|(what|which) (times?|days?|slots?) (work|suit|are good)|calendly\.com|cal\.com\/|meet\.google\.com|zoom\.us\/|teams\.microsoft\.com|phone screen|screening (call|round)|first round|next (step|round)s? (in|of|would be|will be|is)|(online |technical |coding |written )?(assessment|assignment|test link|take-?home)|hackerrank|codility|hackerearth|testgorilla)\b/i;
const POSITIVE = /\b(thank(s| you) for (reaching out|your (note|e-?mail|message|interest|application))|(forwarded|passed|shared|sent) (it|this|your (cv|resume|profile|details|application)) (along|on|to)|(will|i'?ll|i will|let me) (share|pass|forward|check|connect|loop|get back|reach out)|happy to (help|connect|chat)|great to hear|looking forward|(sounds|looks) (great|good|interesting)|impressive|(we|i) (will|shall) (review|be in touch|keep you posted))\b/i;

/** Drops quoted earlier messages and signatures, so only the new words count. */
export function newText(body: string): string {
  const lines = String(body || '').replace(/\r/g, '').split('\n');
  const out: string[] = [];
  for (const line of lines) {
    const l = line.trim();
    if (/^>/.test(l)) continue;
    if (/^(on .{4,140} wrote:|-{2,} ?original message ?-{2,}|_{5,}|from: .+@|sent from my (iphone|android|phone|mobile)|get outlook for)/i.test(l)) break;
    out.push(line);
  }
  return out.join('\n').trim();
}

export function readReply(input: { body: string; subject?: string; from?: string }): ReplyRead {
  const body = newText(input.body);
  const subject = String(input.subject || '');
  const from = String(input.from || '');
  const all = subject + '\n' + body;
  let m: RegExpMatchArray | null;
  if (BOUNCE_FROM.test(from) && (m = all.match(BOUNCE) || all.match(/\b(failure|failed|returned)\b/i))) return { kind: 'bounce', why: m[0] };
  if ((m = subject.match(AUTO_SUBJECT))) return { kind: 'auto', why: m[0] };
  // A short "I'm out of office" is automatic; a long reply that mentions leave is a person.
  if ((m = body.match(AUTO)) && body.length < 900) return { kind: 'auto', why: m[0] };
  if ((m = body.match(OPTOUT))) return { kind: 'optout', why: m[0] };
  if ((m = body.match(NEGATIVE))) return { kind: 'negative', why: m[0] };
  if ((m = all.match(INTERVIEW))) return { kind: 'interview', why: m[0] };
  if ((m = body.match(POSITIVE))) return { kind: 'positive', why: m[0] };
  return { kind: 'other', why: '' };
}

/** The address a bounce message says failed, when it names one. */
export function bouncedAddress(body: string): string {
  const m = String(body || '').match(/(?:to|recipient|address|delivered to|delivery to)[^@\n]{0,40}?\s<?([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24})>?/i) || String(body || '').match(/\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24})\b/);
  return m ? m[1].toLowerCase() : '';
}

/** Whether a reply should end the sequence: any real reply does; an automatic one does not. */
export function stopsSequence(kind: ReplyKind): boolean {
  return kind !== 'auto';
}
