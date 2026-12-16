# A2Z DSA Course Roadmap — React + Vite + TypeScript

A local React clone of the A2Z sheet, updated with the current content from
<https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet> (495 topics across
20 steps and 84 sub-steps). Every question has a **Solution** button that opens a
dialog where you can save your solution/notes and remarks.

Progress and notes work instantly in the browser. Creating an account syncs them
to Supabase and puts you on separate members-only DSA and CP leaderboards. Every
signed-in member can also open another member's profile to see their topic-wise
progress and shared solutions. You can keep using the app as a guest; guest data
stays in your browser's `localStorage`.

The UI is built with React 19, Vite, and TypeScript, with Lenis smooth scrolling,
GSAP entrance animations, and a monochrome pitch-black theme.

## Run it

Install dependencies and start the Vite dev server:

```bash
cd a2z_old_sheet
npm install
npm run dev
# open the printed localhost URL, usually http://localhost:5173/
```

Build and preview the production bundle:

```bash
npm run build
npm run preview
```

Other useful scripts:

```bash
npm run typecheck
```

The build outputs static files to `dist/` and uses relative asset paths, so it
can be served from any subpath. The page fetches `public/a2z.json` at runtime
and falls back to the bundled copy in `src/data/a2z.json`, so it still works
offline or if that fetch fails.

## Supabase setup (accounts + leaderboard)

The Supabase project is already configured in `src/lib/supabase.ts` with its URL
and **publishable** key. You can override either value at build time with the
`VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` environment variables (for example in
`.env.local`). One one-time database step is still required:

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
> The config in `src/lib/supabase.ts` is shipped to the browser, so it contains
> only the publishable key. All access is enforced by Row Level Security. The
> secret key is not needed by this app.

## Features

- Official roadmap content from takeuforward: 20 steps, 84 sub-steps, 495 topics.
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
- **DSA / CP sheet switcher** in the top bar with a rubber-band segmented control.
- **Separate members-only leaderboards** for the A2Z DSA sheet and the Codeforces CP roadmap.
- **Members directory and profile viewer**: click any member (or the **Members** tab) to see their
  topic-wise DSA/CP progress and the solutions they have shared.
- Skeleton loading states, scroll-triggered accordion animations, and smooth scrolling.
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
regenerates both `public/a2z.json` (runtime fetch) and `src/data/a2z.json`
(bundled offline fallback). Codeforces roadmap data lives in
`src/data/codeforces.json`.

## Files

- `index.html` — Vite HTML entry.
- `vite.config.ts` — Vite config with React plugin, relative base, and the `mohit` redirect page input.
- `src/main.tsx` — React entry point and CSS imports.
- `src/App.tsx` — top-level state, session bootstrap, cloud sync, routing, and dialogs.
- `src/components/` — roadmap lists, solution/auth/leaderboard/profile modals, switcher, skeleton, cells, and the React Bits `Particles` WebGL background.
- `src/hooks/` — AnimatedList viewport observer, Lenis smooth scroll, and GSAP entrance animation.
- `src/lib/` — Supabase client/config, cloud sync, storage, roadmap helpers, and RubberSegment physics.
- `src/styles/` — app theme, animated list, and rubber segment styles.
- `src/types.ts` — shared TypeScript types for the roadmap, auth, and profile data.
- `src/data/a2z.json` — bundled A2Z roadmap data used as an offline fallback.
- `src/data/codeforces.json` — Codeforces CP roadmap data.
- `public/a2z.json` — runtime-fetched A2Z roadmap data.
- `public/assets/logo/` — platform icons from the original site.
- `supabase/schema.sql` — one-time database schema, RLS, trigger, and leaderboard view.
- `mohit/index.html` — redirect helper so `/mohit` works on static servers.
- `scripts/update_content.py` — regenerates the A2Z data from takeuforward.

## Codeforces CP roadmap

Use the **DSA / CP** switcher in the top bar, or open `#/mohit`, `/mohit`
(with a static rewrite server or the `mohit/index.html` redirect), or
`?route=mohit`, to see a 550-problem Codeforces roadmap grouped into 16 topics.
It has the same checkboxes, progress bars, saved-solution dialog, cloud sync,
and members-only leaderboard as the A2Z sheet. The leaderboard modal has
separate **DSA**, **CP**, and **Members** tabs, and opens on the board that
matches the sheet you are viewing. Select any member to open their profile.
