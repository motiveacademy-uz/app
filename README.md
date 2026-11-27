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

### Points & coins (automatic)
| Action | Points | Coins |
|---|---|---|
| Attend a lesson on time | +10 | +5 |
| Attend a lesson (late) | +5 | +2 |
| Homework before the deadline | +15 | +10 |
| Homework after the deadline | +5 | 0 |
| Take part in an event | event's points | +15 |

Points decide the rankings and never go down. Coins are spent in the shop.
Change the numbers in Supabase → **Table Editor → points_rules**.

---

## 5. Install on a phone
- **Android (Chrome):** open the link → menu ⋮ → *Add to Home screen* / *Install app*.
- **iPhone (Safari):** open the link → Share → *Add to Home Screen*.

---

## Files
| File | What it is |
|---|---|
| `js/config.js` | **The only file you edit**: Supabase keys, Telegram link |
| `supabase/schema.sql` | The database: tables, security rules, points, shop, rankings |
| `js/i18n.js` | All texts in English, Russian and Uzbek |
| `js/screens-student.js` | Student and parent screens |
| `js/screens-staff.js` | Teacher and admin screens |
| `js/api-supabase.js` / `js/api-demo.js` | Live data / demo data |
| `css/app.css` | Colours and layout |
| `assets/` | Logo and app icons |

## Coming next
Mock exams, word builder, translator, library and the AI tutor are shown as "Soon" on the home screen.
Online payment (Click / Payme) and push notifications need contracts/keys from those services first.
A Google Play version can be made from this same app once it is in use.
