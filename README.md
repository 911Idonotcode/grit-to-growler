# Grit to Growler 🍺

**Sweat first. Sip later.** A phone-friendly web app that turns your workouts into drinks you've earned and keeps a weekly balance.

## How it works

1. **Sign-up questions:** why you're here, your go-to drink, how active you are, how you work out, a bit about you, and your plan (cutting back, keeping it steady, or just tracking).
2. **Burn level:** the app recommends a calorie-to-burn ratio (for example **3x** means burn 3 calories for every calorie you drink). Active + cutting back = 3x. Change it any time in Settings.
3. **Last week:** enter last week's workouts (calories from a watch, or just minutes and the app estimates), see how many drinks you earned, and how many you enjoyed.
4. **Your tab:** earned minus enjoyed, every week (Monday to Sunday).
5. **Week streak:** earn at least as much as you enjoy each week to keep it alive.
6. **Home:** this week's tab, a glass that fills toward your next drink, one-tap "Log a workout" and "I enjoyed one", a list of this week's entries, and past weeks.

## Privacy

There are no accounts and no server. Everything is saved **only in the browser on your phone** (localStorage). Settings has *Download my data* and *Delete all my data*.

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

Open http://127.0.0.1:5174/
