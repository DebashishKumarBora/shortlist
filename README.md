# Shortlist

**Phase 1 of an AI job agent: a Job Radar that searches thousands of company career sites every hour, and an ATS check that reads your CV the way applicant tracking systems do.**

Free to run: the crawler runs on GitHub Actions and the dashboard is hosted on GitHub Pages. Your CV never leaves your browser.

Live dashboard: https://debashishkumarbora.github.io/shortlist/

---

## What it does

### Job Radar
- Crawls **4,050 company career boards** every one to six hours, reading the official open job feeds that companies publish for their own career pages:
  - Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee and Workday.
  - Any other company website that tags its jobs for Google (schema.org JobPosting).
  - Free job boards: Remotive and Arbeitnow, credited with a link back to each original.
- Adds any company with one pasted link. It works out the job board by itself.
- Finds new boards on its own when a careers page embeds or links one.
- Cleans every job:
  - city, country and remote scope;
  - salary turned into a yearly amount (handles ₹ LPA, $/hr, £k and €.000 formats);
  - seniority and job field;
  - required versus nice-to-have skills (773 skills with aliases);
  - years of experience, degree and visa sponsorship.
- Merges the same job posted on several sites, flags **reposted** jobs, and marks postings **older than 30 days**.
- Downloads only what changed: the second hourly run fetches nothing new from unchanged boards.

### Filters and saved searches
- Include or exclude anything:
  - region, country and city, plus work mode;
  - job field, title words and skills;
  - level and job type, plus the most years a job may ask for;
  - minimum pay with currency;
  - posted within a time window;
  - companies to include or exclude;
  - visa sponsorship, and whether to hide reposts or old postings.
- **Site switches** turn any site on or off. In Phase 3 the same switches decide where applications go.
- Saved searches show how many new jobs appeared since you last looked.

### ATS check
- Reads PDF, Word (.docx) and text CVs **three ways**:
  - **Strict parser:** raw text order; skips headers, footers and text boxes.
  - **Standard parser:** reads the page row by row across its full width.
  - **Smart parser:** understands columns and layout.
- **ATS readability** is scored on the reading that lost the most. A high score here holds up in any ATS.
- **What ATS sees:** contact details, roles with dates and total years, education, skills, and which section names are standard.
- **Fixes**, ranked by severity and caught automatically:
  - layout loss;
  - scanned CVs and broken fonts;
  - hidden links and icon characters;
  - creative headings;
  - weak bullets and missing numbers;
  - personal details that ATS does not need.
- **Job match** against any job in the index or any pasted description:
  - required skills, credited higher when backed by experience;
  - title, years, degree and job keywords;
  - a recruiter search test showing the phrases a recruiter would search for;
  - knockouts such as certificates the job requires;
  - what to change for this job.

**Accuracy, honestly:** the code of Workday, Taleo or Greenhouse is private, so nobody can copy it. This check follows the public rules they all share. On the test set in test/cvs (14 CVs in 9 layouts), the smart reading gets **185 of 185 fields** right. The stricter readings lose exactly the fields that real strict parsers lose in two-column, text-box and header layouts. That test set was written for this project; measuring on real CVs is the next step.

---

## How it works

```
GitHub Actions, every hour
  restore memory (cache)  ->  crawl due boards politely  ->  clean, merge, flag  ->  write static index
                                                                              |
GitHub Pages  <-  dashboard + data/ (shards by region and field, details in small files)
                                                                              |
Your browser: filters run locally, CV is read locally with pdf.js, nothing is uploaded
```

- **Polite crawling:**
  - an honest user agent;
  - a few requests at a time per site;
  - retries with back-off;
  - robots.txt for plain websites;
  - only official public job feeds for the big job systems.
- **Not scraped:** LinkedIn, Indeed and Naukri. They come in Phase 3, through your own browser.
- **Small downloads:** the index is split into small files by region and job field, so the dashboard loads only what a search needs.

## Run it yourself

You need Node.js 22.13 or newer.

```
npm install
npm run dev
```

Then open http://localhost:4173 for sample data from made-up companies.

| Command | What it does |
|---|---|
| npm test | Core engine, crawler and ATS accuracy tests |
| npm run e2e | Browser test of every screen, 360 to 1440 pixels wide, light and dark |
| npm run radar | A real crawl into dist/site/data (needs internet) |
| npm run eval | ATS field-by-field accuracy on the test CVs |
| npm run test:cvs | Rebuilds the test CVs (needs Playwright with Chromium) |

## Settings

- **config/radar.json** controls the crawl:
  - how often each source is visited;
  - pages per run and details per run;
  - the posting window (45 days);
  - the time budget.
- **config/sources.txt** lists your own companies, one careers link per line. The Sources screen's "Track it every hour" button adds to it through a GitHub issue that only the owner can send.
- **data/skills.txt, data/titles.txt and data/places.txt** are the plain-text knowledge files. Edit them to teach Shortlist new skills, titles or cities.

## Roadmap

1. **Phase 1, done:** Job Radar, filters and saved searches, ATS check.
2. **Phase 2:** CV studio. It writes a tailored CV and cover letter for each job, only from facts you confirm, with a truth check and a visible diff.
3. **Phase 3:** apply with approval.
   - A browser extension fills applications.
   - You approve batches on your phone with a passkey, and each application keeps a screenshot as proof.
   - LinkedIn, Indeed and Naukri jobs come in here, from your own browser.
4. **Phase 4:** recruiter outreach. A few personal emails from your own Gmail, each approved, with a shared do-not-contact list.
5. **Phase 5:** interview prep and insights showing what actually wins interviews.

## Credits

- [pdf.js](https://mozilla.github.io/pdf.js/) by Mozilla (Apache-2.0).
- [fflate](https://github.com/101arrowz/fflate) (MIT).
- Plus Jakarta Sans font (SIL Open Font License).
- The seed list of company boards comes from public job links in the SimplifyJobs New-Grad-Positions and Summer2026-Internships lists on GitHub.
- Job listings belong to the companies and boards that publish them. Shortlist links back to every original.

Made by [Debashish Kumar Bora](https://debashishkumarbora.github.io/). MIT License.
