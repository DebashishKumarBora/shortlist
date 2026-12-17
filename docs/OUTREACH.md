# Outreach: emails from your own Gmail

Shortlist can send the emails you approve from your own Gmail: a note to the recruiter after you apply, an
application to a company that takes CVs by email, a short note to the hiring manager, a referral ask, and a thank-you
after an interview. Each one goes out in the recipient's working hours, follows up politely in the same thread, and
stops the moment anyone replies.

It works through the **Shortlist mailer**: a small script that runs in your own Google account. Nothing goes through
anyone else's server, and Shortlist's accounts server never sees your Gmail.

## Set it up (about five minutes, once)

Shortlist's Outreach page walks you through this with a Copy button for each file.

1. Open [script.google.com](https://script.google.com/home/projects/create) with the Google account you want to send
   from, and start a new project. Name it "Shortlist mailer".
2. Replace everything in **Code.gs** with Shortlist's **mailer/Code.gs**.
3. Press **+** beside Files, choose **Script**, name it **Engine**, and paste **mailer/Engine.gs** into it.
4. Open **Project Settings** (the gear) and tick **Show "appsscript.json" manifest file in editor**. Open
   **appsscript.json** and replace it with Shortlist's **mailer/appsscript.json**. It turns on the Gmail service, which keeps
   follow-ups in the same thread, and lists exactly what the script may do.
5. **Deploy, New deployment.** Choose the type **Web app**. Execute as: **Me**. Who has access: **Anyone**. Press
   **Deploy**, then **Authorize access** and choose your account. Google warns that the app is not verified: that is
   because it is your own script, not a published app. Choose **Advanced**, then **Go to Shortlist mailer**, then
   **Allow**.
6. Copy the **Web app URL** (it ends in **/exec**) and paste it on Shortlist's Outreach page. Press **Connect**.

Then press **Send me a test** in the settings. Two emails arrive in your inbox in one conversation: that is how
follow-ups will look to recruiters.

### Your other devices

Each device holds its own random key, which never leaves it and is never synced. To send from your phone too, open
Outreach on a device that is already connected, choose **Connect another device**, and type the code it shows on the
other device. A code works once, for 15 minutes, and five wrong tries end it.

### Why "Anyone" is safe here

The web app must answer Shortlist in your browser, so it has to be reachable. It does nothing without a device key it
knows, and it only knows keys as hashes. Even the person who finds the link cannot read your mail or send anything.
To disconnect everything, run **resetPairing** from the script editor. To remove it completely, delete the project at
script.google.com.

## What it does every ten minutes

- **Sends one due email**, so emails go out minutes apart the way a person sends them, inside the recipient's working
  hours (9:00 to 17:00 on working days where the job is, by default) and within your daily limit (15 by default).
- **Follows up** after the working days you chose (4, then 9, by default). Follow-ups are replies in the same thread,
  to the recipient only.
- **Reads replies.** Interview requests ("could we set up a call?", assessment links, calendar links) move the job to
  Interview on your tracker. A polite no shows as "Not moving forward". Out-of-office replies are ignored and the
  follow-ups carry on. "Please remove me" and "wrong person" replies stop everything and add the address to your
  do-not-contact list.
- **Watches for bounces.** A bounced address ends its follow-ups. Three bounces in one day pause sending until the next
  day, which protects your Gmail's good name.
- **Sends your morning email**, if you turned it on: new strong matches from the last day, replies, follow-ups going
  out today and this week's interviews, with links back into Shortlist.

## Autopilot

Off until you turn it on. Then, for each job you apply to from that moment:

- it picks the best address: one from the posting or the company's own careers page, **never a guess**;
- it writes a short note from your facts, with two follow-ups, and runs the **truth check** on all three. If any line
  fails, nothing is written and the Outreach page says why;
- it attaches your tailored CV from the job's apply kit;
- it waits **two hours** (you can choose 1 to 12) before the email may go, so you can read it and cancel.

## Contacts

- **From the posting:** every usable address in the job description, with the words around it. An address the posting
  says to send applications to is marked "Takes applications".
- **From the company's site:** the hourly crawl reads a few pages of company websites (careers, contact, jobs) for
  careers inboxes such as careers@ or jobs@, respects robots.txt, and checks each company once a month.
- **Added by you,** and **found from a name:** type a person's name and the company's domain, and Shortlist lists the
  usual shapes of their work address after checking the domain takes email. These are guesses and may bounce, so they
  are marked as such and Autopilot never uses them.
- **People to find on LinkedIn:** the recruiter, the hiring manager and someone doing the job, as LinkedIn searches you
  open yourself, with a connection note under 300 characters to copy. Shortlist never logs in to LinkedIn or reads it.

## The shared do-not-contact list

When accounts are on, everyone on your Shortlist server shares one more safeguard: when someone you wrote to asks not to
be contacted, or the address bounces, Shortlist reports a fingerprint of the address (a SHA-256 hash, never the address
itself) to the server. Nobody else on the server can then write to it. The same list caps how many people on the server
can write to one address in a week (five), so a recruiter never gets a pile of Shortlist emails.

## Limits worth knowing

- Gmail lets personal accounts send about 500 emails a day, and Google Workspace accounts more. Shortlist caps you at
  60 a day at most, and 15 by default: a few careful emails get far more replies than many.
- The script's storage is small (about 1 MB), so finished emails drop off the mailer after 35 days. Shortlist keeps its
  own record of every email, synced to your devices when accounts are on.
- Without the Gmail service in step 4, follow-ups still go as replies, but Gmail may show them as a new conversation.

## Files

- **mailer/Code.gs**: the web app and the ten-minute timer. Plain JavaScript you can read.
- **mailer/Engine.gs**: generated from Shortlist's own TypeScript by **scripts/build-mailer.mjs**, so the app and the mailer
  agree on working hours, reading replies, the do-not-contact list and job matches.
- **mailer/appsscript.json**: the manifest, with the Gmail service and the exact permissions.

Tested in **test/mailer.test.ts** in a pretend Google account (Gmail, drafts, threads, properties and their size limits,
triggers and a clock), and end to end in **test/e2e/outreach.e2e.mjs**, where the real mailer code answers the real app.
