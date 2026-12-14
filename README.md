# A2Z DSA Course Roadmap — offline clone

A local clone of the A2Z sheet, updated with the current content from
<https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet> (495 topics across
20 steps and 84 sub-steps). Every question has a **Solution** button that opens a
dialog where you can save your solution/notes and remarks.

Progress and notes work instantly in the browser. Creating an account syncs them
to Supabase and puts you on separate members-only DSA and CP leaderboards. Every
signed-in member can also open another member's profile to see their topic-wise
progress and shared solutions. You can keep using the app as a guest; guest data
stays in your browser's `localStorage`.

## Run it

You can simply open `index.html` in a browser. The page tries to fetch `a2z.json`
and automatically falls back to the bundled `a2z-data.js`, so it also works from
`file://`.

For the most consistent storage origin (and for Supabase auth), serve the folder
instead:

```bash
cd a2z_old_sheet
python3 -m http.server 8000
# then open http://localhost:8000/
```

## Supabase setup (accounts + leaderboard)

The Supabase project is already configured in `supabase-config.js` with its URL
and **publishable** key. One one-time database step is still required:

1. Open the Supabase dashboard for the project.
2. Go to **SQL Editor → New query**.
3. Paste the contents of [`supabase/schema.sql`](supabase/schema.sql) and run it.

That creates the `profiles`, `user_progress`, and `user_solutions` tables, the
members-only `leaderboard` view, RLS policies, and a trigger that creates a
profile on sign-up. The script is safe to run again, and re-running it also
updates the leaderboard grants and shared-profile policies if you applied an
earlier version.

If the SQL editor reports `syntax error at end of input ... LINE 0`, it has
executed an empty or comment-only statement. Select all of the file
(`Ctrl/Cmd + A`) and run it again; the script is safe to re-run.

Email/password sign-up is enabled. New accounts are confirmed immediately when
the project's **Confirm email** setting is off (the current setting). If email
confirmation is turned on, users must confirm their address before signing in.

> **Never put the Supabase secret / `service_role` key in this repository.**
> `supabase-config.js` is shipped to the browser, so it contains only the
> publishable key. All access is enforced by Row Level Security. The secret key
> is not needed by this app.

## Features

- Official roadmap content from takeUforward: 20 steps, 84 sub-steps, 495 topics.
- Progress checkboxes, collapsible steps, links, and progress bars.
- **Solution** column on every question row.
- Solution dialog with:
  - a large code/notes textarea,
  - a remarks textarea,
  - quick remark options (`Understood`, `Needs revision`, `Doubt`, `Important`, `Revise again`),
  - Save, Delete, and Close actions,
  - `Ctrl/Cmd + Enter` (or `Ctrl/Cmd + S`) to save and `Esc` to close,
  - a green dot on the row button when a solution/remark exists.
- **Email/password accounts** with sign-up and sign-in.
- **Cloud sync**: progress and notes are saved to Supabase when signed in.
- **DSA / CP sheet switcher** in the top bar.
- **Separate members-only leaderboards** for the A2Z DSA sheet and the Codeforces CP roadmap.
- **Members directory and profile viewer**: click any member (or the **Members** tab) to see their
  topic-wise DSA/CP progress and the solutions they have shared.
- Existing guest progress is imported into a new account on first sign-in.
- Existing progress and solutions are restored automatically on reload.

## Where data is stored

Guest data stays in the browser. Signed-in data is written to Supabase and
mirrored to `localStorage` as an offline cache.

| Key | Contents |
| --- | --- |
| `dsaRoadmapProgress` | Completed checkbox state. |
| `dsaRoadmapSolutions` | Solutions and remarks, keyed by question id. |
| `dsaRoadmapCloudUser` | Internal: account that owns the cached data. |

Supabase tables:

| Table | Contents |
| --- | --- |
| `profiles` | One display name per account. |
| `user_progress` | One row per completed topic; row present = done. |
| `user_solutions` | Solutions and remarks per topic. |
| `leaderboard` | Read-only view for signed-in users: display name plus A2Z/Codeforces/total counts. |

The leaderboards are visible only to signed-in users. The SQL view is granted to
the `authenticated` role only, so anonymous API requests are denied even if they
bypass the UI. The view exposes display names and completion counts. The app uses
it to rank DSA and CP separately and to build the **Members** directory.

Signed-in members can read each other's `profiles`, `user_progress`, and
`user_solutions` rows so the profile viewer works. That means **solutions and
remarks are shared with everyone who has an account**. Writes stay owner-only:
RLS blocks a member from changing another member's rows, and the anonymous role
is denied entirely. No email addresses are exposed.

To clear guest data, open DevTools → Application → Local Storage and delete
`dsaRoadmapSolutions` and `dsaRoadmapProgress`. Signing out clears the local
cache; data already saved to your account remains in Supabase.

## Updating the content

The sheet can be refreshed from takeuforward with:

```bash
python3 scripts/update_content.py
```

The script downloads the official page, extracts the embedded syllabus, keeps
existing question ids where the old and new sheet refer to the same problem, and
regenerates both `a2z.json` and `a2z-data.js`.

## Files

- `index.html` — page, styles, and app logic (roadmaps, auth, storage, leaderboard, profiles).
- `supabase-config.js` — public Supabase URL and publishable key.
- `supabase/schema.sql` — one-time database schema, RLS, trigger, and leaderboard view.
- `vendor/supabase-js.js` — vendored Supabase client so the app still works offline.
- `a2z.json` — current roadmap data.
- `a2z-data.js` — bundled copy of the data used as an offline fallback.
- `codeforces-data.js` — data for the Codeforces CP roadmap.
- `mohit/index.html` — redirect helper so `/mohit` works on static servers.
- `scripts/update_content.py` — regenerates the data from takeuforward.
- `assets/logo/` — platform icons from the original site.

## Codeforces CP roadmap

Use the **DSA / CP** switcher in the top bar, or open `/mohit` (or
`index.html#/mohit` when opening the file directly), to see a 550-problem
Codeforces roadmap grouped into 16 topics. It has the same checkboxes, progress
bars, saved-solution dialog, cloud sync, and members-only leaderboard as the A2Z
sheet. The leaderboard modal has separate **DSA**, **CP**, and **Members** tabs,
and opens on the board that matches the sheet you are viewing. Select any member
to open their profile.
