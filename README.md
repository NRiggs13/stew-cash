# Stew Cash — friendly pari-mutuel betting board

A private betting board for your group. You post lines, people pick a side
and submit a stake, you confirm the Venmo came through, and the odds float
automatically based on how much is riding on each side. When you settle a
line, everyone's payout is calculated for you.

## How the money math works

This is a **pari-mutuel pool**, like a horse track or Kalshi — there's no
fixed odds you have to set:

- Everyone who bets "Side A" throws their money into Pool A. Same for Side B.
- The live odds shown are just each pool's share of the total. If $30 is on
  Seth and $70 is on Wyatt, Seth's implied odds are +233 and Wyatt's are
  -233 — the board calculates this for you, you never set it manually.
- When you settle the line and pick the winning side: total pool minus your
  5% commission gets split among the winners, proportional to how much each
  of them put in.
- A bet only counts toward the pool once **you approve it** (i.e. once you've
  actually gotten the Venmo). Pending bets don't move the odds.

## Running it locally

```bash
npm install
npm start
```

Then open `http://localhost:3000` for the public board, and
`http://localhost:3000/admin.html` for the admin panel.

**Admin password:** `NICKR0X` (change this — see Configuration below)

## Configuration

Set these as environment variables (on Render/Railway this is done in their
dashboard, not in a file):

| Variable | Default | What it does |
|---|---|---|
| `ADMIN_PASSWORD` | `NICKR0X` | Password for the admin panel |
| `VENMO_HANDLE` | `nick-ruegsegger` | Shown to bettors after they submit a bet |
| `PORT` | `3000` | Set automatically by Render/Railway, you don't need to touch this |
| `DATA_DIR` | (project folder) | Folder where `data.json` is stored — point this at a mounted volume so your data survives restarts |

## ⚠️ Important: your data needs a persistent volume

This app stores everything in a single `data.json` file. On most free
hosting tiers, the filesystem is **wiped every time the app restarts or
redeploys** — meaning every line, bet, and payout history disappears. To
avoid that, you need to attach a persistent disk/volume. Both options below
walk you through it.

## Deploying on Railway (recommended — easiest persistent volume)

1. Push this folder to a new GitHub repo (or use Railway's CLI to deploy
   directly from your machine — `npm install -g @railway/cli`, then
   `railway login` and `railway up` from this folder).
2. In Railway: **New Project → Deploy from GitHub repo**, pick your repo.
3. Railway auto-detects Node and runs `npm install` + `npm start`. No build
   config needed.
4. Add a **Volume**: in your service → Settings → Volumes → "Add Volume."
   Mount it at `/data`.
5. Add environment variables: Settings → Variables →
   - `DATA_DIR` = `/data`
   - `ADMIN_PASSWORD` = (pick your own, or leave as NICKR0X)
   - `VENMO_HANDLE` = `nick-ruegsegger`
6. Railway gives you a public URL automatically (Settings → Networking →
   "Generate Domain"). That's the link you text to your friends.

## Deploying on Render

1. Push this folder to a GitHub repo.
2. In Render: **New → Web Service**, connect your repo.
3. Build command: `npm install`. Start command: `npm start`.
4. Add a **Persistent Disk** (Render's free tier does *not* include one —
   you'll need a paid instance type to add a disk, currently the cheapest
   tier that supports this). Mount path: `/data`.
5. Environment → add `DATA_DIR=/data`, plus `ADMIN_PASSWORD` and
   `VENMO_HANDLE` if you want to change the defaults.
6. Render gives you a `https://your-app.onrender.com` URL — that's your link.

If you don't want to pay for a disk on either platform, the app still works
fine — you'll just want to settle and pay out each line's bets before you
redeploy or the free instance spins down from inactivity, since that's when
the data resets.

## Day-to-day usage

1. Go to `/admin.html`, log in with your password.
2. Post a line (e.g. "Spikeball: Seth vs Wyatt", side names "Seth" and "Wyatt"), optionally with a max bet per person.
3. Text your group the homepage link.
4. People tap a side, enter their name + Venmo handle + amount, and get told
   to Venmo you. They can also use "Check my bets" on the homepage anytime to
   see the status of everything they've placed, without texting you.
5. Once you actually receive the Venmo, go to the **Pending bets** section
   and hit Approve (or Reject if it never came through). This is what moves
   their stake into the live pool and updates the odds.
6. When the event's over, go to **Open lines**, hit "[Side] won." The app
   locks the line and shows you exactly who to pay and how much.
7. Check **Settled lines & payouts** any time for the full payout history,
   and **Earnings** at the top of the admin panel for your running
   commission total.

## A few behaviors worth knowing about

- **Pushes:** if a line settles and literally nobody bet on the winning
  side, the app treats it as a push — everyone who had money in gets a full
  refund and no commission is taken. This shows up clearly as "Push" in
  both the admin and public views.
- **Cancelling a line:** if you cancel a line that already has approved
  (Venmoed) bets on it, the app shows you exactly who to refund and how
  much, since that money came in but won't ride on a result anymore.
- **Stale approvals:** if a line gets cancelled or settled while a bet on
  it is still sitting in your pending queue, the app won't let you approve
  it by mistake — it'll tell you to reject and refund instead.
- **Max bet:** if you set a max bet on a line, anyone trying to bet over
  that cap gets told the limit before they Venmo you anything.

## A heads-up on the legal side

Once there's a commission on top of the bets, this stops being a purely
informal wager between friends and starts to look more like running a small
bookmaking operation under most states' gambling laws — that's true even at
low stakes among a small group. I'm not able to tell you how Colorado (or
wherever your friends are) would treat this specifically. Worth a quick gut
check with however you'd want to vet that before running it for real money.
