# Motive Academy — Student App

The app works for four kinds of user: **students**, **parents**, **teachers** and the **admin**.
It runs in any phone browser and installs on the home screen like a normal app.

- **Students:** home, schedule & attendance, homework, results, payments, points & coins, ranking (group / branch / course), coin shop, news & events
- **Parents:** the same information for each of their children (view only)
- **Teachers:** mark attendance, post homework, add test results
- **Admin:** dashboard, news & events, people & logins, groups & timetable, payments, shop items & orders, bonus points

Languages: English, Русский, O'zbekcha (switch on the login screen or in Profile).

---

## 1. Try it first (demo mode)

While `js/config.js` is empty, the app runs in **demo mode** with sample data saved only in your browser.
Demo password for every account: **demo123** (tap a demo button on the login screen).

---

## 2. Create the database (Supabase, free) — about 15 minutes

1. Go to **supabase.com** → *Start your project* → sign in with GitHub.
2. **New project** → name `motive-academy`, choose a strong database password (save it), region **Central EU (Frankfurt)** → *Create*.
3. Left menu **SQL Editor** → *New query* → open `supabase/schema.sql` from this folder, copy **everything**, paste, press **Run**. You should see "Success".
4. Left menu **Authentication → Sign In / Providers → Email**:
   - turn **OFF** "Confirm email" (no e-mails are used — people log in with their phone number)
   - keep "Allow new users to sign up" **ON** (the admin panel needs it; strangers who sign up stay inactive and see nothing)
   → *Save*.
5. **Create your own admin login.** Authentication → **Users** → *Add user* → *Create new user*:
   - Email: `998XXXXXXXXX@phone.motiveacademy.uz` (your phone number with 998, no spaces or +)
   - Password: your choice · tick **Auto confirm user** → *Create*.
   Then in **SQL Editor** run (put your own number and name):
   ```sql
   update profiles set role = 'admin', active = true, full_name = 'Abdulaziz Mardonov'
   where phone = '998XXXXXXXXX';
   ```
6. **Connect the app.** Project Settings → **API** (or the green *Connect* button). Copy:
   - *Project URL* → paste into `SUPABASE_URL` in `js/config.js`
   - the *anon public* key (newer projects call it the *Publishable* key, starting `sb_publishable_`) → paste into `SUPABASE_ANON_KEY`
   (This key is meant to be public. Never put the *service_role* / *Secret* key in the app.)

---

## 3. Put it online (GitHub Pages, free)

1. On GitHub open your organization **motiveacademy-uz** → *New repository* → name **app** → Public → *Create*.
2. *Add file → Upload files* → drag **everything inside this folder** (index.html, css, js, assets, supabase, …) → *Commit changes*.
3. Repository **Settings → Pages** → Source: *Deploy from a branch* → Branch **main**, folder **/ (root)** → *Save*.
4. After 1–2 minutes the app is live at **https://motiveacademy-uz.github.io/app/**
5. Add a button to your website that links there.

To update the app later, upload the changed files again (same names) — phones get the new version on the next open.

---

## 4. First steps as admin

1. Log in with your phone number and password → you land on the **Dashboard**.
2. **People → Teachers → Add**: create each teacher (name, phone, password).
3. Dashboard → **Groups → New group**: name, course, teacher, room, monthly fee and timetable.
4. **People → Students → Add**: create each student and choose their group. Write down / send them their phone + password.
5. **People → Parents → Add**: choose their child (more children: the link button on the parent's row).
6. **Payments → "Create this month's bills"** at the start of each month, then **Mark paid** when someone pays.
7. **Posts → New post** for news and events. For events, tick who attended (people icon) — they get the points.
8. **Shop → Items**: change names, prices and stock; **Orders**: press *Handed* when a student collects a prize.

### Points, coins and prizes (automatic)
Run `supabase/02_rewards.sql` once (SQL Editor → paste → Run). After that, points are added by themselves:

| What happens | Points | How it is checked |
|---|---|---|
| Lesson attended on time | +20 | teacher marks **P** (late **L** = 0, absent **A** = 0) |
| Active participation | +5 | teacher taps ★ next to the student |
| Homework done fully | +15 | teacher taps **Check → Fully** (the student can press "I've done it" first) |
| Perfect week (no absences) | +50 | automatic, every night, for the week that ended |
| Perfect month (all lessons + all homework fully) | +150 | automatic, at the start of the next month |
| Monthly test 70%+ | +70 | teacher adds the result and ticks **Monthly test** |
| Best monthly test score in the group (70%+) | +100 | automatic (instead of +70) |
| Paid between the 1st and 5th | +50 | automatic when the payment is marked paid |
| Friend joined and paid the first month | +200 | admin sets "Who brought them?" on the new student |
| Birthday | +100 | automatic on the day (admin enters the birthday) |
| Level passed | +250 | teacher: **Results → Level passed** |

**100 points = 1 coin** (automatic). Points decide the rankings and never go down; coins are spent in the shop.
Points and coins students already had (for example from the old CRM) stay exactly as they were.

Shop guard rails: 1 discount per student per month · "Skip one homework" once a month · items marked
*needs approval* wait in **Shop → Orders** until you press **Approve** (or ✕ to reject: coins go back) ·
a 4 000 000 so'm monthly prize budget (Dashboard shows how much is used).
Change any number in Supabase → **Table Editor → points_rules** (points) or **app_settings** (100 points per coin, budget).

---

## 5. Install on a phone
- **Android (Chrome):** open the link → menu ⋮ → *Add to Home screen* / *Install app*.
- **iPhone (Safari):** open the link → Share → *Add to Home Screen*.

---

## 6. Update 3 — learning tools, full rankings, progress pages, photos
**a) Database (2 minutes).** Supabase → SQL Editor → New query → paste all of `supabase/03_learning.sql` → **Run**.
The last table shows `exams 5 · word_sets 4 · library_items 4` and your number of active students. Running it twice is safe.

**b) AI tutor (optional, 5 minutes).** Mock exams, the word builder, the library and the translator work without this step
(the translator then uses a free online translator). The AI tutor, essay checking and "write questions with AI" need it.
1. Get a key: **Google AI Studio** (aistudio.google.com → *Get API key*, has a free tier) — or a Claude key from console.anthropic.com (paid).
2. Supabase → **Edge Functions** → *Deploy a new function* → **Via Editor** → name it exactly `ai` → delete the sample code →
   paste all of `supabase/functions/ai/index.ts` → **Deploy**.
3. Supabase → **Edge Functions → Secrets** → *Add new secret*: name `GEMINI_API_KEY` (or `ANTHROPIC_API_KEY`), value = your key → Save.
The key stays on Supabase's server; it is never in the app. Each student can send 40 AI messages a day, staff 200
(change `ai_daily_limit` / `ai_staff_limit` in the `app_settings` table).

**What's new**
- **Ranking:** every student is listed (not only the top 20), with search, a "My place" button and a new **Center** tab.
  Imported CRM points count only in *All time*, so *Week* and *Month* are fair. Teachers and admins have a Ranking page too, with a group picker.
- **Progress page:** tap any student (ranking, groups, People) → photo, groups, place in the center, points by month, badges and latest achievements.
  Attendance, homework, test scores and coins are shown only to the student, their parents, teachers and admins.
- **Profile photos:** *My profile → Profile photo* (students and teachers). Admins can change a student's photo from the progress page.
- **Mock exams:** 5 starter tests (English A1–A2, B1–B2, IELTS Reading, Russian A1, Maths 5–6). Timer, auto-send when time is up,
  graded on the server (students never see the answers before finishing), results saved to *Results*. Teachers create tests by typing or
  pasting them (format help is in the editor) or with *Write questions with AI*, and see everyone's scores.
- **Word builder:** 4 starter sets (120 words with Uzbek and Russian), flashcards, quiz and spelling with spaced repetition,
  plus each student's own *My words*. Teachers make sets for their groups (or with AI).
- **Translator:** English · Русский · O'zbekcha, listen, copy, save to *My words*.
- **Library:** teachers upload PDFs, audio, video (up to 50 MB each) or add links; students open them in the app.
- **AI tutor:** chat in the student's language, speaking practice, and IELTS Writing checks with estimated bands.
- **+5 points** once a day for finishing a word session or a mock exam (rule `daily_practice`; set its points to 0 to switch it off).


## 7. Update 6 — new look, maths in the AI tutor, shop pictures
- **New look:** rounded friendly font (Nunito), soft pastel background, colourful tiles and a colourful bottom menu (each tab has its own colour).
- **AI tutor on the home screen:** a big "Motive AI tutor" card under *My courses* — type a question or tap a suggestion.
- **Maths:** formulas in AI answers are shown properly (fractions, powers, roots) using KaTeX, which is included in `vendor/katex` (MIT licence).
  The chat no longer zooms in or scrolls sideways on iPhone (text boxes use 16px text).
- **Shop pictures:** merch pictures with the Motive Academy logo (T-shirt, hoodie, cap, mug, bottle, notebook, pen, lanyard, tote bag, stickers) and
  picture cards for discounts and experiences are in `assets/shop`. Snacks, books and gadgets show real photos from Wikimedia Commons,
  Open Food Facts and Open Library (free licences). The list is in `js/shop-images.js`. A picture an admin sets for an item always wins.
  T-shirt, hoodie and cap photos are from the open-source mockuptooly project (GPL-3.0); the other merch pictures were rendered for Motive Academy.

## Files
| File | What it is |
|---|---|
| `js/config.js` | **The only file you edit**: Supabase keys, Telegram link |
| `supabase/schema.sql` | The database: tables, security rules, points, shop, rankings |
| `supabase/02_rewards.sql` | The reward system from the guide (run after schema.sql) |
| `supabase/03_learning.sql` | Learning tools, full rankings, progress pages, photos (run after 02) |
| `supabase/functions/ai/index.ts` | The AI tutor (Supabase Edge Function `ai`) |
| `js/screens-learn.js` | Mock exams, word builder, translator, library, AI tutor, progress pages, ranking |
| `js/learn-seed.js` | The starter tests, word sets and library links |
| `js/shop-images.js` | Which picture each shop item shows |
| `assets/shop/` | Merch and reward pictures |
| `vendor/katex/` | Maths formulas in AI answers |
| `js/i18n.js` | All texts in English, Russian and Uzbek |
| `js/screens-student.js` | Student and parent screens |
| `js/screens-staff.js` | Teacher and admin screens |
| `js/api-supabase.js` / `js/api-demo.js` | Live data / demo data |
| `css/app.css` | Colours and layout |
| `assets/` | Logo and app icons |

## Coming next
Online payment (Click / Payme) and push notifications need contracts/keys from those services first.
A Google Play version can be made from this same app once it is in use.

## 8. Update 7 — new coin shop
- Shop looks like a real store: logo banner with your coins, category chips, 3 product cards per row, gold coin prices and an "Earn more coins" card.
- Tap any item to open its window: big picture, short line, description, notes and the Buy button.
- All 51 items have new pictures on a transparent background (`assets/shop/*.webp`). Merch pictures are real black blanks (hoodie, T-shirt, cap, backpack, bottle, notebook, pen, lanyard, tote) and a white mug, with the Motive Academy logo printed on them.
- Names, short lines and descriptions are in `js/shop-images.js` (English, Russian, Uzbek). To use your own photo for an item, set its picture link in the admin Shop screen — it wins over the built-in one.
- The old `assets/shop/*.jpg` files are no longer used and can be deleted from GitHub.

## 9. Update 8 — word library, swipe cards, skills progress
- **Word builder** now has a built-in library:
  - **English · Oxford 3000** (levels A1, A2, B1, B2 — all 3,679 words) — every word with Uzbek and Russian meaning, IPA, part of speech, an example sentence from the Oxford dictionary and a photo.
  - **Русский** — the same core words for students who learn Russian (meanings in Uzbek / English).
  - **Phrases** — 194 everyday phrases in 14 sections (greetings, classroom, shopping, café, travel, phone, health…), in English and Russian.
  - Words are grouped by topic (Food, Family, Travel…). Photos come from Bing image search: every word and phrase has its own hand-written picture description (for example "girl helping old woman cross street" for *kind*), checked by eye for every word and phrase; numbers show a big numeral instead of a photo. If Bing has no picture, the word is tried on its own, then a coloured word card is shown.
- **Swipe cards**: right = "I know", left = "learn later". Words you swipe left come back first next time ("Learn later" button). Also Quiz, Spelling and **Say it** (pronunciation check with the microphone). Right answers play a sound (can be turned off in the session).
- **Progress tab** (in the bottom menu for students and parents): 7 skills — listening, reading, writing, speaking, vocabulary, grammar, pronunciation — with a chart, levels and trends, plus all exam results and mock exams. Teachers add skill scores from a student's Progress page.
- **Run `supabase/06_skills.sql` once** (SQL Editor → paste → Run). Until then the app still works: skill scores from practice stay on the phone, and teachers can't save skill scores yet.
- Word lists live in `data/*.json` (built from the Oxford 5000 list on GitHub, translations written for Motive Academy).
