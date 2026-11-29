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
- Rarely used things live in the menu or a sheet, not on the main screens.
- Problems are shown where they are (the field that is wrong), not as a separate screen.
- Plain words. No poker or software jargon where a normal word will do.

## Releasing

Bump `version.js` and `VERSION` in `sw.js` together (a test checks they match); the home screen
shows the number. Run `npm test`. The project on Vercel is not linked to Git: it is deployed by
uploading this folder.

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

v16 and v17 took three photos and compared stacks across them. Three looks at one photo are less
independent than three photos, so they may agree on a wrong count more often. Not yet measured;
if it shows up, add a second photo back rather than trusting one look.

The owner's rule for this feature: what matters is how long the player is busy (a few seconds),
not what happens behind it. A wrong count that claims to be sure is the one unacceptable outcome.

Who can use it: it costs roughly 25 to 30 cents of API credit per scan (v17 was about 30; v18
makes one find call fewer and the same number of counts), so it is on only in games hosted by an
account that entered the scan code (`PHOTO_AI_CODE` in Vercel; five quick taps on
the version label open the box to type it), for everyone signed in and playing in that game.
Daily caps apply. It needs an account and signal; it does not work in single-phone mode.

Measured with v17 (the owner's six sample pictures, with nudged copies standing in for the three
photos): the five countable ones came out right, 24 of 24 stacks, fully automatic. The one-photo
version (v18) has only been checked with made-up answers from the server, not with Claude. Not yet
measured on real chips through a real phone camera. The owner tried the older on-phone scanner
on real chips and it never finished, which is why this replaced it.

History, for context: `chipcount.js` (kept in the repository with its tests, not loaded by the
app) was an on-phone reader that counted chip edges without any API. It was exact on clean
side-on pictures and unreliable from slightly above or with clutter behind the stacks. Sending
a whole photo to Claude in one go was right for only two stacks in three; cutting out and
enlarging each stack is what made the difference.
