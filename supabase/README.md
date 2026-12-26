# Server

Supabase: accounts and the database. There are two projects, `parborne` and `parborne-dev`.

The app reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, both public. For the dev
server they are in `.env.local`. Without them the app has no **Account** menu item.

Set up each project by hand in its dashboard. Secrets are typed there, and nowhere else.

1. **SQL Editor:** run the files of `migrations/`, oldest first.
2. **Authentication → Emails → SMTP settings:** connect Scaleway Transactional Email.
3. **Authentication → Emails → Templates:** in both "Confirm sign up" and "Magic link or OTP", set
   the subject from `config.toml` and the body from `templates/code.html`. This needs step 2.
4. **Authentication → Sign In / Providers → Email:** expiry 600 seconds. Code length 6 in
   `parborne`, and 8 in `parborne-dev`, so that a code shows which project sent it.
5. **Authentication → Passkeys:** enable it, with these values. A changed Relying Party ID makes
   every passkey unusable.

| Field                      | `parborne`                 | `parborne-dev`          |
| -------------------------- | -------------------------- | ----------------------- |
| Relying Party Display Name | Parborne                   | Parborne dev            |
| Relying Party ID           | `parborne.com`             | `localhost`             |
| Relying Party Origins      | `https://app.parborne.com` | `http://localhost:5173` |
