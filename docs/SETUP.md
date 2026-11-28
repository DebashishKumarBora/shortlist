# Put Shortlist live, step by step

Everything runs on GitHub, for free. You do not need to install anything on your computer.

## 1. Make the repository

1. On github.com, signed in to your personal account, click **New repository**.
2. Name it **shortlist**, choose **Public**, and leave every box unticked. Click **Create repository**.

It has to be public so that GitHub Actions minutes are free and unlimited.

## 2. Upload the files

1. Unzip **shortlist-phase1.zip** on your computer.
2. Open the unzipped **shortlist** folder, so you can see folders like app, src and .github inside it.
3. On the new repository page, click **uploading an existing file**.
4. Select everything inside the folder with Ctrl+A, drag it onto the page, and wait for the list to finish.
5. Click **Commit changes**.
6. Check that the repository shows these folders: **.github**, app, config, data, docs, scripts, src, test.

If **.github** is missing (some browsers skip folders that start with a dot), add the three workflow files by hand:

1. Click **Add file**, then **Create new file**.
2. Type the name **.github/workflows/radar.yml**, paste in the contents of that file from the zip, and click **Commit changes**.
3. Do the same for **.github/workflows/ci.yml** and **.github/workflows/add-company.yml**.

## 3. Turn on Pages and permissions

1. In the repository, go to **Settings**, then **Pages**. Under **Source**, choose **GitHub Actions**.
2. Go to **Settings**, then **Actions**, then **General**. Under **Workflow permissions**, choose **Read and write permissions** and click **Save**. The "Track it every hour" button needs this.

## 4. Run the first crawl

Your upload in step 2 may have started a run already. If it shows a red cross, that is expected: Pages was not switched on yet. Just run it again as below.

1. Open the **Actions** tab. If GitHub asks, click **I understand my workflows, go ahead and enable them**.
2. Click **Job Radar** on the left, then **Run workflow**, then the green **Run workflow** button.
3. The first crawl visits all 4,050 company boards and takes about 15 to 30 minutes.
4. When it shows a green tick, open: **https://debashishkumarbora.github.io/shortlist/**

From then on it runs by itself at 17 minutes past every hour.

## 5. Update to a new version

New versions come as an update zip that holds only the files that changed. Most updates leave out the .github folder, because the workflows did not change. When one does change a workflow, its notes say so.

1. Unzip the update zip on your computer and open the **shortlist** folder inside it.
2. On your repository page, click the **Add file** button (to the left of the green **Code** button), then **Upload files**.
3. Select everything inside the shortlist folder with Ctrl+A and drag it onto the page. Wait until every file is listed.
4. Scroll down and click the green **Commit changes** button.
5. Open the **Actions** tab. A **Job Radar** run starts by itself within a minute, because the update changed the code. When it shows a green tick, open your dashboard and refresh the page.

The first crawl after an update can take the full 28 minutes: it reads new boards first and upgrades every saved job once. The next hourly runs finish the rest.

## 6. Install it on your iPhone

1. Open the link in **Safari**.
2. Tap the **More** button (three dots) beside the address bar, then tap **Share**. On older iPhones, tap the **Share** button at the bottom of the screen.
3. Scroll down and tap **Add to Home Screen**.
4. Keep **Open as Web App** turned on, then tap **Add**.

## 7. Accounts for you and your friends (optional)

To give everyone their own email and password, with the same data on their phone and computer, follow **docs/ACCOUNTS.md**. It takes about ten minutes and runs on Cloudflare's free plan.

## 8. Apply with the helper (optional)

To have applications filled on company sites from your approved kits, add the Shortlist helper to Chrome or Edge on your computer. Follow **docs/HELPER.md**.

## Good to know

- **Your data:** without accounts, your CV results, your facts, your tailored CVs, your tracker, saved searches and hidden jobs stay in each browser and nothing is uploaded. Profile, Your data, Download my data keeps a copy, and Import a backup restores it on another phone or computer. With accounts, they are kept in your account and sync to every device you sign in on.
- **Company logos** load from Google's free site icon service. To keep every page free of outside requests, open Profile and switch off **Show company logos**: companies then show their initials.
- **Auto-pause:** GitHub pauses scheduled workflows in a repository that has had no changes for 60 days. Adding a company through the Sources screen counts as a change. If the radar ever pauses, open Actions and click **Enable workflow**.
- **Try it on your computer first (optional):**
  1. On your personal laptop, click **Code**, then **Download ZIP**, and unzip it.
  2. In that folder, run:
     ```
     npm install
     npm run dev
     ```
  3. Open http://localhost:4173.
