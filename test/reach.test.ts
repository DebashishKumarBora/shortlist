// Where a remote job hires, and whether someone in India can apply. Real phrasings from job posts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placesIn, readReach, timeWindow, encodeReach, decodeReach, reachIncludes } from '../src/core/reach.ts';
import { fitOf } from '../src/core/fit.ts';
import { normalizeJob } from '../src/core/normalize.ts';
import type { RawJob } from '../src/core/types.ts';

const NOW = 1795700000;

function job(location: string, desc = '', extra: Partial<RawJob> = {}) {
  return normalizeJob({ src: 'greenhouse', board: 'acme', sid: String(Math.random()), company: 'Acme', title: 'Marketing Manager', url: 'https://x.test/1', location, descText: desc, ...extra }, NOW);
}

function fitIN(location: string, desc = '', extra: Partial<RawJob> = {}) {
  const j = job(location, desc, extra);
  return fitOf({ mode: j.mode, countries: Array.from(new Set(j.places.map((p) => p.country!).filter(Boolean))), reach: j.reach }, ['IN']);
}

test('places and regions inside a phrase', () => {
  const p = (s: string) => placesIn(s).codes.sort().join(',');
  assert.equal(p('the US or Canada'), 'CA,US');
  assert.equal(p('United States'), 'US');
  assert.equal(p('Remote (U.S.)'), 'US');
  assert.equal(p('UK/EU'), '@EU,GB');
  assert.equal(p('the Americas'), '@AMER');
  assert.equal(p('Latin America'), '@LATAM');
  assert.equal(p('North America'), '@NA');
  assert.equal(p('South Asia'), '@SASIA');
  assert.equal(p('APAC'), '@APAC');
  assert.equal(p('EMEA'), '@EMEA');
  assert.equal(p('India, Pakistan and Bangladesh'), 'BD,IN,PK');
  assert.equal(p('join us for a chat'), '');
  assert.equal(p('Indianapolis, Indiana'), 'US');
  assert.equal(p('one of these states: AZ, CA, CO'), '');
  assert.equal(placesIn('one of these states: AZ, CA, CO', { statesMeanUS: true }).codes.join(), 'US');
  assert.equal(placesIn('Bengaluru or Pune', { cities: true }).codes.join(), 'IN');
  assert.equal(placesIn('anywhere in the world').global, true);
  assert.equal(placesIn('anywhere in the US').global, false);
});

test('working-hours windows', () => {
  assert.deepEqual(timeWindow('Overlap with UTC-5 to UTC+1 required'), [-5, 1]);
  assert.deepEqual(timeWindow('Team works in GMT+5:30'), [5.5, 5.5]);
  assert.deepEqual(timeWindow('You will work PST or EST hours'), [-8, -5]);
  assert.deepEqual(timeWindow('within ±3 hours of CET'), [-2, 4]);
  assert.equal(timeWindow('No time zone mentioned here'), undefined);
});

test('the location field decides first', () => {
  const r = (loc: string) => readReach({ remote: true, locText: loc, placeCountries: [] });
  assert.deepEqual(r('Remote - US').allow, ['US']);
  assert.equal(r('Remote - US').how, 2);
  assert.deepEqual(r('Remote (EMEA)').allow, ['@EMEA']);
  assert.deepEqual(r('Remote, India').allow, ['IN']);
  assert.deepEqual(r('Remote - APAC').allow, ['@APAC']);
  assert.deepEqual(r('Anywhere').allow, ['*']);
  assert.deepEqual(r('Remote (US/Canada)').allow.sort(), ['CA', 'US']);
  assert.deepEqual(r('Remote: Asia').allow, ['@ASIA']);
  assert.deepEqual(r('Remote').allow, []);
  const ex = r('Worldwide (excluding Germany)');
  assert.deepEqual(ex.allow, ['*']);
  assert.deepEqual(ex.deny, ['DE']);
});

test('the description fills in a bare "Remote"', () => {
  const r = (desc: string, loc = 'Remote') => readReach({ remote: true, locText: loc, placeCountries: [], desc });
  assert.deepEqual(r('Applicants must be authorized to work in the United States without sponsorship.').allow, ['US']);
  assert.deepEqual(r('We hire globally. You can work from anywhere in the world.').allow, ['*']);
  assert.deepEqual(r('Candidates must be located in one of the following states: AZ, CA, CO, FL, TX.').allow, ['US']);
  assert.deepEqual(r('This role is open to candidates based in the US or Canada.').allow.sort(), ['CA', 'US']);
  assert.deepEqual(r('US-based candidates only, please.').allow, ['US']);
  assert.deepEqual(r('This position is remote within Canada.').allow, ['CA']);
  assert.deepEqual(r('Applicants must be eligible to work in the EU.').allow, ['@EU']);
  assert.deepEqual(r('You must have the right to work in the UK.').allow, ['GB']);
  assert.deepEqual(r('You can work from anywhere in the US.').allow, ['US']);
  assert.deepEqual(r('This role requires US citizenship due to ITAR regulations.').allow, ['US']);
  assert.deepEqual(r('Must be based in India.').allow, ['IN']);
  assert.deepEqual(r('Location: Remote (India)').allow, ['IN']);
  assert.deepEqual(r('Open to candidates in India, Pakistan and Bangladesh.').allow.sort(), ['BD', 'IN', 'PK']);
  assert.deepEqual(r('We are currently hiring in the US, UK and India.').allow.sort(), ['GB', 'IN', 'US']);
  assert.deepEqual(r('Applicants must be authorized to work for any employer in the U.S.').allow, ['US']);
  assert.deepEqual(r('Ideally you are based in Bengaluru or Hyderabad.', 'Remote').allow, []);
  assert.deepEqual(r('You must be based in Bengaluru or Hyderabad.').allow, ['IN']);
  // A generic "Worldwide" from a job board loses to a clear limit in the text.
  const ww = r('Note: you must reside in the US to apply.', 'Worldwide');
  assert.deepEqual(ww.allow, ['US']);
  assert.equal(ww.how, 1);
  assert.ok(ww.ev && /reside in the US/.test(ww.ev));
  // A stated country plus "we also hire in" adds, never narrows.
  assert.deepEqual(r('We can also hire in India.', 'Remote - US').allow.sort(), ['IN', 'US']);
});

test('indirect clues are marked as guesses', () => {
  const r = (desc: string) => readReach({ remote: true, locText: 'Remote', placeCountries: [], desc });
  const us = r('Benefits: 401(k) matching, medical, dental and vision insurance.');
  assert.deepEqual(us.allow, ['US']);
  assert.equal(us.weak, true);
  const pay = r('The base salary range for this role in California is $150,000 to $180,000.');
  assert.deepEqual(pay.allow, ['US']);
  assert.equal(pay.weak, true);
  const inr = r('CTC: 18 to 24 LPA based on experience.');
  assert.deepEqual(inr.allow, ['IN']);
  const dist = r('We are a fully distributed team and pay everyone through Deel.');
  assert.deepEqual(dist.allow, ['*']);
  assert.equal(dist.weak, true);
  assert.deepEqual(r('We build great software.').allow, []);
});

test('can someone in India apply?', () => {
  assert.equal(fitIN('Remote - US').fit, 'no');
  assert.equal(fitIN('Remote - US').why, 'US only');
  assert.equal(fitIN('Remote', 'Must be authorized to work in the United States.').fit, 'no');
  assert.equal(fitIN('Remote', 'We hire globally and you can work from anywhere in the world.').fit, 'yes');
  assert.equal(fitIN('Remote', 'We hire globally and you can work from anywhere in the world.').why, 'Remote, open worldwide');
  assert.equal(fitIN('Remote (EMEA)').fit, 'no');
  assert.equal(fitIN('Remote, India').fit, 'yes');
  assert.equal(fitIN('Remote - APAC').fit, 'yes');
  assert.equal(fitIN('Remote - APAC').why, 'Remote, open to Asia Pacific');
  assert.equal(fitIN('Anywhere').fit, 'yes');
  assert.equal(fitIN('Remote', 'Benefits include a 401(k) and medical, dental and vision cover.').why, 'Likely US only');
  assert.equal(fitIN('Remote', 'CTC 18 to 24 LPA').fit, 'yes');
  assert.equal(fitIN('Remote', 'We build great software.').fit, 'maybe');
  assert.equal(fitIN('Remote', 'We build great software.').why, 'Remote, location not stated');
  assert.equal(fitIN('Remote', 'You will need to overlap with PST working hours.').why, 'Remote, asks for US working hours');
  assert.equal(fitIN('Hybrid - Pune, India').fit, 'yes');
  assert.equal(fitIN('Hybrid - Pune, India').why, 'In India');
  assert.equal(fitIN('Bengaluru, Karnataka, India').fit, 'yes');
  assert.equal(fitIN('New York, NY').fit, 'no');
  assert.equal(fitIN('New York, NY').why, 'In the US');
  assert.equal(fitIN('New York, NY; Bengaluru, India').fit, 'yes');
  assert.equal(fitIN('Remote - Bangalore').fit, 'yes');
  assert.equal(fitIN('').fit, 'maybe');
  assert.equal(fitOf({ mode: 'remote', countries: [], reach: { allow: ['US'], how: 2 } }, []).fit, 'yes');
});

test('remote jobs land in the right index shards', () => {
  assert.deepEqual(job('Remote - US').areas, ['us']);
  assert.deepEqual(job('Remote', 'Work from anywhere in the world.').areas, ['remote']);
  assert.deepEqual(job('Remote').areas, ['remote']);
  assert.deepEqual(job('Remote - APAC').areas.sort(), ['apac', 'in']);
  assert.deepEqual(job('Remote, India').areas, ['in']);
  assert.ok(reachIncludes(['@SASIA'], ['IN']));
  assert.ok(!reachIncludes(['@EMEA'], ['IN']));
  assert.ok(reachIncludes(['@IMEA'], ['IN']));
});

test('reach survives the compact row format', () => {
  for (const r of [
    { allow: ['IN', '@APAC'], how: 2 as const, tz: [-5, 1] as [number, number] },
    { allow: ['US'], how: 1 as const, weak: true },
    { allow: ['*'], how: 1 as const, deny: ['DE'] },
    { allow: [], how: 0 as const },
  ]) {
    const back = decodeReach(encodeReach(r))!;
    assert.deepEqual(back.allow, r.allow);
    assert.equal(back.how, r.how);
    assert.equal(!!back.weak, !!(r as { weak?: boolean }).weak);
    assert.deepEqual(back.tz, (r as { tz?: [number, number] }).tz);
    assert.deepEqual(back.deny, (r as { deny?: string[] }).deny);
  }
});

// From the independent review: phrasings that used to give the wrong answer for someone in India.
test('refusals, exclusions and "anywhere in X" never read as open to India', () => {
  const fit = (loc: string, desc = '') => fitOf({ mode: 'remote', countries: [], reach: readReach({ remote: true, locText: loc, placeCountries: [], desc }) }, ['IN']).fit;
  const no: [string, string][] = [
    ['Remote', 'This role is not open to candidates in India.'],
    ['Remote', 'Please note we are not currently hiring in India.'],
    ['Remote', 'We are hiring in the US and UK. We are not currently hiring in India.'],
    ['Remote', 'Please note: India-based applicants are not eligible for this role.'],
    ['Remote', 'Candidates based in India are not eligible for this position.'],
    ['Remote', 'Note: residents of India are not eligible for this role.'],
    ['Remote', 'We do not hire in India.'],
    ['Remote', 'We are unable to hire in the following countries: India, Brazil and Nigeria.'],
    ['Remote', 'This role is not open to candidates outside the EU.'],
    ['Remote', 'Unfortunately, we cannot hire candidates outside the US at this time.'],
    ['Remote', 'We are unable to consider applicants located outside of the United States.'],
    ['Remote', 'Applicants who are not authorized to work in the US will not be considered.'],
    ['Remote - Worldwide (excl. India)', ''],
    ['Remote - APAC (excluding India)', ''],
    ['Remote - Asia Pacific (excluding India and China)', ''],
    ['Remote', 'Open to candidates across APAC, excluding India and China.'],
    ['Remote', 'This role can be done from anywhere, but we cannot hire in India due to payroll restrictions.'],
    ['Remote', 'Location: Remote – anywhere in the continental US.'],
    ['Remote', 'This role is open to candidates anywhere in the United States.'],
    ['Remote', "We're hiring from anywhere in the US."],
    ['Remote', '100% remote - anywhere in Canada.'],
    ['Remote', 'Location: Remote (anywhere in the EU)'],
    ['Remote', 'There are no location restrictions within the United States.'],
    ['Remote', 'You can live anywhere in North America.'],
    ['Remote', 'Our offices are in New York, London and Bengaluru. Remote employees can be based anywhere in the US.'],
    ['Remote', "Although we're a globally distributed company, this particular role requires you to be based in the United States."],
    ['Remote', 'We hire globally, but this role is only open to candidates in the US.'],
    ['Remote', 'You can work from anywhere, as long as you are based in the United States.'],
    ['Remote', 'This role is open to US residents. We pay the same salary regardless of location.'],
    ['Anywhere (US citizens only)', ''],
    ['Remote, Anywhere - Must be authorized to work in the US', ''],
    ['Worldwide', 'Candidates must currently reside in the European Union.'],
    ['Remote', 'You must be based in one of our Indian Ocean hubs: Mauritius or Seychelles.'],
    ['Remote', 'American citizens only due to contract requirements.'],
  ];
  for (const [loc, desc] of no) assert.equal(fit(loc, desc), 'no', loc + ' | ' + desc);
  const yes: [string, string][] = [
    ['Remote (US or India)', ''],
    ['Remote', "We're open to US-based or India-based candidates."],
    ['Remote', 'We are a remote-first company. You may live anywhere in India or Sri Lanka.'],
    ['Remote', 'This role is open to candidates worldwide. No security clearance is required.'],
    ['Remote', 'Candidates must be located in the U.S., or be able to work U.S. hours from India.'],
    ['Remote (Global, US timezones)', ''],
    ['Remote (APAC timezone)', ''],
    ['Remote', 'Benefits: medical, dental & vision. CTC: 30 LPA.'],
    ['Remote', 'Benefits vary by country: US employees receive medical, dental and vision coverage and a 401(k); employees in India receive group health insurance.'],
    ['Remote, Europe', 'We also hire in India.'],
    ['Remote', 'Must be an Indian citizen.'],
    ['Anywhere', 'We are unable to hire residents of Cuba, Iran, North Korea, Syria or Russia.'],
  ];
  for (const [loc, desc] of yes) assert.equal(fit(loc, desc), 'yes', loc + ' | ' + desc);
  const maybe: [string, string][] = [
    ['Remote', 'Candidates must be able to work in US time zones.'],
    ['Remote - US Time Zones', ''],
    ['Remote', 'You will work closely with our India-based team members and US stakeholders.'],
    ['Remote', 'Our team has been working remotely across India, the UK and the US since 2019.'],
    ['Remote', 'We are unable to hire residents of Cuba, Iran, North Korea, Syria or Russia.'],
    ['Remote', 'U.S. citizenship is not required for this role.'],
    ['Remote', 'No security clearance required.'],
    ['Remote', 'We are not able to offer visa sponsorship.'],
    ['Remote', 'Our product is not available in China.'],
    ['Remote', 'You will work in the US healthcare market.'],
    ['Remote', 'We are a globally distributed company.'],
  ];
  for (const [loc, desc] of maybe) assert.equal(fit(loc, desc), 'maybe', loc + ' | ' + desc);
});

test('the job list and the stored job agree: "Worldwide" is remote, excluded places are not places', () => {
  assert.equal(fitIN('Worldwide (excluding India)').fit, 'no');
  assert.equal(fitIN('🌏 Worldwide').fit, 'yes');
  assert.equal(fitIN('Worldwide', 'Candidates must currently reside in the European Union.').fit, 'no');
  assert.equal(fitIN('Remote - US Time Zones').fit, 'maybe');
  assert.equal(fitIN('Remote - Indianapolis, IN').fit, 'no');
  assert.equal(fitIN('Global Capability Centre, Pune').fit, 'yes');
  const j = job('Worldwide (excluding India)');
  assert.equal(j.mode, 'remote');
  assert.deepEqual(j.reach?.deny, ['IN']);
  assert.ok(!j.places.some((p) => p.country === 'IN'), 'India is where the job is not');
});

test('Home counts subtract jobs that rule a country out and add jobs in its time zone', async () => {
  const { fitSummary } = await import('../src/crawler/indexer.ts');
  const { fitCounts } = await import('../src/core/fit.ts');
  const jobs = [
    job('Anywhere'),
    job('Worldwide (excluding India)'),
    job('Remote', 'We hire globally. We are not able to hire in India or Pakistan.'),
    job('Remote (APAC timezone)'),
    job('Remote'),
    job('Remote', 'We do not hire in India.'),
    job('Bengaluru, India'),
  ];
  const s = fitSummary(jobs, NOW);
  const india = fitCounts(s, ['IN'], 100);
  const germany = fitCounts(s, ['DE'], 100);
  assert.equal(india.yes, 3, 'anywhere, APAC hours, Bengaluru');
  assert.equal(india.unclear, 1, 'the bare "Remote" only');
  assert.equal(germany.yes, 3, 'three anywhere jobs');
  assert.equal(germany.unclear, 3, 'bare Remote, APAC hours, and "not in India"');
});

test('jobs saved by an older version are read again', async () => {
  const { refreshReach } = await import('../src/core/normalize.ts');
  // As version 2 saved it: "Worldwide (excluding India)" as a job in India, not remote.
  const old = { ...job('Bengaluru, India'), locText: 'Worldwide (excluding India)', nv: 2 };
  const j = refreshReach(old);
  assert.equal(j.mode, 'remote');
  assert.deepEqual(j.reach?.deny, ['IN']);
  assert.equal(fitOf({ mode: j.mode, countries: j.places.map((p) => p.country!).filter(Boolean), reach: j.reach }, ['IN']).fit, 'no');
  // A remote job from a source that said "remote" keeps its places and mode.
  const kept = refreshReach({ ...job('Bengaluru', '', { remote: true }), nv: 2 });
  assert.equal(kept.mode, 'remote');
  assert.ok(kept.places.some((p) => p.country === 'IN'));
});

test('every phrasing from both reviews and our own rounds (test/fixtures/reach-cases.json)', async () => {
  const fs = await import('node:fs');
  const cases = JSON.parse(fs.readFileSync(new URL('./fixtures/reach-cases.json', import.meta.url), 'utf8')) as { loc: string; desc: string; want: string[] }[];
  assert.ok(cases.length >= 310);
  for (const c of cases) {
    // The reader on its own, and the full path a crawled job takes.
    const api = fitOf({ mode: 'remote', countries: [], reach: readReach({ remote: true, locText: c.loc, placeCountries: [], desc: c.desc }) }, ['IN']).fit;
    const prod = fitIN(c.loc, c.desc).fit;
    assert.ok(c.want.includes(api), 'reader: ' + c.loc + ' | ' + c.desc + ' -> ' + api + ', want ' + c.want.join(' or '));
    assert.ok(c.want.includes(prod), 'crawled job: ' + c.loc + ' | ' + c.desc + ' -> ' + prod + ', want ' + c.want.join(' or '));
  }
});
