// Why a job fits, in one short line: skills first, then level. Shared by the app and the mailer's morning email.
import { skillName } from './kb.ts';
import type { QuickMatch } from '../ats/match.ts';

export const skillNames = (ids: number[], n = 2): string => ids.slice(0, n).map(skillName).join(', ') + (ids.length > n ? ' and ' + (ids.length - n) + ' more' : '');

export function reasonText(m: QuickMatch): string {
  const total = m.have.length + m.missing.length;
  let s = '';
  if (!total) s = m.title >= 0.6 ? 'Your titles match this role.' : 'This job lists no clear key skills.';
  else if (!m.missing.length) s = total === 1 ? 'You have the key skill they ask for.' : 'You have all ' + total + ' key skills they ask for.';
  else if (m.have.length) s = m.have.length + ' of ' + total + ' key skills on your CV. Missing ' + skillNames(m.missing) + '.';
  else s = 'None of their key skills are on your CV: ' + skillNames(m.missing, 3) + '.';
  if (m.level === 'over') s += ' Below your experience.';
  else if (m.level === 'under' && m.need > 0) s += ' Asks ' + m.need + '+ years' + (m.needStated ? '' : ' for this level') + '.';
  return s;
}
