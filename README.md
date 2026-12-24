# Vitality Purified Mineral Water: website + dashboard

The website, staff dashboard and order system for Vitality Purified Mineral Water, Techiman.

- **Next.js 16** (App Router, TypeScript), hosted on **Vercel**
- **Supabase**: Postgres database, staff logins (Auth) and image storage
- One repo, one deploy. The backend is the Next.js API routes in `app/api`, which run as Vercel server functions.

| Website | Address |
| --- | --- |
| Home, About, Products, Blog, Contact, Order | `/`, `/about`, `/products`, `/blog`, `/contact`, `/order` |
| Staff dashboard | `/admin` |

---

## Deploy: step by step (about 20 minutes)

### 1. Create the Supabase project
1. Go to [supabase.com](https://supabase.com) and create a new project.
   For Ghana, a **Europe (London/Frankfurt)** region is the closest.
2. Open **SQL Editor → New query**, paste everything in
   `supabase/migrations/20261126000000_init.sql` and click **Run**.
3. Open a new query, paste `supabase/seed.sql` and click **Run**. This loads the website text and products.
4. Go to **Authentication → Sign In / Providers** and switch **off "Allow new users to sign up"**.
   Only you should create staff logins (from the dashboard's Team page).
5. Go to **Authentication → Users → Add user → Create new user**, enter *your* email and a strong password,
   and tick **Auto Confirm User**.
   **The first user becomes the admin.** Do this right after step 4.

### 2. Put the code on GitHub
```bash
git remote add origin https://github.com/<your-account>/vitality-website.git
git push -u origin main
```

### 3. Deploy on Vercel
1. On [vercel.com](https://vercel.com), choose **Add New → Project**, import the GitHub repo, and keep the defaults (framework: Next.js).
2. Before clicking Deploy, open **Environment Variables** and add these three. They're in Supabase under **Project Settings → API Keys**:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL (`https://xxxx.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the **anon** / **publishable** key |
| `SUPABASE_SERVICE_ROLE_KEY` | the **service_role** / **secret** key (keep it secret) |

3. Click **Deploy**. When it finishes, open `https://<your-site>.vercel.app/admin` and sign in.
4. Optional: in **Vercel → Settings → Functions**, set the region to match Supabase (e.g. London `lhr1`) so pages load faster.
5. Optional: add your own domain in **Vercel → Settings → Domains**.

> If you add or change environment variables after deploying, click **Redeploy** so they take effect.
> You can also connect Supabase from the Vercel Marketplace (Integrations). It fills in the same three variables for you.

---

## Run it on your computer
```bash
npm install
cp .env.example .env.local     # fill in the three Supabase values
npm run dev                    # http://localhost:3000
```

## Edit and preview online with StackBlitz
This project is set up to run in StackBlitz (and other in-browser editors):
- `npm run dev:web` uses the webpack bundler, which works in the browser. On a normal computer use `npm run dev` (Turbopack, faster).
- `.stackblitzrc` installs packages and starts the site automatically.

1. Sign in to **stackblitz.com** with GitHub and open `stackblitz.com/github/<your-account>/vitality-website`.
2. Create **`.env.local`** with your three Supabase values. Never commit it.
3. If the site doesn't start by itself, run `npm install` then `npm run dev:web` in the terminal.
   Note: Supabase blocks secret keys inside the browser, so pages that read data can't fully preview in StackBlitz. Preview on Vercel or VS Code instead.
4. Save changes back with the **Commit** button (top right).

Vercel is unaffected: it always uses `npm run build`.

## Updates

### 24 Dec 2026: order checks, team invites, alerts, phone layouts
**Before pushing this version, run `supabase/migrations/20261224000000_order_checks_invites.sql`
in Supabase → SQL Editor.** It only adds things (safe for live data, safe to run twice).

- **Orders:** Ghana phone check (+ type it twice), real name and full address required, blocked numbers,
  “Confirm on WhatsApp” step for customers. In the dashboard: Pending → Confirmed / Unreachable → Delivered.
  Only confirmed orders can be delivered; unreachable orders close after 48 hours.
- **Team:** invite by email (name, email, role). The person sets their own password at `/admin/set-password`.
  “Forgot password?” on the sign-in page uses the same page.
- **Alerts (optional):** email and/or WhatsApp message for every new order and contact message.
- **Website:** two contact emails, order help line uses `{phone}`, footer year updates itself (`{year}`), cleaner banners and layouts on phones.

#### One-time settings in Supabase (for invites and password reset)
1. **Authentication → URL Configuration**
   - **Site URL:** your live address, e.g. `https://vitalitywatergh.com` (or the Railway address).
   - **Redirect URLs → Add URL:** `https://vitalitywatergh.com/admin/set-password`
     (add the Railway address too, e.g. `https://xxxx.up.railway.app/admin/set-password`).
2. **Authentication → Emails → SMTP Settings** (recommended: Supabase's built-in sender only sends a few emails an hour):
   turn on **Custom SMTP** with Gmail:
   host `smtp.gmail.com`, port `465`, username `vitalitypurifiedmineralwater@gmail.com`,
   password = a Gmail **app password**, sender name `Vitality`.
3. Optional: **Authentication → Emails → Templates → Invite user / Reset password**: change the wording, e.g.
   “You've been invited to the Vitality dashboard. Click below to set your password.”
4. Keep **Allow new users to sign up** OFF. Invites still work.

#### Gmail app password (for invite emails and order alerts)
Google Account of vitalitypurifiedmineralwater@gmail.com → **Security** → turn on **2-Step Verification** →
search **App passwords** → create one named “Vitality website” → copy the 16 letters.

#### Alert settings (Railway → your service → Variables)
| Name | Example | What |
| --- | --- | --- |
| `SITE_URL` | `https://vitalitywatergh.com` | Link in alerts and invite emails |
| `SMTP_USER` | `vitalitypurifiedmineralwater@gmail.com` | Gmail that sends the alerts |
| `SMTP_PASS` | the 16-letter app password | Never the normal Gmail password |
| `ALERT_EMAILS` | `info@vitalitywatergh.com,vitalitypurifiedmineralwater@gmail.com` | Who receives alerts |
| `CALLMEBOT_PHONE` | `+233537930323` | WhatsApp number that receives alerts |
| `CALLMEBOT_APIKEY` | from the CallMeBot reply | See below |

Leave any of them out and that alert is simply off. **WhatsApp (CallMeBot, free, personal use):** on the phone
that should receive alerts, save **+34 684 78 37 08** as a contact, send it the WhatsApp message
`I allow callmebot to send me messages`, and copy the API key it replies with
(check the current number on callmebot.com if it doesn't reply).

## Staff roles
| Role | Can |
| --- | --- |
| **Admin** | Everything, including the Team page (invite staff, change roles, reset passwords, deactivate) |
| **Editor** | Website content, products & prices, blog, newsletter list |
| **Sales** | Orders and messages |

Roles are defined in `lib/auth.ts` (`PERMISSIONS`). To add a new permission later (for example `manageStock`), add it there and check it in the API route with `requireStaff("manageStock")`.

---

## How the data is stored

| Table | Purpose |
| --- | --- |
| `site_content` | All website texts, banners, blog posts and contact info (one JSON document) |
| `content_history` | A copy of the content each time someone saves, so mistakes can be undone |
| `products` | Products, status and prices (a real table, ready to link to stock and production) |
| `customers` | One per phone number, filled automatically from orders |
| `orders`, `order_items` | Orders from the website, with each product line |
| `messages` | Contact form messages |
| `subscribers` | Newsletter emails |
| `profiles` | Staff: name, email, role, active |
| `blocked_phones` | Numbers that can't order on the website (repeat fake orders) |

Images uploaded in the dashboard go into the public Supabase Storage bucket `media`. The browser uploads them directly using a one-time link from the server, which avoids Vercel's 4.5 MB request limit. Brand images live in `public/images` and deploy with the site.

**Security:** row-level security (RLS) is on for every table and there are no public policies. Only the server, holding the secret key, reads or writes data. Visitors' browsers never talk to the database.

To undo a content change, in Supabase **SQL Editor**:
```sql
-- see recent saves
select id, saved_at from content_history order by saved_at desc limit 10;
-- restore one (replace 123 with the id)
update site_content set data = (select data from content_history where id = 123) where id = 'main';
```

---

## Project layout
```
app/(site)/          website pages
app/admin/           dashboard + login
app/api/             backend routes (orders, messages, newsletter, content, upload, team, me, auth/forgot)
components/          header, footer, sections, forms, dashboard
lib/services/        business logic: content, products, orders, inbox, media, team, notify (alerts)
lib/validate.ts      phone / name / address checks (used by the forms and the server)
lib/supabase/        Supabase clients (server-only admin client, login client, browser client)
lib/auth.ts          staff session + role permissions
proxy.ts             keeps staff logins fresh; protects /admin
supabase/            database migration + starting content
public/images/       brand images
app/globals.css      design tokens and website styles
```

## Adding a management system later
The structure is ready for it:
1. Add tables in a new file, e.g. `supabase/migrations/2027..._stock.sql` (stock movements, production batches, deliveries, expenses), referencing `products`, `orders` and `customers`.
2. Put the logic in `lib/services/` (e.g. `stock.ts`), add API routes under `app/api/`, and add permissions in `lib/auth.ts`.
3. Add pages under `app/admin/` (or a separate `app/manage/` area).

If a mobile app or a separate backend is needed later, `lib/services/` can move into it as it is, against the same database.
