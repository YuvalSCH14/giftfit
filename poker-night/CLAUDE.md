# Working on Poker Night

## What the owner cares about

The people using this are casual friends at a poker table who "don't like to think a lot".
The owner has said, more than once, that the app got overcomplicated when features were added
literally.

Standing instruction from the owner (25 Nov 2026): **before building anything they ask for,
check whether it could make the flow worse** — an extra step, an extra decision, a screen that
interrupts a game, a jump that skips context. If it could, don't just build the literal request:
find a way to deliver what they want that keeps the flow short and smooth, and say what you did
and why.

Example of getting this wrong: asked to "always show this screen first" about the chip set list,
the list was made a step in every new game. What they meant was: inside chip selection, always
start from the list rather than jumping into the editor. The first reading added a tap to every
game.

## How the flow is meant to feel

- One thing per screen, nothing scrolls, one main button at the bottom.
- Set-up is three questions in this order: chip set, players, buy-in. The chip set list is
  shown in every new game (owner's request, 26 Nov 2026) with the saved set on top and the
  last-used one marked, so it is one tap. The last step's button creates the game.
- Only after the game is created does the app say how to organise the table ("Get the table
  ready": numbered do-this steps, then "Start playing"). Don't put instructions before that.
- If the chips, players and buy-in don't work together, the line under the buy-in says so, with
  the one tap that fixes it. There is no separate problem screen.
- The host's own split (v22, owner's request 30 Nov 2026): in the buy-in step's Options sheet,
  "Chips per player: Automatic | My own". My own shows a stepper per colour, starting from the
  automatic split; the app still picks the chip values (`solveCounts` in `solver.js`) so a stack
  is exactly the buy-in, keeping the automatic split's ranking of which colour is worth more. When
  a split can't make the buy-in, the one-tap fix is the smallest change to another colour, else
  the nearest buy-in that works. The choice is remembered for the next game (`prefs.manual`).
- After the game is made (v23, owner's request 30 Nov 2026): "Change the chips" on Get the table
  ready (and Change in the chips sheet) lets the host set chips per colour freely. Values and the
  buy-in stay; the points in a stack follow the chips (owner chose this: "410 points for ₪20").
  Cash-out converts chips at buy-in per stack (`chipsWorth` / `results` in `core.js`), sharing out
  leftover cents so a full table still adds up to the pot exactly. Host only, while in play.
- Back in for another amount (v27, owner's request 30 Nov 2026: "someone comes back in with 20
  when the buy-in is 30"): the Rebuy sheet has a quiet "A different amount" link. It shows one
  field; type the amount, then the same tap as a normal rebuy (the player's tile for the host, the
  Rebuy button for a player). The one-tap rebuy is unchanged. Each amount is kept on the player
  (`adds`, cents; `Core.paidIn` is what someone has put in) and listed in the player's sheet with
  "Take back". It counts as a rebuy for the seat badge and the awards. With such an amount in a game
  the results don't say which colours are over or short: the chips handed over for it aren't known.
- All time (v28, owner's request 30 Nov 2026, after a friend's app with a Profit / Wins list): the
  Stats tab (called History until v30; still `history` in the code) is Profit | Wins | Games. Profit and Wins list every player from the finished nights
  (`Core.standings`): Profit is what each is up or down in total, with a bar either side of a middle
  line; Wins is the nights they took the most off the table (a tie counts for each). Tapping a
  player opens a sheet: total won, total lost, best and worst night, and each night (tap to open
  it). What the owner left open and how it was settled: only finished nights count; someone with an
  account is one player whatever name they played under, a guest is matched by name (so a guest who
  later signs up is two rows); totals are per currency; the list covers the 150 most recent nights
  the server sends (`MAX_GAMES`). It was the old "Winners" list, which already added up the nets.
  A chart class must not be called `.bar`: that is the page header.
- Total points on the count screen (v29, owner's request 30 Nov 2026): at a table that reads its
  chips in points, the line under the count says "1,845 points · worth ₪92.25" before Done, typed or
  scanned. A table that reads its chips as cash keeps "Worth ₪92.25".
- Exporting a night (v31, owner's request 30 Nov 2026): no new button. Share on the results screen
  (reached from a night in Stats → Games) now sends a picture of the night (`resultsPicture`, drawn
  on a canvas: name, date, buy-in, pot, everyone best first with in / out / net, who pays whom)
  together with a fuller text (`resultsText`). A phone that can't share a file sends the text alone;
  a computer saves the picture as a file and copies the text. Names are drawn apart from the arrow,
  and the text has left-to-right marks round it, so "A → B" reads right with Hebrew names.
- Rarely used things live in the menu or a sheet, not on the main screens.
- Problems are shown where they are (the field that is wrong), not as a separate screen.
- Plain words. No poker or software jargon where a normal word will do.

## Releasing

Standing instruction from the owner (30 Nov 2026): **commit, push, deploy and merge without
asking.** When a change is built and checked, release it and say what went out.

Bump `version.js` and `VERSION` in `sw.js` together (a test checks they match); the home screen
shows the number. Run `npm test`. The project on Vercel is not linked to Git: it is deployed by
uploading this folder, or (v27, with no Vercel token in the session) through the Vercel connector as
a Git deployment of the pushed commit: `create_deployment` with `project: "poker-night"`, a `gitSource`
of this repository, branch and sha, and `projectSettings: { rootDirectory: "poker-night", framework:
null }`. Without that root directory it would put GiftFit on Poker Night's address, so build a
preview first (no `target`), check its `version.js`, then repeat with `target: "production"`.
The branch is merged into `main` after a release; merging does not redeploy GiftFit.

## Counting chips from photos (live since v16, 29 Nov 2026)

How it works now (v18, 29 Nov 2026: one photo, at the owner's request). The Scan button on the
cash-out screen opens the camera with a shutter. The player taps once, the camera closes, and the
count fills in while the phone is down. The server asks Claude where the stacks are
(`POST /api/photo/find`), twice; if the two answers disagree on how many stacks there are, the
larger set is used and the photo goes to the check sheet ("Some chips may not have been
counted"). The page cuts each stack out three times, framed a little differently (`FRAMES` in
`app.js`), enlarges it, and the server asks Claude to count each cut-out (`POST /api/photo/count`,
Claude Opus 5.5). All counts run at once, each limited to 16 seconds. A stack is trusted when two
of its three counts agree; anything else is shown with its picture in a "Check this stack" sheet,
already included in the numbers. The player still taps Done.

A photo already taken (v24, owner's request 30 Nov 2026): a Photos button left of the shutter, as
in the phone's own camera, opens the gallery (`#galleryPhoto`, no `capture`); the chosen picture
goes through the same scan as a shutter photo. No extra step for anyone who takes a new photo.

v26 (owner, 30 Nov 2026: "only one button besides Done; it always opens the camera, with the
gallery on the side, and that's it"): v25's separate photos button on the count screen is gone. Scan
always opens the camera screen, also when the page can't use the camera (it then says so and offers
the phone's own camera, with Photos still beside the shutter). The camera screen has the shutter,
Photos and the × to close; its bottom "Type them in instead" link went (the × does the same).
Don't add more buttons to that dock.

v16 and v17 took three photos and compared stacks across them. Three looks at one photo are less
independent than three photos, so they may agree on a wrong count more often. Not yet measured;
if it shows up, add a second photo back rather than trusting one look.

Scan test (v20, test version, owner's request 30 Nov 2026): a fourth tab, "Test", has two scan
buttons, Claude and Gemini. Both run the same pipeline as a cash-out scan (`scanPhoto` in `app.js`)
with `provider` sent to `/api/photo/*`, but without the 16-second limit per stack (60 s), and show
the seconds from photo to count. The player marks each count Right or Wrong; a scoreboard per
model adds them up. Results stay on the phone (`pokernight.lab`). It counts the colours of the game
in play (else the last game, else the chip set). Gemini needs `GEMINI_API_KEY` in Vercel and uses
`gemini-4-argon` unless `GEMINI_MODEL` says otherwise; Gemini is asked for boxes in its own 0-1000
format. Remove the tab (`'lab'` in `TABS`, `screens.lab`, the `lab-*` actions and styles) when the
test is over.

The owner's rule for this feature: what matters is how long the player is busy (a few seconds),
not what happens behind it. A wrong count that claims to be sure is the one unacceptable outcome.

Who can use it (v19, owner's request 29 Nov 2026): everyone signed in, in every game. There is
no scan code any more. It costs roughly 25 to 30 cents of API credit per scan; the only limits
are the daily caps in `api/photo.js` (500 Claude calls per account, 3,000 for everyone together;
a scan is about 2 + 3 per stack). It needs an account and signal; it does not work in
single-phone mode.

Measured with v17 (the owner's six sample pictures, with nudged copies standing in for the three
photos): the five countable ones came out right, 24 of 24 stacks, fully automatic. First live one-photo
scan (v21, 30 Nov 2026, the owner's side-on photo of 3 stacks): Claude got 3 Black, 8 Green, 33 Red,
all right, every stack 3 of 3, in 17.6 s. Before v21 the stack finder also boxed two slivers of
another player's chips at the photo's edge, which added a wrong 4th stack; `foreground()` in
`api/photo.js` now drops boxes much narrower than the typical stack. Test accounts left on the live
app by that check: scan_test_b799, scan_test_3c74, scan_test_074c (no friends; the app cannot
delete accounts). Second live check (v23, 30 Nov 2026, scan_test_d62b, four photos of 2 to 8
stacks): every count returned was right, but 8 of 22 stacks came back unread at the 16-second
limit. Server logs showed no errors: a hard leaning stack took Claude 16 to 30 s per look, and the
cut-outs, all sent at once, reached the server spread over 8 to 13 s (partly the test machine's
network, maybe not a phone's). Not yet
measured on real chips through a real phone camera. The owner tried the older on-phone scanner
on real chips and it never finished, which is why this replaced it.

History, for context: `chipcount.js` (kept in the repository with its tests, not loaded by the
app) was an on-phone reader that counted chip edges without any API. It was exact on clean
side-on pictures and unreliable from slightly above or with clutter behind the stacks. Sending
a whole photo to Claude in one go was right for only two stacks in three; cutting out and
enlarging each stack is what made the difference.
