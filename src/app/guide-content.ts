// The Shortlist handbook: every page, what each part means, and how to do things, written for someone new to job
// hunting tools. Pictures are taken from the real app by scripts/guide-shots.mjs, which reads the "shot" entries
// here: it opens the route, finds each mark's element, and saves the picture and where each mark sits.

export interface Mark {
  /** Where the arrow points: a Playwright selector, first visible match. */
  sel: string;
  /** A different selector on phones, or false to leave this mark off the phone picture. */
  phone?: string | false;
  /** False leaves this mark off the computer picture. */
  desktop?: boolean;
  title: string;
  text: string;
}

export interface Shot {
  id: string;
  /** The page to open, as after "#/". */
  route: string;
  /** A named step the picture script runs first, such as opening a sheet. */
  setup?: string;
  /** Crop to this element instead of the top of the page. */
  focus?: string;
  phoneFocus?: string;
  /** Picture height in CSS pixels when not cropped to an element. */
  height?: number;
  /** Window height while taking it, for sheets that should show more. */
  tall?: number;
  /** Include the side list of pages. */
  full?: boolean;
  /** Start the picture at this element instead of the top of the page. */
  from?: string;
  desktop?: boolean;
  phone?: boolean;
  caption: string;
  marks: Mark[];
}

export type Block =
  | { p: string }
  | { steps: string[] }
  | { list: string[] }
  | { tip: string }
  | { wow: string }
  | { warn: string }
  | { shot: Shot }
  | { open: string; label: string }
  | { faq: [string, string][] }
  | { terms: [string, string][] };

export interface Section {
  id: string;
  title: string;
  blocks: Block[];
}

export interface Chapter {
  id: string;
  title: string;
  icon: string;
  blurb: string;
  /** Only for the admin. */
  admin?: boolean;
  sections: Section[];
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'welcome',
    title: 'Welcome to Shortlist',
    icon: 'spark',
    blurb: 'What Shortlist is, the journey from CV to offer, and how this handbook works.',
    sections: [
      {
        id: 'what',
        title: 'What Shortlist is',
        blocks: [
          { p: 'Shortlist is your personal job agent. It reads hundreds of company career sites and job boards every hour, scores every job against your CV, and helps you with each step after that: a CV tailored to the job, the application form, an email to the recruiter, practice for the interview, and a record of everything.' },
          { p: 'You stay in charge the whole way. Shortlist never applies, sends or submits anything you have not approved, and it never writes anything about you that is not in your own facts.' },
          { wow: 'Most job sites show you jobs. Shortlist tells you why each one fits, what you are missing, and then does the busy work for you: tailoring, filling forms, emailing and following up.' },
        ],
      },
      {
        id: 'journey',
        title: 'The journey, in seven steps',
        blocks: [
          { steps: [
            'Tell Shortlist where you can work, and add your CV. It reads it inside your browser in a few seconds.',
            'Open For you. Your best matches are ranked, each with the reason it fits.',
            'Save the jobs you like. They go on your Tracker, a board with a column for each stage.',
            'Tap Apply kit on a job. You get a CV, a cover letter and an email, all tailored to that job and checked for truth.',
            'Apply: the Shortlist helper fills the company\'s form on your computer, and you press Submit.',
            'Write to the recruiter from your own Gmail. Follow-ups go out by themselves and stop when they reply.',
            'When they ask to talk, Interview prep gets you ready, and Insights shows what is working.',
          ] },
          { shot: {
            id: 'tour',
            route: 'home',
            height: 820,
            full: true,
            caption: 'Shortlist on a computer. On a phone, the main pages sit in a bar at the bottom.',
            marks: [
              { sel: '.side-tab[data-tab="home"]', phone: 'nav.nav .tab[data-tab="home"]', title: 'Every page, one click away', text: 'The list on the left has every page. On a phone, For you, Jobs, Tracker, CV studio and Profile are in the bar at the bottom, and the others live inside Tracker and Profile.' },
              { sel: '.fy-hero h1', title: 'Your day at a glance', text: 'A greeting, how many jobs fit you, and the fastest way to your matches and your tracker.' },
              { sel: '.feed-sec .jcard', title: 'Your best matches', text: 'Every job is scored against your CV, with the reason in one line.' },
              { sel: '.side-tab[data-tab="guide"]', phone: false, title: 'This handbook', text: 'Always at the end of the list. Come back whenever something is new to you.' },
            ],
          } },
        ],
      },
      {
        id: 'read',
        title: 'How to use this handbook',
        blocks: [
          { list: [
            'Each chapter is one page of Shortlist. Read them in order the first time, or jump to the one you need.',
            'Pictures are taken from the real app. Numbered circles with arrows point at each part, and the matching number below the picture explains it. Point at a number in the list to light it up in the picture.',
            'Green boxes are the exciting bits worth trying. Blue boxes are tips. Yellow boxes are warnings.',
            'Every chapter ends with a button that opens the page it describes.',
            'Search at the top finds any word in the whole handbook.',
          ] },
        ],
      },
    ],
  },
  {
    id: 'start',
    title: 'Getting started',
    icon: 'upload',
    blurb: 'Choose where you can work and add your CV. Three minutes, no account needed.',
    sections: [
      {
        id: 'first',
        title: 'Your first visit',
        blocks: [
          { p: 'The first time you open Shortlist, it asks two things: where you can work, and your CV. That is all it needs to rank every job for you.' },
          { shot: {
            id: 'first',
            route: 'home',
            setup: 'first',
            height: 700,
            caption: 'The first screen. Nothing is uploaded: your CV is read inside your browser.',
            marks: [
              { sel: '.work-ask', title: 'Where can you work?', text: 'Pick your country. Shortlist then shows jobs there plus remote jobs that really hire there, and hides jobs you cannot take, such as remote jobs for US residents only. "Show every job" turns this off.' },
              { sel: '.welcome-drop', title: 'Add your CV', text: 'Drop a PDF, Word (.docx) or text file here, or tap to choose one. It is read in a few seconds, step by step.' },
              { sel: '.welcome button:has-text("Single-column CV")', title: 'No CV handy?', text: 'Try a sample CV to see how everything works. Remove it later from Profile.' },
              { sel: '.rail-card', phone: false, title: 'The job index', text: 'How many jobs Shortlist knows today, how many are new, and how many career sites it read. It refreshes every hour.' },
            ],
          } },
          { tip: 'A clean, single-column CV gives the best results everywhere, not just in Shortlist. My CV shows you exactly how job sites read yours.' },
        ],
      },
      {
        id: 'after',
        title: 'What happens next',
        blocks: [
          { steps: [
            'Shortlist reads your CV: your roles, skills, years of experience and education.',
            'It finds the jobs you can apply to from where you can work.',
            'It scores every one of them against your CV, then opens For you with your top 10.',
            'In the CV studio, press "Use my CV" once. That turns your CV into your facts, which every tailored CV and email is written from.',
          ] },
          { wow: 'Everything you add stays in this browser unless you turn on an account. No sign-up, no upload, no server copy.' },
          { open: 'home', label: 'Open For you' },
        ],
      },
    ],
  },
  {
    id: 'foryou',
    title: 'For you',
    icon: 'spark',
    blurb: 'Your daily starting point: best matches, why they fit, and your progress.',
    sections: [
      {
        id: 'page',
        title: 'The page, part by part',
        blocks: [
          { shot: {
            id: 'home',
            route: 'home',
            height: 900,
            caption: 'For you with a CV added.',
            marks: [
              { sel: '.fy-stats', title: 'Your numbers', text: 'Strong matches, good matches, jobs new today and how many you applied to. Tap a number to see those jobs.' },
              { sel: '.feed-sec .jcard .jc-match', title: 'Your match', text: 'A score out of 100. 80 and up is a strong match, 65 to 79 a good one. A weak match is grey, never red: it is only a guide.' },
              { sel: '.feed-sec .jcard .jc-why', title: 'Why it fits', text: 'The reason in plain words, such as "You have all 4 key skills they ask for" or "Missing Tableau".' },
              { sel: '.feed-sec .jcard >> nth=0 >> .jc-actions .icon-btn >> nth=0', title: 'Save it', text: 'Puts the job on your Tracker in the Saved column.' },
              { sel: '.feed-sec .jcard >> nth=0 >> .icon-btn[aria-label="Hide this job"]', title: 'Not for you?', text: 'Hides the job. You can also hide a whole company. Undo any time in Profile.' },
              { sel: '.rail-card:has-text("Your CV")', phone: false, title: 'Your CV', text: 'Its scores from the ATS check, and a shortcut to the CV studio.' },
              { sel: '.rail-card:has-text("Your applications")', phone: false, title: 'Your applications', text: 'How many jobs sit at each stage of your Tracker.' },
              { sel: '.rail-card:has-text("Saved searches")', phone: false, title: 'Saved searches', text: 'Searches you saved on Jobs. New jobs for each one show here every hour.' },
            ],
          } },
        ],
      },
      {
        id: 'score',
        title: 'How the match score works',
        blocks: [
          { p: 'The score weighs the job\'s key skills first, then the other tools it mentions, your job titles, your years of experience against what it asks for, and your degree. Internships and first jobs score lower when you already have real experience.' },
          { list: [
            'Strong match (80 to 100): apply, and consider emailing the recruiter.',
            'Good match (65 to 79): worth a tailored CV. Check the missing skills first.',
            'Fair match (below 65): only if you really want it. The reason line says what is missing.',
          ] },
          { tip: 'Your top 10 favour jobs posted in the last day when ten of them fit. Applying in the first few days of a posting gets noticed more.' },
          { open: 'home', label: 'Open For you' },
        ],
      },
    ],
  },
  {
    id: 'jobs',
    title: 'Jobs',
    icon: 'jobs',
    blurb: 'Search every job, filter it your way, and save searches that update every hour.',
    sections: [
      {
        id: 'page',
        title: 'Searching and browsing',
        blocks: [
          { shot: {
            id: 'jobs',
            route: 'jobs',
            setup: 'jobDetail',
            height: 760,
            caption: 'On a computer, the list and the selected job sit side by side. On a phone, a job opens full screen.',
            marks: [
              { sel: '.search-input', title: 'Search', text: 'Type a title, a skill or a company. "Data analyst", "Python" and "Acme" all work.' },
              { sel: '.filter-btn', title: 'Filters', text: 'Where, what kind of job, pay, years and which sites. Explained below.' },
              { sel: '.chip-row.quick', title: 'Quick filters', text: 'One tap for the common ones: jobs you can apply to, remote, your country, posted in the last 24 hours, entry level, jobs that show pay, and visa sponsors.' },
              { sel: '.sort-select', title: 'Sort', text: 'Best match first, newest first, or by pay.' },
              { sel: '.job-list .jcard', title: 'A job card', text: 'Title, company, place, pay, years asked for, when it was posted, your match and the reason. Tap it to open the job.' },
              { sel: '.jobs-pane .btn:has-text("Apply kit")', phone: false, title: 'Apply kit', text: 'A CV, cover letter and email tailored to this job, in one tap. See the CV studio chapter.' },
            ],
          } },
        ],
      },
      {
        id: 'filters',
        title: 'Filters',
        blocks: [
          { shot: {
            id: 'filters',
            route: 'jobs',
            setup: 'filters',
            focus: '.sheet',
            tall: 1150,
            caption: 'The Filters panel. Changes apply when you press Show jobs.',
            marks: [
              { sel: '.sheet .seg:has-text("Jobs I can apply to")', title: 'What to show', text: '"Jobs I can apply to" shows only jobs open to where you can work. "Also unclear remote" adds remote jobs that do not say where they hire. "All jobs" shows everything.' },
              { sel: '.sheet input[placeholder="Type a country"]', title: 'Countries and cities', text: 'Narrow to the places you want. Type a few letters and pick from the list.' },
              { sel: '.sheet .chip:has-text("Remote")', title: 'Work mode', text: 'Remote, hybrid or on-site.' },
              { sel: '.sheet .chip:has-text("Data and AI")', title: 'Job fields', text: 'Pick one or more fields, such as Data and AI or Marketing.' },
              { sel: '.sheet-foot .btn:has-text("Show jobs")', title: 'Show jobs', text: 'Applies your filters. Reset clears them.' },
            ],
          } },
          { p: 'Further down the panel you will find pay (only jobs that show pay, or a minimum), experience (years and level), when it was posted, and Sites, where you switch off any site or board you do not want jobs from.' },
        ],
      },
      {
        id: 'saved',
        title: 'Saved searches',
        blocks: [
          { steps: [
            'Set up a search and filters you like.',
            'Tap "Save this search" at the end of the row of searches, and give it a name.',
            'It appears as a chip at the top of Jobs and on For you, with the count of new jobs since you last looked.',
          ] },
          { wow: 'Saved searches update every hour on their own. Following a company on its page keeps a saved search for it too.' },
          { open: 'jobs', label: 'Open Jobs' },
        ],
      },
      {
        id: 'cards',
        title: 'Labels on job cards',
        blocks: [
          { list: [
            'New: posted in the last day.',
            'Open to India (or your country), Open worldwide, Open to Asia Pacific: a remote job whose posting says it hires where you are. Shortlist reads the posting\'s own words to decide.',
            'Visa sponsor: the posting offers sponsorship.',
            'Repost: the same job was posted before.',
            'Saved, Applied, Interview: where it sits on your Tracker.',
            'On-site, Hybrid, Remote: the work mode.',
          ] },
        ],
      },
    ],
  },
  {
    id: 'job',
    title: 'A job, up close',
    icon: 'search',
    blurb: 'Everything about one job: your match, what you are missing, who to contact and the next step.',
    sections: [
      {
        id: 'detail',
        title: 'The job details',
        blocks: [
          { shot: {
            id: 'jobdetail',
            route: 'jobs',
            setup: 'jobDetail',
            focus: '.jobs-pane',
            phoneFocus: '.sheet',
            caption: 'One job, opened. On a phone it fills the screen and you swipe down or tap Close to go back.',
            marks: [
              { sel: '.dh-actions .btn:has-text("Apply kit")', title: 'Apply kit', text: 'Makes a CV, cover letter and recruiter email for this job from your facts, truth checked.' },
              { sel: '.dh-actions a:has-text("Open posting"), .dh-actions .btn:has-text("Open posting")', title: 'Open posting', text: 'The original job on the company\'s own site, where you apply.' },
              { sel: '.dh-actions .btn:has-text("Save"), .dh-actions .btn:has-text("Saved")', title: 'Save', text: 'Puts it on your Tracker.' },
              { sel: '.dh-actions .btn:has-text("Mark applied")', title: 'Mark applied', text: 'Already applied somewhere else? Mark it so your Tracker and Insights stay right.' },
              { sel: '.why.card', title: 'Your match, explained', text: 'Which of the job\'s key skills you have, which you are missing, your years against what it asks, and where it hires.' },
              { sel: '.dh-reach', title: 'Who to contact', text: 'Email addresses in the posting or on the company\'s site, and LinkedIn searches for the recruiter and hiring manager. "Write to them" opens the email writer.' },
            ],
          } },
          { p: 'Scroll further for "The role": the full description, requirements, pay, and where the job came from.' },
          { tip: 'Tap the company name on any card to open its company page: every open job there, with your match. Press Follow to see its new jobs on For you.' },
          { open: 'jobs', label: 'Open Jobs' },
        ],
      },
    ],
  },
  {
    id: 'tracker',
    title: 'Tracker',
    icon: 'board',
    blurb: 'Every job you care about, by stage, from saved to offer.',
    sections: [
      {
        id: 'board',
        title: 'Your board',
        blocks: [
          { shot: {
            id: 'tracker',
            route: 'tracker',
            height: 640,
            caption: 'The Tracker on a computer shows every stage side by side. On a phone, tap a stage at the top to see its jobs.',
            marks: [
              { sel: '.page-head .btn:has-text("Add a job")', title: 'Add a job', text: 'Track a job from anywhere, even one Shortlist did not find: a title, a company and a link.' },
              { sel: '.track-links', phone: '.track-links', desktop: false, title: 'More pages', text: 'On phones, Outreach, Interview prep, Insights and the Apply queue open from here.' },
              { sel: '.apply-strip:has-text("Apply queue")', title: 'Apply queue', text: 'Kits waiting for your approval, and approved kits ready for the helper.' },
              { sel: '.apply-strip:has-text("Outreach")', title: 'Outreach', text: 'Emails going out and new replies, one tap away.' },
              { sel: '.tcol.st-saved .tc-head, .tcol.st-saved h3', phone: '.stage-tabs', title: 'Stages', text: 'Saved, Applied, Interview, Offer and Closed. Each card sits in one.' },
              { sel: '.tcard .tc-move', title: 'Move a job', text: 'Pick its new stage. On a computer you can also drag a card to another column.' },
              { sel: '.tcard .icon-btn[aria-label="Add a note"]', title: 'Notes', text: 'Anything to remember: a date, a name, a salary.' },
              { sel: '.tcard .ox-tag', phone: false, title: 'Email status', text: 'What happened with your emails about this job, such as "Wants to talk".' },
            ],
          } },
          { list: [
            'Saved: jobs you bookmarked.',
            'Applied: you sent an application and are waiting to hear.',
            'Interview: talking with them. The microphone button opens Interview prep for that job.',
            'Offer: an offer to weigh.',
            'Closed: turned down, withdrawn or filled. Closed jobs still count in Insights.',
          ] },
          { wow: 'Jobs move by themselves: the helper moves a job to Applied when the site confirms your application, and a reply that asks to talk moves it to Interview.' },
          { open: 'tracker', label: 'Open Tracker' },
        ],
      },
    ],
  },
  {
    id: 'cv',
    title: 'My CV: the ATS check',
    icon: 'ats',
    blurb: 'See your CV the way job sites read it, and fix what they miss.',
    sections: [
      {
        id: 'ats',
        title: 'What an ATS is, and why it matters',
        blocks: [
          { p: 'Most companies use an applicant tracking system (ATS), such as Workday, Greenhouse or Taleo, to read CVs before a person does. If it cannot read your name, your dates or your skills, a recruiter may never see you. My CV reads your CV with three readers, strict, standard and smart, and shows you what each one gets.' },
          { shot: {
            id: 'ats',
            route: 'ats',
            height: 520,
            caption: 'The ATS check for a clean CV.',
            marks: [
              { sel: '.file-line, .card:has-text("Replace")', title: 'Your file', text: 'Replace it with a newer CV, or remove it. Removing it clears your matches too.' },
              { sel: '.st-rings .ring, .ring', title: 'ATS readability', text: 'Scored on the strictest reading. A high score here holds up in any ATS.' },
              { sel: '.card:has-text("Recruiter appeal") .ring, :text("Recruiter appeal")', title: 'Recruiter appeal', text: 'How strongly your bullets show results, the way a recruiter skims.' },
              { sel: ':text("Job match")', title: 'Job match', text: 'Paste a job description to see how your CV matches it before you apply.' },
              { sel: '.seg:has-text("Fixes")', title: 'Four views', text: 'Fixes lists what to change. What ATS sees shows the fields it read. Parser test compares the three readers. Job match compares you with a job.' },
            ],
          } },
          { tip: 'Fix the items marked important first. Common ones: two-column layouts, text inside pictures, dates in odd formats, and missing contact details.' },
          { open: 'ats', label: 'Open My CV' },
        ],
      },
    ],
  },
  {
    id: 'studio',
    title: 'CV studio',
    icon: 'studio',
    blurb: 'A truthful, tailored CV, cover letter and email for every job, made from your facts.',
    sections: [
      {
        id: 'facts',
        title: 'Step 1: your facts',
        blocks: [
          { p: 'Your facts are everything Shortlist may say about you: contact details, roles, bullets, skills, education and more. Press "Use my CV" once and they are filled from your CV. Check them, fix anything, and add what is missing. Every tailored CV, letter and email is written only from these facts.' },
          { shot: {
            id: 'facts',
            route: 'studio?tab=facts',
            height: 760,
            caption: 'My facts. Changes save by themselves.',
            marks: [
              { sel: '.st-tabs .seg:has-text("My facts"), .segs .seg:has-text("My facts")', title: 'Three tabs', text: 'Tailor makes kits, My facts holds your facts, Saved lists every kit you made.' },
              { sel: 'input[aria-label="Name"]', title: 'Contact', text: 'Name, email, phone, city, links and your headline.' },
              { sel: '.role-edit', title: 'Experience', text: 'Each role with its dates and bullets. Use the arrows to reorder bullets, and Add a bullet for something new and true.' },
              { sel: ':text("Add a role")', title: 'Add a role', text: 'For a job missing from your CV.' },
            ],
          } },
          { tip: 'Bullets with numbers work best everywhere: "Cut reporting time by 60%" beats "Responsible for reporting".' },
        ],
      },
      {
        id: 'tailor',
        title: 'Step 2: tailor for a job',
        blocks: [
          { p: 'Open Tailor. Pick a saved job or one of your best matches and press Tailor. For a job from LinkedIn, Naukri, an email or anywhere else, press "Paste a job" and paste its description. You can also tap Apply kit on any job.' },
          { shot: {
            id: 'studio',
            route: 'studio',
            height: 600,
            caption: 'Tailor: your saved jobs first, then your best matches, then any job you paste.',
            marks: [
              { sel: '.card:has-text("Tailor for a saved job") .btn:has-text("Tailor")', title: 'Tailor', text: 'Makes the kit for that job in a few seconds.' },
              { sel: ':text("Tailor all")', title: 'Tailor all', text: 'A kit for every saved job in one go.' },
              { sel: '.btn:has-text("Paste a job")', title: 'Paste a job', text: 'For any job from anywhere else.' },
            ],
          } },
        ],
      },
      {
        id: 'kit',
        title: 'Step 3: your apply kit',
        blocks: [
          { shot: {
            id: 'kit',
            route: 'studio',
            setup: 'kit',
            height: 860,
            caption: 'A finished kit. On a phone, the tabs at the top switch between the CV, the letter and the email.',
            marks: [
              { sel: '.kit-head .chip:has-text("Draft")', title: 'Status', text: 'Draft while you check it, Approved when it is ready to send, Applied once you have sent it. Applied puts the job on your Tracker.' },
              { sel: '.paper', title: 'Your tailored CV', text: 'Tap any line to see why it is there, edit it, or leave it out.' },
              { sel: '.st-truth', title: 'Truth check', text: 'Every claim is checked against your facts: numbers, employers, titles and skills. Nothing untrue gets through.' },
              { sel: '.btn:has-text("Download PDF")', title: 'Download', text: 'A PDF or Word file, each read back by three ATS readers before you get it.' },
              { sel: '.st-letter .segs', phone: false, title: 'Cover letter', text: 'Warm, formal or short. Copy it, or download it as PDF or Word.' },
            ],
          } },
          { shot: {
            id: 'kit2',
            route: 'studio',
            setup: 'kit',
            from: '.st-changes',
            height: 500,
            caption: 'Further down the kit: what changed, gaps and the email.',
            marks: [
              { sel: '.st-changes', title: 'What changed', text: 'Every change from your original CV, word by word, and why. Tap a change to undo it.' },
              { sel: '.st-gaps', title: 'Gaps', text: 'Skills the job asks for that your facts do not show. Shortlist never adds them. If one is true, add it to your facts.' },
              { sel: '.st-email-card .btn:has-text("Send from my Gmail")', phone: false, title: 'Email to the recruiter', text: 'Send it from your own Gmail with Outreach, or copy it. On a phone, it is under the Email tab.' },
            ],
          } },
          { wow: 'The truth check is strict on purpose. A result moved to a different employer, a title you never had or a bigger number all fail it.' },
          { list: [
            'Choices for this job (bottom right): your headline or the job\'s title, your summary or one written for the job, one page or two, modern or classic, A4 or US Letter.',
            'Optional AI polish on Chrome for desktop uses the AI built into the browser: free, on your device. Its suggestions pass the same truth check.',
          ] },
          { open: 'studio', label: 'Open the CV studio' },
        ],
      },
    ],
  },
  {
    id: 'apply',
    title: 'Apply with the helper',
    icon: 'send',
    blurb: 'Approve on any device; the helper fills the form on your computer and you press Submit.',
    sections: [
      {
        id: 'page',
        title: 'The Apply page',
        blocks: [
          { shot: {
            id: 'apply',
            route: 'apply',
            height: 820,
            caption: 'Apply. On phones it opens from Tracker.',
            marks: [
              { sel: '.card:has-text("Add the Shortlist helper") ol, .card:has-text("Add the Shortlist helper")', title: 'Add the helper', text: 'A free extension for Chrome or Edge. Four steps, about two minutes. Full steps below.' },
              { sel: '.btn:has-text("Download the helper")', title: 'Download', text: 'Gets the helper as a zip file.' },
              { sel: '.card:has-text("Your details for forms") :text("Edit")', title: 'Your details for forms', text: 'Notice period, pay, work rights and other answers forms always ask, saved once.' },
              { sel: '.btn:has-text("Approve")', title: 'Approve', text: 'Approve a kit after checking it. Approved kits are ready to send.' },
              { sel: '.btn:has-text("Make 5 kits")', title: 'Kits in bulk', text: 'Truth-checked kits for your top picks in one tap. You still approve each one.' },
              { sel: '.card:has-text("Sent with the helper")', title: 'Proof', text: 'Every confirmed application with the site\'s own words, the time and a screenshot.' },
            ],
          } },
        ],
      },
      {
        id: 'install',
        title: 'Install the helper (computer only)',
        blocks: [
          { steps: [
            'On Apply, press Download the helper, then unzip the file.',
            'Open chrome://extensions in Chrome, or edge://extensions in Edge, and turn on Developer mode.',
            'Press Load unpacked and choose the unzipped shortlist-helper folder.',
            'Come back to Apply and refresh the page. It says the helper is ready.',
          ] },
          { warn: 'Chrome shows a reminder that developer mode is on. That is normal for extensions added this way.' },
        ],
      },
      {
        id: 'use',
        title: 'Apply to a job',
        blocks: [
          { steps: [
            'Approve a kit, on your phone or computer.',
            'On your computer, press "Apply with the helper" on the approved kit.',
            'The company\'s form opens and the helper fills it: your details, the tailored CV and letter as files, and your saved answers. A panel lists what it filled, what to check and what only you can answer.',
            'Check everything, answer the rest, and press Submit yourself.',
            'When the site confirms, the job moves to Applied with proof.',
          ] },
          { list: [
            'Works on Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Workday and most company forms.',
            'It never fills gender, race, disability, veteran status or similar questions, never ticks consent boxes, and never presses Submit.',
            'Answer a new question once and it fills it next time.',
            'LinkedIn and Naukri applications stay manual: those sites ban automated applying.',
          ] },
          { open: 'apply', label: 'Open Apply' },
        ],
      },
    ],
  },
  {
    id: 'outreach',
    title: 'Outreach: emails from your Gmail',
    icon: 'outreach',
    blurb: 'Write to recruiters from your own Gmail, in their working hours, with follow-ups that stop on reply.',
    sections: [
      {
        id: 'why',
        title: 'Why email the recruiter',
        blocks: [
          { p: 'A short, polite note to a real person after you apply is one of the best ways to get noticed. Outreach writes it from your facts, sends it from your own Gmail at a good time for them, follows up if they do not reply, and tells you when they do.' },
          { wow: 'Autopilot can do all of this after every application, and every email still passes the truth check and waits for you to check it.' },
        ],
      },
      {
        id: 'setup',
        title: 'Set up your mailer (once, about five minutes)',
        blocks: [
          { p: 'Emails go through a small script in your own Google account, called the mailer. Shortlist\'s server never sees your Gmail.' },
          { shot: {
            id: 'setup',
            route: 'outreach',
            setup: 'setup',
            height: 900,
            caption: 'The six steps, on the Outreach page.',
            marks: [
              { sel: '.ox-step >> nth=0', title: 'Start a project', text: 'Opens Apps Script in your Google account. Use the account you want to send from.' },
              { sel: '.ox-file >> nth=0', title: 'Copy each file', text: 'One button per file. Paste each into the script editor as the step says.' },
              { sel: '.ox-step >> nth=4', title: 'Deploy', text: 'As a Web app. Execute as: Me. Who has access: Anyone. Google warns the app is not verified because it is your own script: Advanced, then Go to, then Allow.' },
              { sel: '.ox-setup input[aria-label="Web app URL"]', title: 'Connect', text: 'Paste the Web app URL (it ends in /exec) and press Connect.' },
            ],
          } },
          { steps: [
            'Open Outreach and press "New Apps Script project".',
            'Copy Code.gs and paste it over everything in the editor\'s Code.gs.',
            'Add a script file named Engine and paste Engine.gs into it.',
            'In Project Settings, tick "Show appsscript.json manifest file in editor", then replace appsscript.json.',
            'Deploy as a Web app (Execute as: Me, Who has access: Anyone), and allow access.',
            'Paste the Web app URL into Outreach and press Connect.',
            'Press "Send me a test". Two emails arrive in one conversation: that is how follow-ups look.',
          ] },
          { tip: 'To send from your phone too: on a connected computer, open Outreach, press "Connect another device", and type the code on your phone. Codes last 15 minutes.' },
        ],
      },
      {
        id: 'write',
        title: 'Write to someone',
        blocks: [
          { p: 'Open the email writer from a job ("Write to them" under Who to contact) or from a kit ("Send from my Gmail").' },
          { shot: {
            id: 'compose',
            route: 'studio',
            setup: 'compose',
            focus: '.sheet',
            tall: 1500,
            caption: 'The email writer.',
            marks: [
              { sel: '.cx-who.on', title: 'Who to email', text: 'Addresses found in the posting or on the company site. "Takes applications" marks the one the posting says to send CVs to.' },
              { sel: '.cx-more:has-text("Add an address")', title: 'More ways to find someone', text: 'Add an address you know, find a work address from a name (marked as a guess), or search LinkedIn for the recruiter, the hiring manager or someone in the team.' },
              { sel: 'input[aria-label="Subject"]', title: 'Your email', text: 'Written from your facts. Edit anything. "Write it again" starts fresh.' },
              { sel: '.st-check', title: 'Truth check', text: 'Checks every claim as you type. An untrue line stops the email until you fix it.' },
              { sel: '.cx-more:has-text("Follow-ups")', phone: false, title: 'Follow-ups', text: 'Up to two, after the working days you choose. They stop the moment anyone replies.' },
              { sel: '.cx-actions .btn.primary', title: 'Send from my Gmail', text: 'Hands it to your mailer. It goes out in their working hours. You can cancel it in Outreach until then.' },
            ],
          } },
          { list: [
            'Application by email: for postings that say "send your CV to". Sending it marks the job Applied.',
            'Note after applying: a short hello to the recruiter after you applied online.',
            'Note to the hiring manager, or a referral ask to someone in the team.',
            'Every email says "if this is not the right inbox, just let me know", so nobody feels spammed.',
          ] },
        ],
      },
      {
        id: 'page',
        title: 'The Outreach page',
        blocks: [
          { shot: {
            id: 'outreach',
            route: 'outreach',
            setup: 'replies',
            height: 560,
            caption: 'A reply that asks to talk, already moved to Interview on the Tracker.',
            marks: [
              { sel: '.ox-tiles', title: 'Today', text: 'Sent today against your daily limit, emails going out, emails waiting on a reply, and replies.' },
              { sel: '.page-head .btn:has-text("Check now")', title: 'Check now', text: 'The mailer works every ten minutes on its own. This asks it to work now.' },
              { sel: '.ox-mails .chip-row', title: 'Four lists', text: 'Going out (cancel any), Sent (stop follow-ups), Replies, and Needs a look for bounces or problems.' },
              { sel: '.ox-reply', title: 'The reply', text: 'Their new words, without the quoted email, and what it means: Wants to talk, Friendly reply, Not moving forward or Asked not to be contacted.' },
              { sel: '.ox-mail .btn:has-text("Prepare")', title: 'Prepare', text: 'Opens Interview prep for this job.' },
            ],
          } },
        ],
      },
      {
        id: 'settings',
        title: 'Settings, Autopilot and safety',
        blocks: [
          { shot: {
            id: 'outreachsettings',
            route: 'outreach',
            focus: '.ox-settings',
            tall: 2000,
            caption: 'How it sends.',
            marks: [
              { sel: '.ox-settings input[aria-label="Emails a day at most"]', title: 'Daily limit', text: '15 a day by default. A few careful emails get far more replies than many.' },
              { sel: '.ox-hours', title: 'Working hours and days', text: 'Emails wait for these hours on these days, in the recipient\'s time zone when "Their working hours" is on.' },
              { sel: '.ox-settings .toggles', title: 'Choices', text: 'Their working hours, attach your tailored CV, move interview replies to Interview, and the morning email.' },
              { sel: '.btn:has-text("Send me a test")', title: 'Send me a test', text: 'Two emails to yourself in one conversation, to check everything works.' },
            ],
          } },
          { shot: {
            id: 'outreachside',
            route: 'outreach',
            focus: '.ox-side',
            tall: 2000,
            caption: 'Autopilot, your do-not-contact list and your mailer.',
            marks: [
              { sel: '.ox-auto', title: 'Autopilot', text: 'After each application, it emails the recruiter with your tailored CV. Only real addresses, never guesses, each truth checked, and each waits two hours so you can cancel.' },
              { sel: '.card:has-text("Do not contact")', title: 'Do not contact', text: 'Addresses or whole companies (@company.com) Shortlist never emails. "Please remove me" replies are added by themselves.' },
              { sel: '.ox-side .card:has(h3:text-is("Your mailer"))', title: 'Your mailer', text: 'Which Gmail it sends from, your connected devices, and Connect another device.' },
            ],
          } },
          { list: [
            'Morning email: turn it on for a daily summary of new strong matches, replies, follow-ups going out and this week\'s interviews.',
            'Three bounces in one day pause sending until tomorrow, which protects your Gmail\'s good name.',
            'With accounts on, everyone on your Shortlist server shares a do-not-contact list, kept as fingerprints, never addresses, and no address gets more than five Shortlist emails a week.',
          ] },
          { open: 'outreach', label: 'Open Outreach' },
        ],
      },
    ],
  },
  {
    id: 'prep',
    title: 'Interview prep',
    icon: 'prep',
    blurb: 'Likely questions, your stories, spoken practice with feedback, and a thank-you that sends itself.',
    sections: [
      {
        id: 'page',
        title: 'Getting ready for one interview',
        blocks: [
          { shot: {
            id: 'prep',
            route: 'prep',
            height: 900,
            caption: 'Interview prep for a job at the Interview stage.',
            marks: [
              { sel: '.prep-pick', title: 'Pick the job', text: 'Jobs at the Interview stage come first. Any job you saved works.' },
              { sel: '.prep-group h4 >> nth=0', title: 'Likely questions', text: 'Picked for this job: about you, your skills, "tell me about a time", the field and level, and the end of the interview.' },
              { sel: '.prep-q .btn >> nth=0', title: 'Practise', text: 'Answer out loud or type, and get a score with tips.' },
              { sel: '.prep-last', title: 'Your last score', text: 'Shows beside each question you practised.' },
              { sel: '.prep-interview', phone: false, title: 'The interview', text: 'When, who with and their email. Add it to your calendar, and schedule a thank-you.' },
              { sel: '.prep-ask', phone: false, title: 'Questions to ask them', text: 'Pick two or three. Copy them all with one tap.' },
            ],
          } },
          { shot: {
            id: 'prep2',
            route: 'prep',
            from: '.prep-stories',
            height: 420,
            caption: 'Further down: your stories, and on a phone the interview and questions to ask.',
            marks: [
              { sel: '.prep-stories', title: 'Your stories', text: 'Five or six true stories answer most "tell me about a time" questions. Ideas come from your own results.' },
              { sel: '.prep-interview', desktop: false, title: 'The interview', text: 'When, who with and their email. Add it to your calendar, and schedule a thank-you.' },
              { sel: '.prep-ask', desktop: false, title: 'Questions to ask them', text: 'Pick two or three. Copy them all with one tap.' },
            ],
          } },
        ],
      },
      {
        id: 'practice',
        title: 'Practise out loud',
        blocks: [
          { shot: {
            id: 'practice',
            route: 'prep',
            setup: 'practice',
            focus: '.sheet',
            tall: 1000,
            caption: 'Feedback on a practice answer.',
            marks: [
              { sel: '.prep-question', title: 'The question', text: 'Read it, take a breath, then answer as you would in the room.' },
              { sel: '.prep-practice textarea', title: 'Your answer', text: 'Press Speak (Chrome and Edge) and your words appear here, or type them.' },
              { sel: '.prep-score', title: 'Your score', text: 'Out of 100, with what went well.' },
              { sel: '.prep-tips, .prep-good', title: 'Tips', text: 'Length and pace, filler words, the four parts of a story, a number in the result, and your own part.' },
            ],
          } },
          { p: 'For "tell me about a time" questions, use four parts, often called STAR:' },
          { list: [
            'Situation: what was going on, in a sentence or two.',
            'Task: what you had to do.',
            'Action: what you did yourself. Say "I", not only "we".',
            'Result: what changed, with a number if you can.',
          ] },
          { tip: 'Aim for one to two minutes, about 150 to 300 words. Only your score is kept, never the recording or your words.' },
        ],
      },
      {
        id: 'after',
        title: 'Your stories, the calendar and the thank-you',
        blocks: [
          { steps: [
            'Under Your stories, press Add a story, or start from an idea taken from your own results. Fill in the situation yourself: Shortlist never invents it.',
            'Under The interview, add the date, time, who you meet and their email, then Save.',
            'Press "Add to my calendar" for a calendar file with a reminder the evening before.',
            'Press "Schedule the thank-you". It goes out a few hours after the interview, in their working hours. Add one thing you talked about first, and it mentions it.',
          ] },
          { open: 'prep', label: 'Open Interview prep' },
        ],
      },
    ],
  },
  {
    id: 'insights',
    title: 'Insights',
    icon: 'chart',
    blurb: 'Your search in numbers, and what is actually winning you interviews.',
    sections: [
      {
        id: 'page',
        title: 'Reading your numbers',
        blocks: [
          { shot: {
            id: 'insights',
            route: 'insights',
            height: 900,
            caption: 'Insights early on. Comparisons appear once there is enough to compare.',
            marks: [
              { sel: '.ins-tiles >> nth=0', title: 'From saved to offer', text: 'How many jobs reached each stage, and how many applications became interviews.' },
              { sel: '.ins-funnel', title: 'The funnel', text: 'The same numbers as bars, so you can see where jobs drop off.' },
              { sel: '.card:has-text("Your emails") .ins-tiles', title: 'Your emails', text: 'Sent, replies and your reply rate, requests to talk, and bounces.' },
              { sel: '.card:has-text("The last eight weeks")', title: 'Eight weeks', text: 'Applications and emails each week. Steady weeks beat big bursts.' },
              { sel: '.ins-findings', title: 'What works for you', text: 'Tailored or not, emailed or not, strong matches, applying early, a person or an inbox: each compared once both sides have at least five applications.' },
            ],
          } },
          { tip: 'Insights are only as good as your Tracker. Move jobs to Interview, Offer or Closed as you hear back.' },
          { open: 'insights', label: 'Open Insights' },
        ],
      },
    ],
  },
  {
    id: 'sources',
    title: 'Sources',
    icon: 'sources',
    blurb: 'Where Shortlist looks for jobs, and how to add any company.',
    sections: [
      {
        id: 'page',
        title: 'Where jobs come from',
        blocks: [
          { shot: {
            id: 'sources',
            route: 'sources',
            height: 760,
            caption: 'Sources.',
            marks: [
              { sel: '.view-sources .tiles, .view-sources .tile', title: 'The radar today', text: 'Career sites tracked, how many work, any that need attention, and jobs in the index.' },
              { sel: '.card:has-text("Add any company") input', title: 'Add any company', text: 'Paste a careers page link. Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Workable and Recruitee links are read straight from their job feeds.' },
              { sel: '.site-grid', title: 'Sites and boards', text: 'Every site Shortlist reads, with its job count. Switch any off in Jobs, Filters, Sites.' },
              { sel: '.site-tile.later', title: 'Sites Shortlist does not read', text: 'LinkedIn, Indeed, Naukri, Glassdoor, Foundit and Wellfound ban automated reading. Paste their jobs into the CV studio to tailor for them.' },
            ],
          } },
          { list: [
            'Each career site is checked every one to six hours, and only changes are downloaded.',
            'Shortlist reads public job feeds that companies publish themselves, and links back to every original posting.',
            'The hourly crawl also reads a few pages of company websites for careers inboxes, such as careers@, for Outreach.',
          ] },
          { open: 'sources', label: 'Open Sources' },
        ],
      },
    ],
  },
  {
    id: 'profile',
    title: 'Profile and your data',
    icon: 'user',
    blurb: 'Your CV, where you can work, the look, and your data: back it up, move it, delete it.',
    sections: [
      {
        id: 'page',
        title: 'The Profile page',
        blocks: [
          { shot: {
            id: 'settings',
            route: 'settings',
            height: 880,
            caption: 'Profile.',
            marks: [
              { sel: '.card:has-text("Shortlist on your phone")', title: 'On your phone', text: 'How to add Shortlist to your Home Screen. See the phone chapter.' },
              { sel: '.card:has-text("Your CV") .btn:has-text("Replace")', title: 'Your CV', text: 'Its scores, the ATS check, your facts, replace or remove.' },
              { sel: '.btn:has-text("Change countries")', title: 'Where you can work', text: 'Change the countries that decide which jobs you can apply to.' },
            ],
          } },
          { shot: {
            id: 'settings2',
            route: 'settings',
            from: '.card:has-text("Appearance")',
            height: 500,
            caption: 'Further down Profile.',
            marks: [
              { sel: '.card:has-text("Appearance") .segs', title: 'Appearance', text: 'Match your device, light or dark.' },
              { sel: '.card:has-text("Hidden jobs")', title: 'Hidden jobs and companies', text: 'What you hid, and a way to bring it back.' },
              { sel: '.btn:has-text("Download my data")', title: 'Your data', text: 'Download a backup, import it on another device, or delete everything.' },
              { sel: '.card:has-text("What is coming")', title: 'What is coming', text: 'What is done and what is next.' },
            ],
          } },
          { list: [
            'Company logos: switch them off to show initials only.',
            'Job sources: a shortcut to Sources.',
            'On phones, My CV, Sources, Admin and this handbook open from Profile.',
          ] },
          { open: 'settings', label: 'Open Profile' },
        ],
      },
    ],
  },
  {
    id: 'phone',
    title: 'Shortlist on your phone',
    icon: 'phone',
    blurb: 'Add it to your Home Screen and use it like an app.',
    sections: [
      {
        id: 'install',
        title: 'Add it to your Home Screen',
        blocks: [
          { p: 'Shortlist works in any phone browser, and opens full screen from its own icon once added.' },
          { steps: [
            'iPhone: open Shortlist in Safari, tap the Share button, then Add to Home Screen, then Add.',
            'Android: open it in Chrome, tap the menu, then Install app or Add to Home screen.',
            'Open it from the new icon. It keeps its own copy of your data, so sign in there, or import a backup from Profile.',
          ] },
          { shot: {
            id: 'phonehome',
            route: 'home',
            desktop: false,
            caption: 'For you on a phone.',
            marks: [
              { sel: 'nav.nav', title: 'The bottom bar', text: 'For you, Jobs, Tracker, CV studio and Profile.' },
              { sel: '.feed-sec .jcard', title: 'Cards built for thumbs', text: 'Tap a card to open the job full screen. Save and hide sit at its bottom right.' },
            ],
          } },
          { list: [
            'Apply, Outreach, Interview prep and Insights open from the buttons at the top of Tracker.',
            'My CV, Sources, Admin and this handbook open from Profile.',
            'Approve kits and answer emails on your phone. Applying with the helper needs a computer, because phones cannot run extensions.',
          ] },
        ],
      },
    ],
  },
  {
    id: 'accounts',
    title: 'Accounts and sync',
    icon: 'key',
    blurb: 'Optional sign-in to keep the same Shortlist on your phone and computer.',
    sections: [
      {
        id: 'how',
        title: 'How accounts work',
        blocks: [
          { p: 'Accounts are optional and invite only. When the person running your Shortlist turns them on, you sign in with an email and a password, and your CV results, facts, kits, Tracker, searches, answers, emails and stories stay the same on every device.' },
          { list: [
            'Join with an invite link, or ask to join and wait for approval.',
            'Your password never leaves your device as typed: the browser turns it into a key first, and the server keeps only a salted hash of that.',
            'Signing out removes your data from that device. It stays safe in your account.',
            'The admin sees counts only, never what you saved.',
            'Forgot your password? Ask the admin for a reset link. It works once, for 48 hours.',
          ] },
        ],
      },
    ],
  },
  {
    id: 'admin',
    title: 'Admin',
    icon: 'users',
    admin: true,
    blurb: 'For you only: invites, approvals, and looking after accounts.',
    sections: [
      {
        id: 'tasks',
        title: 'What you can do',
        blocks: [
          { list: [
            'Invites: make a link for a friend. It works once, can be locked to one email, and lasts 1 to 30 days.',
            'Requests: approve or decline people who asked to join.',
            'People: see each account\'s counts (kits, jobs, applications with the helper, emails) and when they were last seen. Pause, remove, or make a password reset link.',
            'You never see anyone\'s CV, facts, kits or emails.',
          ] },
          { tip: 'Removing a person deletes their data for good. Pausing keeps it and blocks sign-in.' },
          { open: 'admin', label: 'Open Admin' },
        ],
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy and safety',
    icon: 'lock',
    blurb: 'What stays where, what Shortlist will never do, and why you can trust what it writes.',
    sections: [
      {
        id: 'where',
        title: 'Where your data lives',
        blocks: [
          { list: [
            'Without an account: everything stays in this browser. Nothing is uploaded.',
            'With an account: your data syncs through your Shortlist server, kept apart from everyone else\'s.',
            'Your mailer runs in your own Google account. Shortlist\'s server never sees your Gmail.',
            'The helper talks only to Shortlist and to the application tabs it opened.',
          ] },
        ],
      },
      {
        id: 'never',
        title: 'What Shortlist never does',
        blocks: [
          { list: [
            'Never applies, sends or submits without your approval.',
            'Never writes a claim about you that is not in your facts.',
            'Never fills gender, race, ethnicity, disability, veteran status, ID numbers or similar.',
            'Never scrapes LinkedIn, Indeed, Naukri or other sites that ban it, and never logs in to them for you.',
            'Never emails anyone on your do-not-contact list, or anyone who asked a Shortlist user not to write.',
          ] },
          { wow: 'Two independent reviews tried to break the truth check with hundreds of tricky lines. Every one of those cases is now a permanent test.' },
        ],
      },
    ],
  },
  {
    id: 'help',
    title: 'Problems and questions',
    icon: 'info',
    blurb: 'Quick fixes for common problems, and answers to common questions.',
    sections: [
      {
        id: 'faq',
        title: 'Fixes and answers',
        blocks: [
          { faq: [
            ['My matches look wrong.', 'Open My CV and check What ATS sees: if a skill or role is missing there, Shortlist cannot see it either. Then check Where you can work in Profile.'],
            ['I see very few jobs.', 'In Jobs, open Filters and press Reset, or choose "Also unclear remote" or "All jobs" under What to show.'],
            ['The truth check stops my CV or email.', 'It lists each claim it cannot find in your facts and how to fix it. If the claim is true, add it to My facts in the CV studio.'],
            ['The helper says it is not installed.', 'Refresh Apply after loading the extension, and make sure it is switched on in chrome://extensions.'],
            ['The helper did not fill everything.', 'Real forms vary. The panel lists what is left, with Go to buttons, and Fill again retries.'],
            ['Connect says "not a web app link".', 'Copy the Web app URL from Deploy, Manage deployments in Apps Script. It ends in /exec.'],
            ['"Your mailer did not answer".', 'In the deployment, Execute as must be Me and Who has access must be Anyone. After changing it, deploy a new version.'],
            ['My follow-up started a new conversation.', 'The Gmail service is off in the script. Redo step 4 of the mailer setup, replacing appsscript.json.'],
            ['Nothing is going out.', 'Check the daily limit, the working hours and days, and whether sending is paused after bounces. Emails also wait for the recipient\'s working hours.'],
            ['Speak does nothing in practice.', 'Spoken practice needs Chrome or Edge and microphone access for this site. Typing always works.'],
            ['I changed phones.', 'With an account, sign in. Without one, use Download my data in Profile on the old device and Import a backup on the new one.'],
            ['Can Shortlist read LinkedIn or Naukri jobs?', 'Not automatically: those sites ban it. Paste the job\'s description into the CV studio to tailor for it, and add it to your Tracker.'],
          ] },
        ],
      },
    ],
  },
  {
    id: 'glossary',
    title: 'Words used in Shortlist',
    icon: 'book',
    blurb: 'Plain meanings for every term in the app.',
    sections: [
      {
        id: 'terms',
        title: 'From A to Z',
        blocks: [
          { terms: [
            ['Apply kit', 'A CV, cover letter and recruiter email tailored to one job, truth checked.'],
            ['Approved', 'A kit you checked and are happy to send.'],
            ['ATS', 'Applicant tracking system: the software companies use to read and sort CVs.'],
            ['Autopilot', 'Outreach writing and sending an email after each application, with a wait so you can cancel.'],
            ['Bounce', 'An email the address could not receive, usually because it does not exist.'],
            ['Can apply', 'A job open to where you can work.'],
            ['Do-not-contact list', 'Addresses and companies Shortlist will never email.'],
            ['Facts', 'Everything Shortlist may say about you, confirmed by you.'],
            ['Follow-up', 'A short reminder email in the same conversation, sent when there is no reply.'],
            ['Helper', 'The Shortlist extension for Chrome or Edge that fills application forms.'],
            ['Job Radar', 'The hourly search across career sites and job boards.'],
            ['Mailer', 'The small script in your Google account that sends your approved emails.'],
            ['Match', 'Your score out of 100 for a job: 80 and up strong, 65 to 79 good.'],
            ['Morning email', 'A daily summary from your mailer: new matches, replies, follow-ups and interviews.'],
            ['Open to your country', 'A remote job whose posting says it hires where you are.'],
            ['Proof', 'The site\'s own confirmation of your application, saved with the time and a screenshot.'],
            ['Saved search', 'A search with filters that shows its new jobs every hour.'],
            ['STAR', 'Situation, task, action, result: the four parts of a "tell me about a time" answer.'],
            ['Tracker', 'Your board of jobs by stage.'],
            ['Truth check', 'The check that every claim in your CV, letter and email is in your facts.'],
            ['Working hours', 'When emails go out: 9 to 5 on working days where the job is, unless you change it.'],
          ] },
        ],
      },
    ],
  },
];
