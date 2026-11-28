# Accounts: your own sign-in, for you and your friends

With accounts on, everyone who uses your Shortlist gets their own email and password, and their CV results, facts, kits, tracker and searches stay the same on their phone and their computer. You are the only admin: you invite people, approve requests, pause or remove accounts and make password reset links. You see how many items each person saved, never what is in them.

It runs on Cloudflare's free plan. The free plan allows 100,000 requests a day and 5 GB of storage, and a small group of friends uses a small part of that. No card is needed.

Without accounts, Shortlist keeps working exactly as before, with everything in each browser.

Do every step on your personal laptop, signed in to your personal accounts.

## 1. Make a free Cloudflare account

1. Go to **dash.cloudflare.com** and sign up with your personal email.
2. Confirm your email from the message Cloudflare sends.
3. In the dashboard, click **Workers & Pages** in the left menu once. This also sets up your free workers.dev address, which the server uses.

## 2. Make an API token for GitHub

1. Open **dash.cloudflare.com/profile/api-tokens** (or click your profile icon at the top right, then **My Profile**, then **API Tokens**).
2. Click **Create Token**.
3. Next to **Edit Cloudflare Workers**, click **Use template**.
4. Under **Account Resources**, keep **Include** and pick your account.
5. Under **Zone Resources**, keep **Include** and pick **All zones**.
6. Click **Continue to summary**, then **Create Token**.
7. Click **Copy**. Cloudflare shows this token only once, so paste it straight into step 4 below.

## 3. Copy your Account ID

1. Click **Workers & Pages** in the left menu.
2. Under **Account Details**, click the copy button next to **Account ID**.

## 4. Add three secrets to GitHub

1. Open your **shortlist** repository on github.com.
2. Click **Settings**, then **Secrets and variables** in the left menu, then **Actions**.
3. Click **New repository secret** and add each of these, one at a time:

| Name | Secret |
|---|---|
| CLOUDFLARE_API_TOKEN | The token from step 2 |
| CLOUDFLARE_ACCOUNT_ID | The Account ID from step 3 |
| SHORTLIST_ADMIN_EMAIL | Your personal email. Only this email can become the admin. |

Copy the names exactly as written, in capitals.

## 5. Put the server live

1. Open the **Actions** tab.
2. Click **Accounts server** on the left, then **Run workflow**, then the green **Run workflow** button.
3. It takes about two minutes. When it shows a green tick, it has put the server live, checked that it answers and saved its address in **config/cloud.json**.
4. It then starts **Job Radar**, which rebuilds the site with sign-in turned on. That run also crawls jobs, so it takes 15 to 30 minutes.

## 6. Make your admin account

1. When Job Radar shows a green tick, open **https://debashishkumarbora.github.io/shortlist/** and refresh the page.
2. You see **Set up Shortlist**. Enter your name, the same email you saved as SHORTLIST_ADMIN_EMAIL, and a password of at least 8 characters.
3. Click **Create account**.

Everything already in that browser, such as your CV results, facts and tracker, moves into your account. On any other device, sign in with the same email and password and it all appears there.

## 7. Invite a friend

1. Click **Admin** in the side bar on a computer, or open **Profile** and tap **Admin** on a phone.
2. Under **Invite someone**, type their email (optional: with it, only that email can use the link), a note if you like, and pick how long it stays valid.
3. Click **Create invite link**, then **Copy link** or **Share** and send it to them.
4. They open the link, choose a password, and they are in. Each link works once.

People can also open the site and ask for an account without a link. They wait until you approve them: open **Admin**, and under **Waiting for approval**, click **Approve** or **Decline**.

## 8. When someone forgets their password

1. Open **Admin**, find them under **People**, and click **Reset link**.
2. Send them the link. It works once, within 48 hours, and lets them choose a new password.

## 9. Shortlist on an iPhone

1. Open the site in **Safari**.
2. Tap the **More** button (three dots) beside the address bar, then tap **Share**. On older iPhones, tap the **Share** button at the bottom of the screen.
3. Scroll down and tap **Add to Home Screen**.
4. Keep **Open as Web App** turned on, then tap **Add**.
5. Open Shortlist from its new icon and sign in once. It opens full screen, like an app.

The Home Screen app keeps its own sign-in, separate from Safari, which is why you sign in once more there.

## What the admin can see

- Each person's name, email, when they joined and were last seen, and how many kits, tracker items and proofs they saved, with the space they use.
- Never what is in them: not their CV, facts, kits, tracker or answers.

## How passwords are kept

Your browser turns your password into a key with 600,000 rounds of PBKDF2 before anything is sent. The server stores only a salted hash of that key, so nobody, including the admin, can read a password. Sign-ins end after 60 days without use, and signing out removes your data from that device.

## Turning accounts off

Delete **config/cloud.json** from the repository. The next Job Radar run builds the site without sign-in, and everyone's data stays in their own browser again. The server and its data stay on Cloudflare until you delete the **shortlist-accounts** Worker under **Workers & Pages**.

## If something goes wrong

- **The workflow says secrets are missing:** check the three names in step 4, letter for letter.
- **Authentication error, code 10000:** the token was made from another template. Make a new one with **Edit Cloudflare Workers** (step 2) and replace the CLOUDFLARE_API_TOKEN secret: click the pencil next to it, paste, and click **Update secret**.
- **It mentions a workers.dev subdomain:** open **Workers & Pages** in Cloudflare once, then run the workflow again.
- **The site still has no sign-in:** wait for the Job Radar run that the Accounts server run started, then refresh the page.
- **Your admin email had a typo:** fix the SHORTLIST_ADMIN_EMAIL secret and run **Accounts server** again. If you already made an account with the right email, it becomes the admin the next time you open Shortlist. If not, use **Set up Shortlist** again with the right email. Until an admin exists, other accounts wait.
