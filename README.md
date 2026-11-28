# Grit to Growler 🍺

**Sweat first. Sip later.** A phone-friendly web app that turns your workouts into drinks you've earned and keeps a weekly balance.

## How it works

1. **Sign-up questions:** why you're here, your go-to drink, how active you are, how you work out, a bit about you, and your plan (cutting back, keeping it steady, or just tracking).
2. **Burn level:** the app recommends a calorie-to-burn ratio (for example **3x** means burn 3 calories for every calorie you drink). Active + cutting back = 3x. Change it any time in Settings.
3. **Last week:** enter last week's workouts (calories from a watch, or just minutes and the app estimates), see how many drinks you earned, and how many you enjoyed.
4. **Your tab:** earned minus enjoyed, every week (Monday to Sunday).
5. **Week streak:** earn at least as much as you enjoy each week to keep it alive.
6. **Home:** this week's tab, a glass that fills toward your next drink, one-tap "Log a workout" and "I enjoyed one", a list of this week's entries, and past weeks.

## Teams, leaderboards and admin (same setup as the advent calendar)

- People **sign in with Bluesky** (with a handle look-up as you type). No email list, no database, no server.
- **Teams:** anyone can start a team (name + emoji) and share an invite link. People can be on several teams, leave anytime, and hide themselves from leaderboards.
- **Leaderboard:** each team is ranked by **calories burned**, this week or all time, with drinks earned and each person's week streak 🔥. People show as first name + last initial ("Andres C.") unless they set a nickname in Settings. Bluesky handles aren't shown on leaderboards, only in Admin.
- **Admin** (`ADMIN_HANDLES` in `src/config.ts`, set to @acastanedalife.bsky.social): totals, every participant and their teams, a search box, a CSV download, **look up any Bluesky account** and add them to a team, and edit anyone's teams. Changes are kept in a roster record in the organizer's account and applied by the app everywhere. Records are public on the AT Protocol network, so this is a convenience view, not a lock.

## Privacy: what's shared and what isn't

| Shared with teammates (public records in your own Bluesky account) | Stays only on your phone |
|---|---|
| Leaderboard name (first name + last initial, or a nickname), teams | **Drinks had** (never shared, never ranked) |
| Weekly calories burned, workouts, minutes, drinks earned | Burn level and chosen drink |
| Week streak | Sign-up answers (sex, age, drinking habits, goals) |

Settings has *Download my data* and *Delete all my data* (removes local data and the shared records).

## Things to know

- **Apple Health / HealthKit:** a website can't read Apple Health. That only works in a native iPhone app. For now people type in calories from their watch or app, or minutes for an estimate.
- Calorie numbers (drinks and workouts) are typical estimates. Edit them in `src/data.ts` (`DRINKS`, `ACTIVITIES`).
- The burn-level formula is `recommendRatio()` in `src/data.ts`.
- For adults of legal drinking age. Not medical advice.

## Going live (one-time setup)

1. In GitHub: **Settings → Pages → Source → GitHub Actions**.
2. Push to `main`. The *Deploy to GitHub Pages* action publishes the site in about a minute at `https://<your-username>.github.io/<repo-name>/`.
3. On a phone, open it and use **Share → Add to Home Screen** so it opens like an app.

## Running it locally

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5174/ (use `127.0.0.1`, not `localhost`, because Bluesky's local sign-in requires it).

**Demo mode (no sign-in):** add `?demo` to the address for a fake account with sample teammates. Add `&admin` to see the Admin view.
