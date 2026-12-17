// The part of Shortlist the mailer in your Google account runs: when an email may go out, how to read a reply, the
// do-not-contact check, and the job match for the morning email. Built into mailer/Engine.gs by scripts/build-mailer.mjs,
// so the app and the mailer always agree.
import { normEmail, validEmail } from '../outreach/contacts.ts';
import { listed, normEntry } from '../outreach/dnc.ts';
import { readReply, newText, bouncedAddress, stopsSequence, REPLY_LABEL } from '../outreach/replies.ts';
import { nextSlot, addWorkingDays, setPartsFn, validTz, localTime, atLocal, tzFor, DEFAULT_WINDOW } from '../outreach/schedule.ts';
import { decodeRow } from '../core/row.ts';
import { fitOf } from '../core/fit.ts';
import { matchInfo } from '../ats/match.ts';
import { reasonText } from '../core/reason.ts';
import { skillName } from '../core/kb.ts';

export const VERSION = '0.5.0';

export {
  normEmail, validEmail, listed, normEntry, readReply, newText, bouncedAddress, stopsSequence, REPLY_LABEL,
  nextSlot, addWorkingDays, setPartsFn, validTz, localTime, atLocal, tzFor, DEFAULT_WINDOW,
  decodeRow, fitOf, matchInfo, reasonText, skillName,
};
