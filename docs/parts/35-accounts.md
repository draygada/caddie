# Part 35: accounts and backup

Branch `public` only (see part 34). Scope: `app/src/lib/sync.ts`, `app/src/lib/cloud.ts`, `app/src/lib/cloudSupabase.ts`, `app/src/components/Account.tsx`, `app/src/components/Profile.tsx`, `app/src/store.ts` (`profileAt` and `applyCloud`), `app/src/main.tsx`, their tests, `app/supabase/schema.sql`, `app/.env.example`. Depends on parts 15 and 34.

## Purpose

A player's bag and shot log live in one browser on one phone. Clearing the browser or changing phones loses them. This part lets a player sign in so the same data is backed up and follows them to another device. It stores users and their data, nothing else.

## The rule that matters: nothing waits on the network

The phone stays the source of truth. Every read and every write goes to local storage exactly as before, so the caddie's pick, the map and shot logging are as fast as they are today and still work with no signal. Sign-in is optional and lives in Profile; the app opens as a guest. Sync runs in the background after the first paint and after a change, and a failed sync is retried later without telling the player more than a quiet status line.

The Supabase client is loaded with a dynamic import, only when the project is configured, and never before the first screen is up.

## What is stored

One row per user in one table, holding what the phone already persists:

```sql
-- app/supabase/schema.sql
create table caddie_data (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table caddie_data enable row level security;
-- four policies (select, insert, update, delete), each `auth.uid() = user_id`
```

```ts
// lib/sync.ts
export interface CloudData {
  v: 1
  profile: Profile | null
  profile_at: number            // ms; when the profile was last set on any device, 0 for never
  onboarded: boolean
  logs: Record<string, LoggedShot[]>
  scoreFix: Record<string, number>
}
```

The public key ships in the app, so the row level security policies are the only thing that keeps one player's data from another. The shot log holds positions on the golf course; the sign-in screen says what is stored.

## Sign-in

Email link only (`signInWithOtp`): no password to keep and no Google or Apple credentials to set up. The player types an email, opens the link, and lands back in the app signed in.

## Merge

`mergeData(local, remote)` is pure and is used every time the phone pulls:

- **Logs.** The union of the round keys. Within a round, the union of shots by their time stamp `t`; when both sides have the same shot, the local one is kept. Shots are sorted by `t`.
- **Score corrections.** Per round key, the local value when there is one, else the remote.
- **Profile.** The side with the larger `profile_at`; local on a tie.
- **Onboarded.** True if either side is.

Known limit, accepted: a shot undone on one device while another device still holds it comes back at the next merge. One player on two phones in the same round is rare.

## Sync

```ts
// lib/cloud.ts
export interface CloudClient {
  user(): Promise<{ id: string; email: string } | null>
  onAuthChange(cb: () => void): void
  signIn(email: string, redirectTo: string): Promise<void>
  signOut(): Promise<void>
  pull(): Promise<CloudData | null>
  push(data: CloudData): Promise<void>
  remove(): Promise<void>            // deletes the row
}
export const useAccount: store of { configured, email, status: 'off' | 'idle' | 'syncing' | 'error', syncedAt }
export function startSync(client: CloudClient): void
```

- On start and on every sign-in: pull, merge with local, write the result to the store, push it.
- After any change to the saved fields while signed in: push, 2 seconds after the last change.
- A pull or push that fails sets status `error` and is tried again on the next change, on the next app open, and when the browser comes back online.
- Sign out stops syncing and leaves the phone's data in place.
- "Delete my cloud data" deletes the row and signs out; the phone's data stays. Deleting the auth user itself needs a server key and is done from the Supabase dashboard on request; the screen says so.

## Configuration

`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, set in Vercel for the public project and in a local `app/.env.local` (never committed). With either missing, the account section is not shown and nothing is loaded: the app behaves as in part 34. The owner creates the Supabase project, runs `schema.sql`, enables email sign-in, and adds the site URL to the allowed redirect URLs.

## Screens and states

In Profile, under the bag, an Account section:

- **Not configured:** nothing shown.
- **Signed out:** one line on what backing up does and what is stored, an email field, "Send sign-in link". Empty or malformed email shows a message and sends nothing.
- **Link sent:** "Check your email" with the address, and "Use a different email".
- **Signed in:** the email, a status line ("Backed up just now", "Backing up", "Could not back up. It will try again."), "Sign out" and "Delete my cloud data" (asks once before deleting).

## Slices

1. **Merge.** Tests first for every rule above. Then `mergeData`, `localData` and `applyCloud`, and `profileAt` in the store.
2. **Sync.** Tests first with a fake client: sign-in pulls, merges and pushes; a change pushes once after the delay; a failed push sets `error` and the next change tries again; applying a pull does not cause a push loop; sign out stops pushing. Then `cloud.ts`.
3. **Supabase client and screen.** `cloudSupabase.ts`, `schema.sql`, `.env.example`, `Account.tsx` in Profile, the lazy start in `main.tsx`. Tests for the pure parts of the screen (email check, status line).

## Done when

`npm test`, typecheck and lint are green; with no environment variables the app is unchanged and makes no request to Supabase; with a real project, signing in on one browser and then another shows the same bag and log. The last check needs the owner's project and is not done until they create it.

## Pitfalls

- Never import `@supabase/supabase-js` statically: it must stay out of the first load.
- Never block a screen on `user()` or `pull()`.
- Do not put the service role key anywhere in the app.
