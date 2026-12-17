# Shortlist

**An AI job agent, built in phases. Version 0.5 is live: after you apply, Shortlist writes to the recruiter from your own Gmail, in their working hours, with your tailored CV attached, follows up politely and stops the moment they reply. Interview replies move the job to Interview, and Interview prep gets you ready: likely questions, your stories, spoken practice with feedback and a thank-you that sends itself. Insights shows what is actually winning you interviews.**

Version 0.4 brought apply with approval: approve a tailored application on your phone, and the Shortlist helper fills the company's form on your computer while you check it and press Submit.

Free to run: the crawler runs on GitHub Actions, the dashboard is hosted on GitHub Pages, and the optional accounts server runs on Cloudflare's free plan. Without accounts, your CV, your facts and your tailored CVs never leave your browser.

Live dashboard: https://debashishkumarbora.github.io/shortlist/

---

## What it does

### How to use Shortlist, the handbook (new in 0.5.1)
- **A guide to every page:** the last item in the side list (under Profile on a phone) opens a handbook of 19 chapters, from adding your first CV to sending recruiter emails and practising for the interview.
- **Real pictures with numbered arrows:** each picture is taken from the app itself, on a computer and on a phone. Numbered rings point at each part, and the notes below say what it means and what you can do there. Point at a note to light up its part.
- **Search, tips and a glossary:** search the whole handbook, follow step-by-step how-tos, and look up words like "ATS", "truth check" and "Autopilot".
- **Fits your screen:** phone pictures on a phone, computer pictures on a computer, and a chapter list that follows you on both.

### Outreach from your own Gmail (new in 0.5)
- **Your Gmail, your account:** a small script runs in your own Google account and sends only what you approve. Setting it up takes about five minutes, with a Copy button for each file. Shortlist's server never sees your mail. Setup: docs/OUTREACH.md.
- **Who to write to, for every job:** addresses in the posting (the one that takes applications first), careers inboxes from the company's own website, people you add, and the recruiter, hiring manager and someone in the team as LinkedIn searches you open yourself, with a connection note to copy. Shortlist never logs in to LinkedIn or scrapes it.
- **Short, truthful emails:** an application by email, a note after you apply, a note to the hiring manager or a referral ask, written from your facts and run through the same truth check as your CV. Every email says "if this is not the right inbox, just let me know".
- **In their working hours:** each email waits for 9 to 5 on a working day where the job is, goes out minutes apart, and stays within a daily limit you set (15 by default).
- **Follow-ups that know when to stop:** up to two, as replies in the same thread. A reply, a bounce or "please remove me" stops them.
- **Replies, sorted:** "wants to talk" moves the job to Interview, a polite no shows as such, out-of-office replies are ignored, and opt-outs go on your do-not-contact list. Three bounces in a day pause sending to protect your Gmail.
- **Autopilot (off by default):** after each application, it emails the recruiter with your tailored CV, using only addresses from the posting or the company's site, never guesses. Each email waits two hours so you can read it and cancel.
- **A morning email:** new strong matches, replies, today's follow-ups and this week's interviews, from your own mailer.
- **A shared do-not-contact list** for everyone on your Shortlist server, kept as fingerprints only, and a cap of five Shortlist users writing to one address a week.

### Interview prep and insights (new in 0.5)
- **Likely questions for each job:** about you and why this company, your skills (yours first), "tell me about a time" questions for the themes its description stresses, questions for the field and level, and the usual closing ones.
- **Your stories:** five or six true stories in situation, task, action and result, started from your strongest results. Shortlist never invents the situation.
- **Spoken practice with feedback:** answer out loud (Chrome and Edge) or type. Feedback on length and pace, filler words, whether the story has all four parts, a number in the result, your own part, and the job's skills. Only the score is kept.
- **The interview itself:** add it to your calendar, and schedule a thank-you that goes out a few hours afterwards in their working hours.
- **Insights:** from saved to offer, your email reply rate and how fast replies come, your last eight weeks, and what works for you (tailored or not, emailed or not, strong matches, applying early, a named person or an inbox), shown only once both sides have enough behind them.

### Apply with approval (new in 0.4)
- **You approve, the helper fills, you submit.** Approve a kit on any device. On your computer, the Shortlist helper (a free Chrome or Edge extension) opens the job's application form and fills it from that kit: your details, the tailored CV and cover letter as PDF files, and your saved answers. It never presses Submit.
- **Works where applications actually happen:** Greenhouse, Lever, Ashby, Workable, SmartRecruiters and Recruitee forms, Workday's step by step forms after you sign in there, forms embedded in a company's own careers page, and most plain company forms. "Fill this page" in the toolbar fills any other application with your details.
- **Fills like a careful person would:** dropdowns that only accept a choice from their own list, yes or no buttons, city suggestions, phone country codes, salary and notice period questions, year ranges and degree levels. It reads each question's own label, so a box that asks for years with one tool is left for you instead of getting your total years.
- **Never answers for you on what is yours:** gender, race, ethnicity, disability, veteran status and similar questions, consent boxes and passwords are always left to you. A work rights question about a country you did not answer for is left too, and so are hidden trap fields that spam filters use.
- **A panel on the page says what happened:** what it filled, what to check (such as pay in the site's currency) and what only you can answer, with Go to buttons.
- **Proof when the site confirms:** the helper waits for the site's own confirmation, saves its words, the page address, the time and a screenshot, then moves the job to Applied in Shortlist. A form that only "thanks you for your interest" before you submit never counts.
- **It learns:** answer a new question once on any form and the helper fills it on the next form that asks the same.
- **Make kits in bulk:** the Apply page makes kits for your top picks in one tap, truth checked, ready for you to approve.
- LinkedIn and Naukri jobs stay manual: those sites ban automated applying.

### Accounts and your phone (new in 0.4)
- **Your own sign-in, synced:** an email and password, and the same CV results, facts, kits, tracker and searches on your phone and your computer.
- **Invite only:** the admin sends invite links, or approves people who ask. The admin can pause or remove an account and make a password reset link, and sees counts only, never what anyone saved.
- **Passwords never leave your device as typed:** the browser turns your password into a key with 600,000 rounds of PBKDF2 first, and the server stores only a salted hash of that.
- **On your Home Screen:** add Shortlist from Safari on iPhone and it opens full screen from its own icon, signed in and in sync. Profile shows the three taps it takes.

### For you (new in 0.3)
- **Your CV, read in seconds, step by step:** the file, then your roles, skills and years, then the jobs you can apply to, then every job scored. Each step ticks when its work is really done.
- **A match on every job, with the reason:** "4 of 5 key skills on your CV. Missing Tableau." or "You have all 3 key skills they ask for." The score weighs the job's key skills first, the other tools it mentions, your titles, your years against the years it asks (or the usual years for its level) and your degree. Internships and first jobs score lower when you have real experience. A weak match is grey, never red.
- **Today's top 10 for you:** the best jobs posted in the last day when ten of them fit, otherwise your best ten overall with the new ones marked. The same job posted for several cities folds into one card.
- **Strong, good and new at a glance,** your CV's scores, your applications by stage, your saved searches and the companies with the most good matches for you, all on the first screen.

### Job cards and company pages (new in 0.3)
- Every card shows the company mark, title, company, place, pay and years up front, your match ring and the one-line reason, and tags for new, remote reach, visa sponsorship and reposts.
- **Company marks:** the company's logo when its own website is known (read from its job links, never from a job board or an applicant tracking system), otherwise its initials on one of eight soft colours. Logos load from Google's free site icon service; one switch in Profile turns them off.
- **Wide screens show the list and the selected job side by side,** the way LinkedIn does. Phones open a job as a full-screen sheet.
- **Company pages:** every open job there with your match, its fields as filters, where it hires, and Follow, which keeps a saved search for it so its new jobs show on For you.

### Tracker (new in 0.3)
- Saved, Applied, Interview, Offer and Closed. Drag a card between columns on a computer, or pick a stage and use Move on a phone.
- A private note on any card, and jobs from anywhere else (LinkedIn, Naukri, a referral) added by hand with a link.
- Marking an apply kit applied puts the job on the tracker by itself, and never moves a job back from interview or offer.

### One-tap apply kit (new in 0.3)
- **Apply kit** on any job opens a CV tailored to it, a cover letter and a short email to the recruiter, side by side on a computer and as tabs on a phone. The first time, your facts come straight from your CV in the same tap, with a note to check them once.
- Everything in the kit goes through the CV studio's truth check below, and the files are read back by three ATS readers before you get them.

### Job Radar
- Crawls **4,696 company career boards** every one to six hours, reading the official open job feeds that companies publish for their own career pages:
  - Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee and Workday.
  - Any other company website that tags its jobs for Google (schema.org JobPosting).
- **India first:** 646 boards with verified India hiring, and an India pass on Workday and SmartRecruiters that reads each site's own country filter, so India jobs are read in full rather than only the newest few pages.
- **Remote job boards that say where they hire:** Himalayas, RemoteJobs.org, Remotive, Working Nomads, Jobicy, Remote OK, 4 Day Week and Arbeitnow, each credited with a link back.
- Adds any company with one pasted link, works out the job board by itself, and finds new boards when a careers page embeds or links one.
- Learns a company's real name once when the board list only had a short code.
- Cleans every job: city, country and work mode; salary as a yearly amount (₹ LPA, $/hr, £k, €.000); seniority and job field; required versus nice-to-have skills (1,004 skills with aliases, distinct tools kept apart); years, degree and visa sponsorship.
- Merges the same job posted on several sites, flags **reposted** jobs, and marks postings **older than 30 days**.

### Jobs you can apply to
- Tell Shortlist where you can work, for example India. Home and Jobs then count and show only:
  - jobs located there, and
  - remote jobs that hire there: worldwide, a region that includes it (APAC, South Asia), or the country itself.
- **Where a remote job hires** is read from its location first ("Remote - US", "Remote (EMEA)", "Worldwide (excl. India)"), then from its description: work authorization ("must be authorized to work in the United States"), residency ("must be based in Canada"), welcome lines ("we hire globally", "open to candidates in India"), time zones (UTC windows, PST, CET, IST, "US time zones") and indirect clues such as US-only benefits or pay in rupees.
- **Refusals and limits dressed as freedom** count too: "we cannot hire in India", "India-based applicants are not eligible", "not open to candidates outside the EU", "anywhere in the United States", "we hire globally, but this role is only open to candidates in the US". A job that rules out your country is never shown as one you can apply to.
- **Time zones are hours, not places:** "Remote - US time zones" means you can apply from anywhere that can work those hours. A job that only asks for your own working hours ("APAC time zone" for India) counts as one you can apply to.
- Every remote job says why: "Remote, open worldwide", "Remote, not open to India", "US only", "Likely US only", "Remote, works in your time zone", "Remote, location not stated". The job detail quotes the words it found.
- Remote jobs that do not say where they hire are kept apart: one tap shows them, clearly marked to check first.

### Filters and saved searches
- Include or exclude region, country, city, work mode, job field, title words, skills, level, job type, years asked, minimum pay, posting date, companies, visa sponsorship, reposts and old postings.
- **Site switches** turn any site on or off. In Phase 3 the same switches decide where applications go.
- Saved searches show how many new jobs appeared since you last looked.

### ATS check
- Reads PDF, Word (.docx) and text CVs **three ways**: a strict parser (raw text order, skips headers, footers and text boxes), a standard parser (row by row) and a smart parser (understands columns).
- **ATS readability** is scored on the reading that lost the most.
- Shows what ATS sees, ranks fixes by severity, and matches your CV to any job: required skills credited higher when used inside a role, title, years, degree, keywords, a recruiter search test and knockouts.

### CV studio (new in Phase 2)
- **Your facts:** your CV becomes a list of facts (roles, bullet points, skills, education, certificates) that you check once and can edit. Lines you add are marked as yours.
- **A tailored CV for each job**, built only from those facts:
  - a headline with the job's title only when it is true for you: levels and skills you do not hold are left out ("Senior Marketing Analyst" becomes "Marketing Analyst"), and a title that needs one you lack is not used;
  - your most relevant points first in each role, scored on the job's required skills, its own words and measurable results;
  - your tools under the names the job uses ("AdWords" becomes "Google Ads"), never an ordinary word swapped;
  - weak openers fixed ("Responsible for managing" becomes "Managed"), past roles in the past tense;
  - a headline and summary for the job, and the skills it asks for first;
  - one page under seven years of experience, two pages after, trimming the least related points first and never the only proof of a required skill.
- **Truth check:** every number, skill, certificate, degree, school, employer, title and claim of leading people in the CV, the cover letter, the recruiter email, your own edits and any AI wording must trace to your facts. Anything else is blocked before download.
  - Numbers keep their meaning: 40% is not 40 campaigns, ₹15 lakh is ₹15,00,000 or ₹1.5 million but never ₹15 crore, numbers written as words count, and a number must come from a line about the same thing.
  - The details stay true too: a monthly budget is not a weekly one, a cut is not a rise, raising coverage to 75% is not raising it by 75%, and 220 associates hired are not 220 engineers.
  - A number stays with the work it came from: results from two jobs are never merged into one line, and a result from one employer is never moved to another.
  - Rounding down is fine: "1,000+ leads" may stand for 1,200. "About" stays within a tenth.
  - Years come only from your role dates or what you state yourself. Years of a skill count only the roles that show it: "Kubernetes (4 years)" or "5 years of ICU experience" needs roles that add up to it.
  - Skills match by identity: Java is not JavaScript, Looker is not Looker Studio, ACLS is not BLS, an EHR is not Epic. An employer's name is never a skill, even an employer called Salesforce.
  - Titles and levels stay yours, however they are written ("I am a senior analyst" too): Senior, Lead or Head appears only if one of your titles has it, the title at an employer is the one you held there, and an internship never becomes a plain job title.
  - Employers, schools, certificates and awards trace to your facts however they are phrased ("During my two years at", "Former Swiggy analyst", "NID Ahmedabad" for National Institute of Design), and so do the years you joined or graduated.
  - Leading people is checked at the employer where you claim it.
  - The job's title and the employer's name may appear where they name the job or the employer ("the Data Analyst role at Acme", "Acme's mission", "Dear Acme team,"), never as proof of anything you did.
- **Visible diff:** what moved, what was reworded (word by word), what was left out and why. Tap any line to see why it is there, edit it, leave it out or put a point back.
- **Gaps:** skills the job asks for that your facts do not show. The studio never adds them; one tap adds one to your facts if it is true, with a line about where you used it.
- **Cover letter** in three tones, and a short note to the recruiter, written from your facts and the job's own words.
- **Files proven to read cleanly:** single-column PDF (standard fonts, real text, A4 or US Letter, modern or classic) and Word (.docx) with real bullets and contact details in the body. Each file is read back by the strict, standard and smart readers before you get it, and the studio shows the result.
- **Saved CVs:** one per job, with status (draft, ready, applied) and match before and after. Tailor every saved job in one go.
- **Optional AI polish** on Chrome for desktop, using the AI built into the browser: free, on your device, no key. Its suggestions go through the same truth check.

**Accuracy, honestly:**
- The code of Workday, Taleo or Greenhouse is private, so nobody can copy it. The ATS check follows the public rules they all share. On the test set in test/cvs (14 CVs in 9 layouts), the smart reading gets **185 of 185 fields** right.
- The studio evaluation tailors each of those CVs for 40 jobs: **560 tailored CVs, 27,803 claims checked, no claim outside the facts, no match lower than the original CV, and every PDF and Word file read back at 100** by all three readers.
- It also restates every fact in those CVs: **207 true lines all pass**, and **99 untrue ones all fail** (a result moved to another employer, a title moved, a number made bigger).
- Two independent reviews then tried to break both checks. Their 528 cases, plus 209 of our own, are now permanent tests: **312 phrasings of who a remote job hires, and 425 true and untrue lines for the truth check**, across seven CVs in marketing, engineering, data, HR, sales, design and nursing.
- The test sets were written for this project. Measuring on real CVs and real postings is the next step.

---

## How it works

```
GitHub Actions, every hour
  restore memory (cache)  ->  crawl due boards politely  ->  clean, merge, flag, read where remote jobs hire  ->  write static index
                                                                                                                        |
GitHub Pages  <-  dashboard + data/ (shards by region and field, "can apply" counts per country, details in small files)
                                                                                                                        |
Your browser: filters run locally, your CV is read with pdf.js, the CV studio builds and checks files locally, nothing is uploaded
```

- **Polite crawling:** an honest user agent, a few requests at a time per site, retries with back-off, robots.txt for plain websites, and only official public job feeds.
- **Not scraped:** LinkedIn, Indeed and Naukri. Their jobs can go on the tracker by hand, and the CV studio tailors for any description you paste.
- **Accounts (optional):** one Cloudflare Worker with one SQLite Durable Object keeps each person's data apart and syncs their devices. The "Accounts server" GitHub Action deploys it and points the site at it. Setup: docs/ACCOUNTS.md.
- **The helper:** a Manifest V3 extension in the extension folder, also offered as a download on the Apply page. It talks only to Shortlist and to the application tabs it opened. More: docs/HELPER.md.
- **The mailer:** an Apps Script web app in your own Google account (the mailer folder), with a ten-minute timer. Its engine is built from the same TypeScript the app runs, so both agree on working hours, replies and matches. More: docs/OUTREACH.md.

## Run it yourself

You need Node.js 22.13 or newer.

```
npm install
npm run dev
```

Then open http://localhost:4173 for sample data from made-up companies.

| Command | What it does |
|---|---|
| npm test | Core engine, crawler, remote reach, ATS and CV studio tests |
| npm run e2e | Browser test of every screen and flow, 360 to 1440 pixels wide, light and dark, including For you, the tracker, company pages and the apply kit |
| npm run eval | ATS field-by-field accuracy on the test CVs |
| npm run eval:studio | CV studio: 560 tailored CVs, truth, letters, match and file round trips |
| npm run test:helper | The helper extension in Chromium on stand-ins for Greenhouse, Lever, Ashby, Workable, Workday, an embedded form and a plain form |
| npm run e2e:apply | The app and the helper together: approve a kit, apply, submit, and Applied with proof on the tracker |
| npm run e2e:accounts | Accounts in real browsers against the server code: invites, approval, sync between a laptop and a phone, pause, reset links |
| npm run e2e:outreach | Outreach, prep and insights in a real browser against the real mailer code in a pretend Google account: setup, sending, threads, replies, Autopilot, the calendar file and the thank-you |
| npm run guide:shots | Retakes the handbook's pictures from the app, on a computer and on a phone (after npm run build) |
| npm run radar | A real crawl into dist/site/data (needs internet) |
| npm run test:cvs | Rebuilds the test CVs (needs Playwright with Chromium) |

## Settings

- **config/radar.json** controls the crawl: how often each source is visited, pages and details per run, the posting window (45 days), the time budget, and **focus**, the countries read in full first (India).
- **config/sources.txt** lists your own companies, one careers link per line. The Sources screen's "Track it every hour" button adds to it through a GitHub issue that only the owner can send.
- **data/skills.txt, data/titles.txt and data/places.txt** are the plain-text knowledge files. Edit them to teach Shortlist new skills, titles or cities. **data/questions.txt** holds the interview questions Interview prep picks from.
- **contactsPerRun** in config/radar.json sets how many company websites each crawl reads for careers inboxes (40; 0 turns it off).

## Roadmap

1. **Phase 1, done:** Job Radar, filters and saved searches, ATS check.
2. **Phase 2, done:** jobs you can apply to, India-first sources, and the CV studio with truth check, diff, cover letters and verified files.
3. **Version 0.3, done:** For you with a reason on every match, today's top 10, rich job cards with company marks, company pages, the tracker and the one-tap apply kit.
4. **Phase 3, done in 0.4:** apply with approval through the Shortlist helper, with proof of every confirmed application, plus accounts, sync and the Home Screen app.
5. **Phase 4, done in 0.5:** recruiter outreach from your own Gmail, in their working hours, with follow-ups, replies sorted, Autopilot, a morning email and a shared do-not-contact list.
6. **Phase 5, done in 0.5:** interview prep with spoken practice and feedback, the calendar file and the thank-you, and insights showing what actually wins interviews.
7. **Version 0.5.1, done:** the in-app handbook, How to use Shortlist.
8. **Next:** a Save to Shortlist button in the helper for job pages you open yourself on LinkedIn, Indeed, Naukri, Glassdoor, Foundit and Wellfound, measuring on real CVs and real postings, and more company sites read for careers inboxes.

## Credits

- [pdf.js](https://mozilla.github.io/pdf.js/) by Mozilla (Apache-2.0) and [fflate](https://github.com/101arrowz/fflate) (MIT).
- Character widths of the standard PDF fonts from Adobe's AFM metrics, as shipped with pdfkit.
- Plus Jakarta Sans font (SIL Open Font License).
- Company logos from Google's public site icon service, or from the logo links job boards publish, shown only when a crisp one loads.
- Company boards from public job links in the SimplifyJobs New-Grad-Positions and Summer2026-Internships lists, and India boards from public postings in Riley-Dorrington/job-board-data, all on GitHub.
- Remote listings from Himalayas, RemoteJobs.org, Remotive, Working Nomads, Jobicy, Remote OK, 4 Day Week and Arbeitnow, each credited with a link to the original.
- Job listings belong to the companies and boards that publish them. Shortlist links back to every original.

Made by [Debashish Kumar Bora](https://debashishkumarbora.github.io/). MIT License.
