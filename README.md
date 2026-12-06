# day2

A **black & white** day-to-day list Progressive Web App (PWA) with **automatic Supabase email cloud sync**, persistent score tracking, daily repeating tasks, and Android (Vivo) install support.

## Enable Automatic Email Cloud Sync (Supabase — Free)

1. Create a free project at https://supabase.com.
2. Open **SQL Editor** in your Supabase dashboard and run [`supabase-schema.sql`](./supabase-schema.sql).
3. In **Authentication → Providers → Email**, make sure **Email** is enabled (disable **Confirm email** if you want instant sign-up without clicking a verification link).
4. Copy your **Project URL** and **Publishable (anon) key** from **Project Settings → API**, then either:
   - Paste them into [`supabase-config.js`](./supabase-config.js) and push to GitHub so every device is pre-configured, **or**
   - Enter them inside **Settings → Auto Cloud Sync (Supabase)** in the app.

## Install on Android (Vivo)

Open https://1himanshu-jangid.github.io/day2/ in **Chrome** → **⋮** → **Add to Home screen / Install app**.
