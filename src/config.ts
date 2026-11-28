// ─────────────────────────────────────────────────────────────
// Settings you might want to change.
// ─────────────────────────────────────────────────────────────

export const APP_NAME = 'Grit to Growler'

/** Your Bluesky handle, shown as a small "made by" credit. */
export const HOST_HANDLE = 'acastanedalife.bsky.social'

/**
 * Bluesky handles that see the Admin overview (everyone, totals, teams) and can
 * add or remove people from teams. The first one is the organizer whose roster
 * record the app follows. Same setup as the advent calendar.
 * Note: shared records are public on the AT Protocol network, so this is a
 * convenience view, not a security boundary.
 */
export const ADMIN_HANDLES = [HOST_HANDLE]

// ── AT Protocol record types (stored in each person's own Bluesky account) ──
// Only these are shared: a profile (name + teams), weekly totals (calories,
// workouts, minutes, streak) and teams. Drinks never leave the device.
const NS = 'io.github.911idonotcode.grittogrowler'
export const COLLECTION_PROFILE = `${NS}.profile`
export const COLLECTION_WEEK = `${NS}.week`
export const COLLECTION_TEAM = `${NS}.team`
export const COLLECTION_ROSTER = `${NS}.roster`
