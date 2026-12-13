# Rift Scanner

Version 3.13 (shown next to the title in the app).

**What's new in 3.13**
- **Uploading is one command: `rift-upload`.** Save the zip in Downloads and type `rift-upload` in Terminal. It puts
  the zip on GitHub, waits for the site to publish, starts the publish again by itself if GitHub's publish step
  fails, checks that the live site really serves the new version, and deletes the zip. With no zip in Downloads it
  just makes sure the site serves what GitHub has. `rift-check` shows the version the live site serves.
  (tools/rift-upload.sh; installed once into the Riftbound folder with an alias in ~/.zshrc.)
- **Publishing retries itself.** Since late November GitHub's Pages deploy step often looks for the uploaded site a
  fraction of a second too early ("Found 0 artifact(s)") and gives up. The workflow now uploads in one job, waits 15
  seconds, deploys, and if that fails waits 45 seconds and deploys again, with a separate upload name per re-run.
- The app itself is the same as 3.12.

**What's new in 3.12**
- Set order: the only colorless pile is **Battlefields**. Neeko - Blending In (the one colorless champion) goes in
  **Two-color**, and the colorless tokens numbered in Origins (Recruit, Sprite: OGN-271 to 274) are left out like
  other tokens. The Colorless pile is gone.

**What's new in 3.11**
- **Set order doesn't scroll.** The page behind it is locked while it's open, and dragging on the screen no longer
  moves anything (swipes still go to the next / previous card). The flag list can still scroll if it's long.
- **Small previews** of the next 4 cards (picture + number) above the buttons; tap one to jump to it.
- **Undo** (top bar, and in the flag list) takes back flag changes one at a time, newest first: Missing, + Extra,
  ✕, Clear all, and Fix my collection (which also puts the collection back, if nothing else changed it since).
- **Battlefields pile.** Battlefields are in Set order now, as their own pile (runes still aren't). They count from
  bulk and Misc, since that's where you keep them; an extra battlefield goes into Misc. Landscape picture.
- Fix: a colorless card (Neeko - Blending In) was in no pile; it's in Colorless now.

**What's new in 3.10**
- **Set order: one big picture.** The card fills the screen between its number / name / copies and the buttons;
  the up-next thumbnails are gone. Fits an iPhone SE too.
- **Only your bulk.** With your collection file open it lists only cards in your bulk boxes (never decks,
  Toploaders or Misc) and says so under the menus; without the file it shows every card in the set.
- **Missing and + Extra flags.** Missing marks the card on screen as not in the pile (tap again for another copy;
  past the last copy it clears). + Extra lets you type the number of a card you found that the list doesn't have
  (or a full code from another set, with a Foil box). Flags (n) at the top lists them; remove one with ✕, or
  **Fix my collection** to take the missing copies out of bulk and put the extras into Bulk as one change (Undo in
  My collection), then save the file from My collection and open it on the computer.

**What's new in 3.9**
- **Set order** (phone, under My collection): for putting a pile in number order away from the computer. Pick a
  set and a color (Fury red, Calm green, Mind blue, Body orange, Chaos purple, Order yellow, Two-color, Colorless)
  and it shows one big card at a time in collector-number order: number, name, rarity and how many you have.
  Next / Back, swipe, or tap the picture; the next three cards show underneath (tap one to jump to it).
  Alt art and other versions come right after their number; foils count with the normal copies; two-color cards
  (legends too) are their own pile; runes, tokens and battlefields are left out. With your collection file open
  (My collection → Open file), "Only cards I own" skips numbers you don't have in bulk. It remembers your place in
  each pile; nothing else is recorded.
- Text: no more mentions of binders in the sorter's load note or the phone's notes (from 3.8).

**What's new in 3.8**
- Text only: the sorter's load note and the phone's "Next step" and deck-check notes no longer mention binders
  (the phone has had one list since 3.2).

**What's new in 3.7**
- **One Bulk box instead of a box per color.** Opening your collection (from the file or this browser) merges
  Fury, Calm, Mind, Body, Chaos, Order and Two-color, plus the Meta box, into one box called Bulk. Every card,
  your put-away history and your deck history move with it; nothing is lost. Misc and Toploaders stay. Save to
  file afterwards to keep it.
- **The pull-out list is on the Sort tab now**, in place of the color sorting, and it has no colors: deck cards
  (★ replaces a proxy or is missing) first, then valuables to sleeve or toploader by price. Ticks are the
  session's own (search, Enter, the log and Undo all work; Hide pulled hides done cards). The menus next to it
  pick what to show (anything, deck needs, toploaders, double sleeves, sleeves) and where from (this session, the
  last put away, or your whole collection). Everything else goes straight into Bulk or Misc at Put away.
- The Collection tab no longer has the pull-out filter.

**What's new in 3.6**
- **Color dots on the pull-out list.** Every card has a dot in its domain's color (split in two for two-color
  cards, a grey ring for colorless). The list is grouped by color (Fury, Calm, Mind, Body, Chaos, Order,
  two-color, colorless) with a "2 of 5" count per color; inside a color, deck needs first, then by price.
  "By price" next to the filter turns the color groups off.

**What's new in 3.5**
- **Pull-out list asks only for the copies a deck needs.** If you scanned 4 Hold 'Em and the Evelynn deck is
  short 1, the row says ×1 "of 4" and you pull 1; the other 3 stay with the bulk. Cards that need a sleeve or
  toploader still have every copy listed, and the deck tag says "(needs 1)" when the deck wants fewer.

**What's new in 3.4**
- **Pull-out list counts copies.** Clicking a card's row pulls one more copy (2 of a card takes two clicks; one
  more click after the last goes back to none), − / + step one copy, and the checkbox is still all or none.
  A half-pulled card shows 1/2 in green, the same as on the Sort tab.

**What's new in 3.3**
- **Pull-out filter on the Collection tab** (box sorter). Pick what to show: anything to pull out, ★ deck needs
  (replaces a proxy or is missing), Toploader, Double sleeve (Showcase runes too), or Sleeve. Pick where from:
  this session (loaded, not put away yet), the last put away, or the whole collection (cards in decks left out).
  It's one list, not split by box: deck needs first, then by price, with play rate and where each copy is.
  Tick cards as you pull them out; the where-is search box narrows it by name.
- **Pull-out list button** on the Sort tab opens that list for the session you just loaded, and the load message
  says how many cards there are to pull out. Sorting the rest into colors works as before, whenever you get to it.

**What's new in 3.2**
- **Pulling a card off the stack doesn't re-count the card under it.** When the badge says Sleeve or Double sleeve,
  or a deck needs the card, and you pull it off to deal with it, the camera sees the card underneath again. That
  card is now recognised ("Card underneath: not counted again") instead of being added a second time. This works
  for several pulls in a row and after pausing the camera. Undo keeps it in step.
- **No binders on the phone.** The "Into" picker, the binder pill on the last card, the per-card binder menus,
  the Binders settings and the binder filters are gone. Everything goes into one list (your first binder,
  normally Bulk). Lists you saved earlier with several binders still export as one file.
- **No toploader cue.** The badge stops at Double sleeve ($20 and up by default), and the Toploader setting is
  gone. The computer sorter is unchanged.

**What's new in 3.1**
- **The card outline can't shrink to a sliver.** With a white box set, an outline smaller than 12% of the box's
  area is ignored (it was an edge inside the card art). An outline saved too small before this is replaced with a
  card-sized one in the middle of the box when the camera starts.
- **Battlefields read more reliably.** The two sideways corner strips have a few millimetres more room on every
  side. And when a corner shows something that looks like a code but doesn't read, the app zooms in on just that
  corner (more room around it, larger, sharpened) and reads it again straight away.
- **Flash button** (lightning bolt, next to the camera button). Turns on the phone's light where Safari allows it
  (iOS 17.4 and later; some cameras, often the ultra-wide, may not support it, and it says so). It stays on for
  next time. Shiny foils can glare under it; turn it off if foils start misreading.

**What's new in 3.0: faster scanning**
- **About twice as fast per card, and battlefields as fast as normal cards.** Timed on recorded test feeds:
  normal cards went from about 0.8 s to 0.45 s after the card stops moving; battlefields from about 1.1–1.6 s to
  about 0.45 s. With the computer slowed down 4× to stand in for a phone: normal 1.05 s → 0.65 s, battlefields
  1.6 s → 0.8 s.
- **Two readers.** While one reads a frame, the second reads the next one, so the second matching read that
  confirms a card (the "2/2") arrives right behind the first instead of after it.
- **One read covers the code box and both sideways battlefield corners.** Battlefields no longer wait for the
  normal box to miss twice before the corners are tried.
- **Smaller, quicker reads.** Each strip is read at 800 px wide (was 1400) and handed to the reader as raw
  grayscale, skipping a PNG encode and decode on every read.
- **Shorter waits.** The card counts as settled after 0.18 s without movement (was 0.35 s), and the camera is checked
  for movement about every 40 ms (was about 75 ms).
- When nothing is under the camera for a few reads, it scans gently (one reader, about 3 reads a second) until
  something moves, to save battery.

**What's new in 2.6**
- **The scan badge never names a box.** The card's colour tells you where it goes. The badge shows the **price** big,
  and **playability** under it (Meta / Played with % of decks, or Not played), plus Sleeve, Double sleeve or
  Toploader when the price calls for it. Colour = playability: green Meta, light green Played, grey Not played.
  A gold glow means toploader money; a white badge with a pink star means a deck still needs the card.
- The sorter's quick entry works the same way (no "→ box" line in domain mode).
- Play rates refreshed (BoundRift, Dec 7).

**What's new in 2.5**
- **Badge while scanning shows price and playability, not the domain.** Special ones: **Toploader** (gold, glowing)
  and **★ deck name** (white: Replaces a proxy / Missing from the deck). Then **$price** on blue (sleeve, $4+) or
  gold (double sleeve, $20+), then **Meta**, **Played** (with % of decks), or **Bulk**. Cards still go in their
  domain's box; the sorter's quick entry shows the box on the small line.
- **Every card has a picture.** The 62 rune printings Riot's gallery doesn't have (Showcase and alternate runes,
  e.g. SFD-R06a) are now image files in the app (img/), from riftbound.gg and TCGplayer. Four have no picture
  anywhere yet (UNL-R03c, UNL-R06c, VEN-R04b, VEN-R05b) and show a placeholder.
- **Sort a box by price:** Collection → open a box → Sort: Set & number, Price high to low, Price low to high,
  Name, Copies.
- **Deck export defaults to headings** (Legend:, Champion:, Main Deck:, Battlefields:, Rune Pool:, Sideboard:,
  as in Riot's tournament decklists); Piltover Archive layout is the second option.
- Publishing: the site workflow now uses upload-pages-artifact v5 (matching deploy-pages v5).

**What's new in 2.4: export a deck list**
- Box sorter → Collection → open a deck → **Export list**. Phone → Deck check → **Export** next to a deck (or
  **Export list** while checking a saved deck).
- **Copy text** (main option), **Share…** (phone, and browsers that have a share sheet), **Save .txt**.
- Two layouts: **Piltover Archive** (legend, chosen champion, main deck, battlefields, runes, blank lines between,
  sideboard last under "Sideboard:") or **With headings** (Legend:, Champion:, Main Deck:, Battlefields:, Runes:,
  Sideboard:). Names are written the official way: "Kai'Sa, Survivor", and signature cards without the champion
  ("Icathian Rain").
- It exports the deck's **list** (what it should have; proxies count as the card). A check under the text shows
  Legend 1/1, Main deck 40/40, Battlefields 3/3, Runes 12/12 (orange if off) and the sideboard count.
- **Chosen champion:** the first champion unit of the legend's champion, or pick another (or None) from the menu; the
  sorter saves the choice with the deck. Pasting a list with a "Champion:" heading sets it.
- The card list now marks legends and champion units (from TCGplayer's card data).

**What's new in 2.3:** the box sorter's version label was stuck on v2.0 (it had its own number that wasn't bumped),
so it kept offering "Reload for v2.x" even after reloading. Both pages now read their version from the same place
the release already updates, so they always show the version that's actually loaded.

**What's new in 2.2:** card colors (domains) checked one by one against riftbound.gg. Ten were still wrong and are
fixed: Demon Shade (Chaos, was Fury), Gravity Field (Mind), Chemtech Cask, Breakneck Mech, Moonlight Affliction and
Smoke and Mirrors (Mind, not Calm), Forgefire Cape (Calm + Mind), and Antagonistic Apparatus (Fury), Hush (Calm) and
One-Two Punch (Order), which had no domain. (The Good Stuff is Chaos and Bilgewater Tracker is Fury since 2.1.)

**What's new in 2.1: sorting by domain** (now the default on both pages)
- Every card goes into its domain's bulk box: **Fury, Calm, Mind, Body, Chaos, Order**. Two-color cards and
  colorless cards share a **Two-color** box. Runes, tokens and battlefields stay in **Misc**. Domains come from
  TCGplayer's card data (checked 2026-12-03; it also fixed 29 cards whose domain was wrong in the card list).
- Sleeves go by price, inside the bulk box: **perfect fit from $4**, **perfect fit + penny sleeve from $20**, and the
  **Toploaders** box from **$50**. The phone badge and the sorter's tags say which ("Sleeve", "Double sleeve").
- Sounds: one chime for the sleeve (plain beep = bulk, two notes = sleeve, three notes = double sleeve, the old
  sparkle = toploader, tap-tap = Misc), then a short high **blip if the card is played** (1%+ of decks).
- **A saved deck needs it:** a fanfare and a white ★ badge with the deck's name when a deck in your collection is
  short of real copies: **Replaces a proxy**, or **Missing from the deck**. On the phone this works with the
  collection file opened under My collection; copies you already scanned count first, so only the copies a deck can
  use call out. The sorter tags those rows ★ and plays the fanfare when you pull them.
- Sorter: **Collection → Box check** lists every Meta / Junk card with its new domain box ("Sort by domain") and
  tags the ones to sleeve; **Move them all** re-files them in one step (Undo can reverse it). Empty Meta / Junk boxes
  can then be deleted. Proxy backers now come from the domain boxes, unplayed cards first.
- The old sort is still there: **Sort piles by → Play rate** on the phone, **Sort by → Play rate (Meta / Junk)**
  in the sorter's "How cards are sorted". Switching back makes a Meta and a Junk box again if you deleted them.

**What's new in 2.0** (a full pass over both pages):
- Phone: the status pill and settings no longer get cut off on a phone (shorter setting labels; the Collection
  button is just its icon on narrow screens). While a deck check is on, its bar sits above the camera and the
  binder, foil and card-stack controls are hidden, since every card goes into the check.
- Phone: if this browser can't save the list (private browsing, or storage full), it now says so once instead of
  losing scans silently. Exporting or sharing an empty list says "Nothing to export yet" instead of sending a blank
  CSV. **Copy CSV** is gone (Share CSV and Download CSV cover it); the export notes now describe the current
  phone → box sorter workflow.
- Sorter: the hover picture opens beside the pointer (left of it on the right half of the screen) instead of
  covering the right side of the page; session and deck tables stay readable in a narrow window (about 900px).
- Deck check: long card names wrap to two lines; small wording fixes throughout.

**Refreshing:** tap the version number to reload the app (a Home Screen app has no reload button).
When a newer version is on your site, a gold **Update vX.X** button appears next to the title; tap it.
The app checks each time you open it or come back to it. Your card list isn't affected.

A web page for your iPhone that reads the set code and collector number in the
bottom-left corner of Riftbound cards (for example `OGN 247/298`), looks each one
up in the card list, keeps a running tally, and exports a CSV that riftbound.gg's
collection import reads (`CardId,Normal,Foil,Name,Set`).

Everything runs on the phone. No account and no server, and the cards are never
uploaded anywhere.

## 1. Put it online (needed for the camera)

Safari only lets a web page use the camera over **https://**, so the folder has to
be hosted. Pick one of these. Both are free.

**Option A: GitHub Pages** (permanent link, and play rates refresh themselves every Monday)

GitHub is free for this as long as the repository is **public**. Only the app's files are public; your
card list never leaves your phone. Do this on your laptop.

1. **Make an account** at github.com (free plan).
2. **Make the repository:** click **+** (top right) → **New repository**. Name it `rift-scanner`,
   choose **Public**, leave everything else unchecked, and click **Create repository**.
3. **Turn on Pages first:** in the repository, go to **Settings → Pages**. Under "Build and
   deployment" → "Source", choose **GitHub Actions**.
4. **Upload the app:** go back to the **Code** tab and click **uploading an existing file**. Open
   the unzipped `scanner` folder, select everything inside it (`index.html`, `app.js`, `cards.json`,
   `usage.json`, `README.md`, and the `tess` and `tools` folders), drag it onto the page, and click
   **Commit changes**.
5. **Add the robot:** click **Add file → Create new file**. In the name box, type exactly
   `.github/workflows/update.yml` (the slashes make folders). Open `tools/update.yml` from the zip in
   TextEdit, copy all of it, paste it into the big box, and click **Commit changes**.
   (This is a separate step because Finder hides folders whose names start with a dot, so they
   don't get dragged in step 4.)
6. **Watch it publish:** open the **Actions** tab. A run called "Publish site and refresh play
   rates" starts. When it has a green check (a minute or two), the app is live at
   `https://YOUR-USERNAME.github.io/rift-scanner/`.
7. **Test the play-rate refresh once:** on the **Actions** tab, click "Publish site and refresh play
   rates" in the left list → **Run workflow** → **Run workflow**. When it's done, click the run →
   **deploy** → open the "Refresh play rates from BoundRift" step. "Updated: …" or "Play rates
   unchanged" means it works. An error there means BoundRift turned GitHub away. The site still
   publishes, and you can fall back to **Load file** in the app.

**After that:**
- Every Monday, GitHub downloads fresh play rates, saves them as `usage.json`, and republishes. Phones
  pick them up the next time the app opens.
- To change a file later (for example, a new `cards.json` when a set comes out), click it on the
  **Code** tab → pencil icon, or use **Add file → Upload files** to replace it. The site republishes
  by itself.
- GitHub pauses scheduled runs in a public repository after 60 days with no activity. The weekly
  update counts as activity when the numbers change. If it ever pauses, the Actions tab shows a button
  to turn it back on.
- **Changing site address loses your phone list.** Each site keeps its own storage. If you already
  scanned on another address, tap **Back up** there first, then **Restore** on the new one.

**Option B: Netlify Drop** (fastest, but play rates don't refresh themselves)
1. Go to https://app.netlify.com/drop on your Mac.
2. Drag this whole folder onto the page. You get an `https://….netlify.app` link.
3. Sign up (free) when it asks, or the site is deleted after a short time.

Opening `index.html` straight from Files or Finder will **not** work: the camera needs https,
and the browser won't load the reader files from a local file.

## 2. Set it up on the phone

1. Open the link in Safari and tap the yellow **camera button** in the top-left corner of the camera
   view. Allow camera access. While scanning it becomes a pause button.
2. Optional: tap Share → **Add to Home Screen** so it opens full screen like an app.
3. The app uses the **back ultra-wide camera** by default (it can focus closest). Settings →
   **Camera** lists the others if you want to try one. Pinch to zoom if the card looks small.

## 3. Calibrate once for your rig

**Auto** (on by default, first button under the card panel) finds the card's edges against your
white box before every read and moves the outline and code box onto it. As the stack rises and
the card looks bigger, the outline grows with it. The outline turns **solid green** while Auto has
the card; if Auto can't find it (no white around the card, heavy glare), it quietly uses the outline
you saved, shown dashed white. Turn Auto off if your box isn't white.

**Search area (recommended):** with Auto on, the Outline button becomes **Area**. Tap it and cover
the inside of your white box (drag the corners onto the box's floor, just inside the walls), then
tap ✓. Auto then looks for the card only inside that area, so the table, other boxes, and anything
else around the frame can't confuse it, and the card doesn't need to be centred. The area shows as
a dotted gold rectangle.

1. Put a card in the rig and start the camera.
2. If the blue code box doesn't sit on the code, tap **Code box**. The box turns gold with round
   handles: drag inside it to move it, drag a corner to resize it, or drag anywhere else to draw a
   new one around just the code (the set letters and the `###/###`). Tap the green **✓** (top right)
   to save, or **✕** (top left) to cancel. The code box is stored relative to the card, so with Auto
   on it moves and scales with the card from then on.
3. With Auto off, the same button is **Outline** and sets the card outline by hand. The code box
   moves with the outline.
4. Settings → **Show what the OCR sees: On**. The black-on-white picture under Settings
   is what the reader gets, and the text under it is what it read. The code should be
   sharp and fill most of the width. If it's tiny or blurry, move the phone closer, zoom in, use
   a different camera, or set Resolution to 4K.

**Zoom:** pinch on the camera view. A **1.5×**-style button appears in the bottom-left corner; tap
it to go back to 1×. If your phone lets web pages control the camera's zoom, this is real camera
zoom (sharper code, better reads), and the outline is adjusted for you. Otherwise it only enlarges
the picture on screen, which helps you line things up but doesn't change what the reader sees.

Changing the outline, the code box, Reset, switching cameras, or pausing and resuming never makes
the card that's already under the camera count twice.

The outline and box are saved on the phone. **Reset** puts both back to the default.

## 4. Scan

**Typing a card in:** tap **Type a number** (in the black strip at the bottom of the camera
view, or just under it). A keypad slides up with a magnified live view of the blue code box at the
top, so you can read the number off the card, then a row of sets and the keys.
- The set follows whatever you're scanning; tap another set to switch (your pick sticks for 20 s).
- Type the number as printed, e.g. `011` from `RAD • 011/167`. When only one card has that number,
  it's added as soon as you type the third digit and the keypad closes.
- When there's an alt art or signature version, nothing is added automatically: tap **a** for the alt
  art (`030a`), or tap the matching button. Typing fewer digits (`1`) shows runes and specials too.
- The app's own keypad is used instead of the phone keyboard, so there's no autofill bar and the page
  doesn't jump. The camera stops reading while the keypad is open.
- A card you type in while it's still under the camera isn't counted again when the camera reads it.

**My collection on the phone (the box sorter's file):** under **My collection**, tap **Open file** and pick
`rift-collection.json` from your Riftbound folder in the Files app (iCloud Drive). The phone keeps a copy until you
open a newer one.
- **Collection** (top right, or **Browse**): every card you own. Search by name, code, or number; filter by box or
  deck (the chips show copies in each), set, and finish; sort by name, set and number, price, total value, copies, or
  play rate. Each row shows where the copies are (`Meta 1 ×2 ✦1` = 2 normal and 1 foil in Meta 1). A search also
  lists matching cards you don't own, at the bottom.
- Tap a card: picture, play rate, price, which pile it sorts to, how many you own, and one row per box and finish
  with **−**, **+**, and **Move 1…** (to another box or deck). **+ Add 1** adds a copy to any box (normal or foil).
  **Deck lists** shows each deck that lists the card, how many are in it and how many are proxies; **Other printings** shows the
  card's other versions and how many of each you own. **Undo** reverses the last change (a move is one change).
- **While scanning or typing:** under the stats, a blue line says `In collection 3: Meta 1 ×2 · Junk 1 ✦1`, or
  *Not in your collection* (with a count of other printings you own). Tap it to open the card.
- **Saving changes:** **Save** (in the Collection view, or **Save N changes** under My collection) opens the share
  sheet: **Save to Files**, go to the Riftbound folder, and replace `rift-collection.json`. On the computer, box
  sorter → **Collection** → **Open file** loads it (it says the file came from the phone, and warns if the
  computer has changes that weren't saved to the file). Change the collection in one place at a time: save on one,
  open on the other.

**Keypad mode (a whole stack, no camera):** tap **Keypad mode** next to **Type a number**. It works
without the camera (it's ready as soon as the card list loads) and keeps the screen awake.
- **Set bar** at the top: tap the set once; it stays picked until you tap another (and is remembered
  next time).
- Type the number on each card. When only one card has that number it's added on the third digit, with
  the same sound, pile cue, and spoken name as a scanned card. A card with an alt art or signature
  version waits: tap **a** for the alt art (`030a`), tap a suggestion, or **OK** for the regular one.
  Runes, tokens, and specials: type the number, then tap it in the suggestions.
- A number that doesn't exist plays a low tone and turns red; the next key starts a new number.
- The panel shows the card's picture, code and rarity, name, play rate, how many you have in the list
  (normal / foil), price, and the pile (Toploader / Meta / Misc / Junk). **Make foil** switches the copy
  just added; **+1 again** adds another copy; **✦ Next foil** makes only the next card foil;
  **Foil batch** (top) makes every common and uncommon foil until you turn it off; **Undo** takes the last
  card off the list. The row under the panel shows the last 12 cards added here, colored by pile.
- Cards go into the same list as scanned cards (into the binder picked under **Into**), so export and
  **Load** in the box sorter work the same. A Bluetooth or computer keyboard works too: digits, `a`,
  Backspace, Enter = OK, `-` = Undo, Esc = Done.
- Pictures load fast: they come as small WebP files, and after the second digit the keypad already fetches
  the pictures of the cards the number can still become, so the picture is there when the card is added.
  While a new picture loads, the old one is dimmed so it never looks like the wrong card.

- Drop a card. When it's read, the phone sounds, the frame flashes, and the name shows in gold.
  The sound tells you what it is without looking: the usual short **beep** for junk, runes, and
  tokens; a rising **two-note chime** for meta or playable cards; and a bright **four-note chime**
  for cards worth your "set it aside" amount or more (that wins over meta). A code that isn't in the
  card list gets a low tone.
- Drop the next card. The page waits for the motion to stop, then reads again.
- **Make foil:** after a common or uncommon is added, a **Make foil** button shows next to its
  name. Tap it to switch that copy to foil (it changes to **Foil ✓**; tap again to switch back).
  Rares, Epics, and Showcase cards always count as foil, because Riot prints them foil only.
  Proving Grounds (OGS) cards and tokens always count as normal, because they have no foil
  version. So do the basic runes from Spiritforged and Unleashed (SFD/UNL R01–R06) and the Unleashed R0xc
  promo runes: TCGplayer's catalog lists them normal only. Vendetta and Radiance basic runes come either way.
  The computer's Collection tab lists any copy saved with a foil mark its card can't have (a red **no foil
  version** tag in the box, and a list above the boxes with **Make normal** / **Fix all**). Check the card
  first: a foil rune with that art may really be another set's rune, or the alt-art (a) or promo (b) one. **Next foil** (the ✦ button in the top-right corner of the camera view) is one-shot: tap it
  before a foil card and it turns gold and says "Next foil"; only the next card
  that comes in foil is added as foil, then the button turns itself off (a card that only comes
  normal, like Proving Grounds, doesn't use it up). **Foil batch** makes every common and uncommon
  foil until you turn it off, for scanning a pile of foils.
- **Back-to-back copies are not counted.** If the card that lands is the same as the one just
  added, nothing happens: no sound, and the card panel stays as it was, so **Make foil** and the
  binder picker still work on the copy that was added. A copy that comes back later (A, B, C, then A again) is counted normally. To count a
  back-to-back copy anyway, tap **+1 again**.
- **Pile cue:** after each card is read, a big colored badge at the bottom of the camera view says which
  pile it goes on, using the same rules as the box sorter, and each pile has its own sound:
  - **TOPLOADER** (gold, bright four-note chime): worth $20 or more and not meta, or meta and worth $50
    or more, including banned cards and battlefields worth $20 or more.
  - **META** (green, rising two-note chime): played in at least 1% of tournament decks, or from a set
    too new for data. Every copy goes here by default (it's the box you trade meta cards from). If you
    set a copy limit in Settings, copies past it say **Extra copy** and go to Junk (or Toploader if
    they're worth $20 or more).
  - **MISC** (purple, two soft taps): runes, tokens, and battlefields. The small line says how to
    sleeve it: tokens in a penny sleeve, Showcase runes double-sleeved.
  - **JUNK** (grey, the usual beep): everything else, including banned cards under $20.
  The badge dims as soon as the next card arrives, so an old cue never looks current. Settings:
  **Pile cue** (On/Off), **Meta card to toploader at** ($30, $50, $100, Never), and **Meta pile: copies
  per card** (No limit by default; 2, 3, or 4). The toploader amount is **Flag cards worth at least** and the meta
  cutoff is **Junk: played in fewer than**. With the cue off, the sounds go back to beep / meta chime /
  valuable chime.
- **Battlefields:** drop them in the box upright like any other card. A battlefield's code is printed
  along its long edge, so it ends up sideways in the top-left or bottom-right corner, depending on which
  way round the card lands. When the normal code box finds nothing twice, the app also reads those two
  corners, turned upright, and only accepts what it reads there if it's a battlefield. Expect a battlefield
  to take a second or two longer than other cards. The corners are worked out from your code box, so
  calibrate that first. If a battlefield won't read, type it in (for example SFD, then 216). To turn this
  off, set **Battlefields (sideways code)** to Off in Settings. **Photos** also tries the sideways corners.
- **Prices:** each card shows its TCGplayer market price. The list shows a total value.
  Cards at or above your **Flag cards worth at least** amount ($20 by default) get a gold "set it aside"
  tag and the bright chime, so you know to sleeve and toploader them. Prices come from
  github.com/rleutz/riftbound-prices, a public file that is updated daily. It has one price
  per card, so a foil common may be worth more than shown. If it can't load, scanning
  still works.
- The card panel has a fixed layout so nothing jumps around: picture, code and rarity, name (✦ after it
  if this copy is foil, foil-only cards included), then the play-rate label on its own line, then
  the counts (copies in your list across all binders: a card icon with the normal count and ✦ with
  the foil count; a zero is dimmed) and the price. The price is coloured by value: grey under $1,
  white $1–5, pale gold $5 up to your "set it aside" amount, gold with ★ from that amount, and
  orange with ★ from $100. List rows use the same colours. Then
  the **Make foil** button (it reads **Foil only** or **No foil** when the card only comes one way)
  and the binder picker. **Say the card name** reads each one out loud.
- **Undo** removes the last card added, and **Redo** puts it back. Each button shows which card it will
  act on. After either one, the card panel switches to whatever is now the last card, with its Have
  count updated, so **Make foil** and the binder picker apply to that card. Undoing a card while it's
  still under the camera won't make the scanner add it again; move it or swap cards first. Adding
  anything new clears Redo. **+1 again** adds another copy of the last card.
- **Card stack:** the last three cards before the current one peek out above the card panel, fading
  the further back they are, with ✦ on foils. Each new card pushes the previous one back.
- **Scan log** (below the buttons) lists every copy you add in order, newest first, with its number,
  set code, foil, binder, and time. Undone copies stay in the log, greyed out and crossed off, until you
  add something new. It shows the last 60; the full list is in the Session section.
- **Card list** is folded by default so the export buttons are right under the totals. Its header shows
  the card and row count; tap it to open the list. It stays open or folded the way you last left it.
- Each row in the list has a compact counter: **− 2 +** for normal copies, and a gold-edged one with a
  ✦ for foil copies. Commons and uncommons, which come both ways, show a small **+✦** (or **+N**) button
  for the kind they don't have yet. Tap it to add that kind and its full counter appears.
- **Add by hand:** type a code or name and pick from the suggestions. Use this for promo
  cards, which aren't in the card list.
- **Read codes from photos** (in the Add by hand section, near the bottom): pick photos from your
  library instead of using the live camera.
  This is slower but works anywhere.

Settings:
- **Matching reads to add:** how many identical reads it needs before adding a card.
  2 is the default. 1 is faster but more likely to add a misread.
- **New-card motion sensitivity:** raise it if new cards aren't being noticed. Lower it if
  the same card gets counted twice when nothing moved.
- **Codes not in card list:** "Add" will also add well-formed codes it doesn't recognise,
  for example cards from a set newer than the card list. These are flagged in the list.

## 5. Binders

Sort cards into binders before you import, for example **Bulk**, **Toploaders**, and
**Double-sleeved**. riftbound.gg also has binders, so you can import each one separately.

- **Into** (next to Foil batch) picks the binder new cards go into.
- After a card is added, the binder pill next to its tags moves **that copy** somewhere else.
  For example, when a card gets the gold "set it aside" tag, tap the pill and pick Toploaders.
- Each row in the list has a binder menu that moves every copy in that row.
- The menu above the list shows one binder or all of them.
- **Export** (above the export buttons) picks which binder the CSV and text list cover.
  To import: make the same binders on riftbound.gg, switch to one, and import its CSV.
  Repeat for each binder.
- **Binders** section: add, rename, or delete binders. **Rename** turns the row into a text box: type the new
  name and tap **Save**. **Delete** asks for confirmation first and lets you pick which binder its cards move to.

## 6. Where your data is kept, and backups

- Your list, binders, settings, and code box are saved **only on this phone**, in the browser's storage for
  this page. Nothing is uploaded. Closing the page or restarting the phone doesn't lose it.
- **It isn't permanent.** Clearing Safari's website data deletes it. Safari can also delete storage for sites
  you haven't used for a while, and the Home Screen app and a Safari tab each keep their **own separate copy**.
  Pick one and stick with it.
- **Back up** (near the export buttons) saves everything to a `.json` file. Save it to Files or AirDrop it
  to your Mac. **Restore** loads a backup and replaces the current list (it asks first).
- **Reset list** (the last button under the export buttons) clears the list for a new session. It asks
  first and says whether the list is saved: exported, backed up, changed since the last export, or not
  saved at all. Your settings stay.
- The CSVs you import into riftbound.gg are the long-term record. Once a binder is imported, the phone copy
  doesn't matter.

## 7. Junk, meta, and banned labels

Each card gets a label in the read panel and in the list:

- **Meta · 15%:** played in at least 10% of recent tournament decks.
- **Playable · 3%:** played in 1–10% (this set's window or the one before).
- **Junk · 0.4%:** under 1% in both the current set's window and the one before, and worth less
  than your "set it aside" amount ($20 by default).
- **Junk · banned:** on the official Standard Constructed ban list (15 cards and 7 battlefields,
  updated November 23, 2026). Banned cards are still fine at home, and in an unchanged
  precon at casual events.
- **Valuable cards always show whether they're meta:** for example **Meta · 22% · valuable**,
  **Playable · 3% · valuable**, **Not meta · 0.2% · valuable, not junk**, or
  **Banned · valuable, not junk**. **Expensive cards are never junk.**
- **Rune**, **Token**: never junk.
- **New set, not enough data:** a set too new for the play rates to mean anything yet.

The filter buttons above the list (**All / Junk / Keep**) show only junk or only keepers, with counts.
You can change both cutoffs in Settings.

**Where play rates come from:** BoundRift's free public card stats (boundrift.com), which count the
share of tournament decklists that run each card. They count the main deck, champion,
battlefields, and runes, but not sideboards, so a sideboard-only card can look like junk. All printings
of a card share one rate.

BoundRift doesn't let other websites read its data, so the app can't download it by itself. Instead,
the app comes with a copy (`usage.json`) and uses that automatically. On GitHub Pages it refreshes
every Monday (section 1); on Netlify it stays as of November 27, 2026. The
"Play rates" line says which copy it's using.

**Two windows:** the app reads the current set's window (Radiance: decks played since Radiance came
out, using cards from every set) and the one before it (Vendetta). The current window decides
**Meta**. A card that's played in either window counts as **Playable**, so a card isn't called junk
just because Radiance's data is still thin. Older windows are formats nobody plays anymore, so the
app ignores them.

**To refresh the numbers yourself** (optional; meta shifts slowly between sets):
1. In Safari, open `https://boundrift.com/api/stats/cards` and
   `https://boundrift.com/api/stats/cards?set=Vendetta`.
2. On each, tap Share → Save to Files.
3. Tap **Load file** in the app and pick both files.

When a new set comes out, use its name in place of `Vendetta` for the older window.
The banned list is built into the app, so it needs an update when Riot changes it.

## 8. Export to riftbound.gg

Tap **Share CSV** and save the file to Files or AirDrop it to your Mac. Then import it in
riftbound.gg's collection page, into your main collection (separate binders there aren't needed;
the box sorter on your computer keeps track of which physical box each card is in, see section 9). **Copy text list** gives the `3 Name (ID)` format instead.
riftbound.gg drops foil counts from text imports, so use the CSV when you have foils.

The CSV uses riftbound.gg-style IDs: `OGN-247`, alt art `OGN-030a`, signature
`OGN-299-STAR`, runes `RAD-R01`, specials `RAD-SP4`. I worked these out from
riftbound.gg's collection page and a developer's notes on its importer. riftbound.gg
hasn't published the format. Test with a few cards before scanning everything. If some
cards don't match, the importer lists them so you can fix them by hand.

## 9. Sort and store on a computer (box sorter)

Open `https://airehtuele-txt.github.io/rift-scanner/sort.html` on your computer (written with
Firefox in mind; any browser works). It has two tabs: **Sort a session** and **Collection**.

### Sort a session

1. Get cards into the session either way (or both):
   - **From the phone:** in the app, tap **Share CSV** (AirDrop it
     to your Mac) or **Download CSV**, then **Load files** (or drag the file onto the page). The
     **Back up** file works too. Several files are added together.
   - **Quick entry:** type cards on the computer; everything works from a numpad. Pick the set with
     the set buttons (**/1 OGN**, **/2 OGS**, **/3 SFD**, **/4 UNL**, **/5 VEN**, **/6 RAD**; the lit one is
     the set you're typing in) or type `/3` and Enter, then type the number.
     - **Autofill, like the phone:** as you type, every card with that number shows as a button
       (normal, alt art, signed, rune, token, other versions, with price). Click one to add exactly
       that card. When you've typed 3 digits and only one card has that number, it's added straight
       away with no Enter (turn this off with **Add at 3 digits**). If there's an alt art too (`030`
       and `030a`), it waits: press Enter for the plain one, or type `30.` for the alt art.
     - `247` = card 247 of the chosen set · `+247` = foil (type the `+` first so it's added as foil)
     - Right after a card: `+` Enter makes it foil, `*3` Enter makes it three copies. (`247*3` and
       `247+` still work with Enter when **Add at 3 digits** is off.)
     - `30.` = alt art (030a) · `307/` = signed · `/6` = switch to set 6 · `-` = undo the last card ·
       Enter on an empty box adds one more of the last card (an Enter pressed within about a second of
       an automatic add is ignored, so a habit Enter doesn't add a second copy)
     - **Runes:** `r3` or `r03` in the set (`sfd-r03` from anywhere); the buttons show the plain rune
       and its Showcase versions (a, b, c). Origins runes are ordinary numbers (Fury 7, Calm 42, Mind 89,
       Body 126, Chaos 166, Order 214).
     - Keyboard forms work too: `247f`, `247x3`, `7a`, `307s`, `t1` / `r1` / `sp1` (token, rune,
       special), `sfd` (switch set), `sfd216` (a card from another set without switching). You can also
       put several cards on one line with spaces between them (`44 45 46`) and press Enter once.
     - **All foil** makes every card typed foil (foil-only and normal-only cards are always right).
     - Each card shows its picture, the pile it goes in, and the box (for example **META → Meta 2**),
       with the same sounds as the phone. A wrong number shows "Not found" with a low tone and leaves
       the text selected so you can fix it. **Undo last** takes the last entry back out.
2. The page sorts every copy:
   - **Misc:** every rune, token, and battlefield. Tokens go in a penny sleeve, Showcase runes are
     double-sleeved, and basic runes stay loose. A battlefield worth $20 or more goes to Toploaders
     instead (for example the Packed Amphitheater Showcase, RAD-184), and a banned battlefield goes to Junk.
   - **Meta:** played in at least 1% of tournament decks (Radiance or Vendetta), or from a set too new
     to have data. Every copy goes here by default (it's your trade box). If you set a copy limit, foil
     copies are kept first, then the cheapest printings; a copy over the limit goes to Toploaders if
     it's worth $20 or more, otherwise to Junk.
   - **Toploaders:** any other card worth $20 or more, and meta cards worth $50 or more (an expensive
     printing you'd rather not play with).
   - **Junk:** everything else, including every banned card (battlefields too) unless it's worth $20
     or more, in which case it goes to Toploaders.
   Each group is named after the box its cards go into (for example **Meta 2**). **How cards are
   sorted** opens the rules and the amounts ($20, $50, 1%, the copy limit).
3. Pull the cards. Tick them off as you go:
   - The checkbox pulls all copies in a row (or none).
   - Rows with several copies have a counter (**− 1/3 +**), so you can pull some copies and leave the
     rest. Clicking anywhere on the row adds one copy; after the last copy it goes back to none.
     A partly pulled row shows a dash in its checkbox and a green name.
   - Shift-click ticks every row between two clicks; **Tick all** does a whole group.
   - **Grid** shows each card as a big picture instead of a row; click a picture to pull a copy.
     **List** goes back. **Order** sorts by set and number, name, or price.
   - **Hide pulled** hides everything you've finished, so only what's left to find is on screen.
   - Fast mode (numpad): type a card number in the search box. It uses the same keys, set buttons, and
     autofill as Quick entry (the small set buttons next to the search box are the same setting):
     - As you type, the cards in this session with that number show as buttons with how many are
       pulled and where they go (**1/2 → Meta 1**). Click one to mark a copy of exactly that row.
     - 3 digits mark the card by themselves when only one card in the session has that number. Without
       `+` it takes a normal copy first, then a foil if no normal is left; `+247` marks the foil.
     - Right after: `+` Enter = that mark was the foil, `*3` Enter = mark three. `-` undoes the last
       tick, Enter on an empty box marks one more of the last card, `/6` switches set.
     - If the number isn't in this session for the picked set but is in exactly one other set in the
       session, it uses that. It tells you (with the low tone) when a card is already all pulled, stays
       in Junk, or isn't in the list. Several cards on one line work with Enter (`44 45 46`).
   - Words (no numbers) search card names: **Enter** marks one copy of the first match that's still to
     pull. Either way your text stays selected, so you can type the next card straight away.
   - Use the **Goes to** menu on any row to send a card to another pile (**undo change** puts it back).
   - Ticked cards turn grey and fade out so what's left stands out.
   - The bar with the search box stays at the top as you scroll. Under it is your last tick with an
     **Undo**; **Log** lists every tick this session, newest first, each with an **Undo**.
4. **riftbound.gg CSV** downloads every card in the session in one file, for your main collection
   on riftbound.gg (no binders needed there).
5. **Put away** records every copy in the box for its pile and starts an empty session. It tells you
   how many go into each box and warns if some cards to pull aren't ticked yet.

### Collection

- Every box, by kind: **Toploaders**, **Meta 1**, **Misc**, **Junk 1**. Each kind has **+ Next box**:
  it starts **Meta 2**, **Junk 2**, **Toploaders 2**, and so on, and from then on new cards of that kind
  go into the new box ("New cards go here"). Earlier boxes keep their cards.
- **Where is…**: type a name or ID to see every box that has it, with counts (normal and foil
  separately), for example "Thousand-Tailed Watcher ✦ — Meta 1 ×3, Junk 2 ×1".
- Click a box to open it: every card in it with counts and prices. **Rename** the box, **Put new …
  cards here** (go back to an older box), **− 1** removes a copy (sold, traded, lost), **Move to…**
  moves all copies of that card to another box, and **Delete empty box**.
- **Undo** (top of the tab; it says what it will undo) reverses the last change to your boxes: a put away
  (cards come back out, and back into the session if the session is empty), a **− 1**, a **Move to…**, a
  box check move, or a dissolved deck. It goes back up to 20 steps, one at a time. **− 1** has no
  confirmation; Undo is the safety net.
- **riftbound.gg CSV**: the **Whole collection** in one file, or only the **Last put away**. Try a
  small import first: if riftbound.gg adds to your counts, import each put away; if it replaces them,
  import the whole collection.
- **Where-everything-is CSV**: one line per box and card (Box, CardId, Name, Set, Foil, Copies, Price),
  for a spreadsheet.
- **Box check** (above the boxes): prices and play rates change, and cards get banned, so every card
  in a box is run through the sorter's rules again. Cards that now belong elsewhere are listed by the
  box they're in, with why: **Now played**, **Out of the meta**, **Banned**, **Price changed** (for
  example a Junk card that's now in 4.5% of decks → Meta 1). **Move** one, **Move them all** (into the
  newest box of each kind; **Undo** reverses it), **Keep here** (stop listing that card in
  that box), or **Print** a checklist. The Collection tab shows "· N to re-sort", and the page tells you
  once when new prices or play rates make cards move. Cards in decks aren't checked.
- **Saving:** the collection (boxes, decks, where every card is) is kept in the browser (it asks
  once to keep this site's storage). Firefox can't write to a folder on its own, so **Save to file**
  downloads one file, always named `rift-collection.json`. To keep it in your Riftbound folder: in
  Firefox go to **Settings → General → Files and Applications** and turn on **Always ask you where to
  save files**; the first time, pick the folder, and from then on the save window should open there
  for this page; choose **Replace**. The top right shows how many changes aren't saved yet, and
  closing or reloading the page with unsaved changes asks first. Exports (riftbound.gg CSVs, deck
  lists, missing lists) are separate dated files: save them in the `exports` folder.
  **Open file** loads a saved file back, for example after clearing Firefox's data or on another
  computer. It replaces what's in the browser (it asks first).

### Decks

A deck is a place in your collection, like a box: its cards are physically out of the boxes, so
**Where is…** shows the deck. **+ New deck** (under the boxes), then name it.

- **Adding cards**, in one of three modes:
  - **Pull from my boxes** (normal): the card moves out of its box into the deck. Order: the exact
    printing you typed, then Meta, Junk, Misc, Toploaders, normal before foil, cheapest first. Only if
    no box has one does it take it from another deck (it says which deck, and that deck shows it's short).
  - **New cards**: cards that were never put in a box (an opened precon): they're added to the
    collection, in the deck.
  - **List only**: just the list; each card shows where to pull it from.
  - In **Pull** and **New cards**, a card the list already asks for (and the deck doesn't have yet) fills
    that slot, main deck or sideboard, so a card you bought for a proxied slot replaces the proxy. The list
    only grows once every copy it asks for is in the deck.
- **Main deck / Sideboard** decides where typed and pasted cards go on the list (the cards themselves
  share the deck box). **→ Side** / **→ Main** on a row moves one between them.
- Ways in: the box (card numbers with the numpad keys and set buttons, autofill at 3 digits, or a
  name: suggestions show how many you own and where, click one to add it); **Paste a deck list**
  ("3 Cleave", "3x Cleave", "Cleave x3", "1 OGN-247", "3 Cleave (OGN) 4"; headers like "Runes:" are
  skipped and a "Sideboard" header puts what follows in the sideboard; lines it can't read stay in
  the box); **Load CSV** (riftbound.gg format); or **Pull into deck…** next to a card in **Where is…**.
- Each card: **have/need**, and **✓**, **Pull 2 · Meta 1**, **only in Zed deck**, or **Missing 1**.
  Buttons: **Pull**, **+ I have it** (a missing card you do have: add it as new), **Move 1…** (back to
  its box or into another deck), **−** / **+** (the list; extra copies go back to their box), **✕**.
- The list is by card name, so any printing counts (6 Calm Rune can be 3 Origins and 3 Vendetta). Each
  row says **Any of:** with every printing's code (hover for set, rarity, price), and **In it:** with the
  printings actually in the deck.
- **Missing cards**: what you'd have to get, priced at each card's cheapest printing (code, set,
  rarity, foil), with the line total and the other printings. Two sections: **Not in your collection**,
  and **Only in your other decks** (what it'd cost to buy instead of taking them), plus the grand total.
  **Print** makes a sheet. **Missing list CSV** uses the same cheapest printings. The **Buy** column
  says how many you still need, split into **main** and **sideboard** copies (e.g. "3 main" and
  "1 sideboard" = 4 to get); the deck fills its main deck first, so the copies you're missing count as
  sideboard first. **Total** is the price for all of them.
- **TCGplayer Mass Entry** (bottom of Missing cards): tick what to buy in the **Buy** column
  (main-deck and sideboard copies separately; cards you don't own start ticked, cards only in your
  other decks start unticked), or use **Sideboard: all / none**, **Other decks: all / none**, **Reset**.
  The box and "Selected: N cards · $X" update as you tick. **Copy selected** copies lines like
  `2 Ezreal, Prodigy (Alternate Art) [SFD]`. On TCGplayer: Buy → Mass
  Entry, paste, add to cart, then the Cart Optimizer. Names use TCGplayer's comma style; special
  printings (SP, signed, overnumbered) are swapped for the cheapest plain or alt-art printing because
  their TCGplayer names aren't known. Check the first paste: lines Mass Entry can't match are skipped.
- **Pick list by box**: everything still to pull, one section per box in card-number order, plus what
  you don't own; **Print** makes a checklist. Nothing moves until **Pull all**, which then lists
  "Get them from: Meta 1: …, Junk 1: …".
- **Undo** reverses the deck's last change. **riftbound.gg CSV** = the cards in the deck; **Missing list
  CSV** = what you don't own (a want list).
- **Take apart**: every card goes back to the box the sorter picks; the deck and its list stay.
- **Proxies** (stand-ins for cards you don't have yet): **Proxy the rest** proxies every copy on the list you can't pull
  from a box (cards you don't own, or that are only in another deck); **Proxy / Unproxy** on a row does one card. The deck
  counts them (`31 proxies`), its rows say `Proxy 2`, and **Missing** only counts slots with neither a real card nor a
  proxy. A deck never holds more real cards plus proxies than its list: when a real copy comes in (Pull from a box,
  **+ I have it**, **New cards**, or moved in on the phone) a proxy goes, and a purple **Take these proxies out** box
  names them (**Done** clears it). Pull and **Pull all** fill proxied slots from your **boxes only**, never from another
  deck, so building one deck never leaves another short. **Proxies (N)** lists the deck's proxies with prices, **Copy list**
  (deck format) and **Copy for TCGplayer**; **Proxy list** next to **+ New deck** does the same for every deck. Undo
  restores proxies with the cards. Buying: scan the real card (or put it in a box), then **Pull** in the deck.
- **Backers** (in each deck, next to **Proxies**): the real bulk card behind each proxy in its sleeve. A deck with more
  proxies than backers shows **Pull N from Junk**: the cards to take out of your Junk boxes, with picture, code, color
  (domain) and box (normal commons and uncommons worth $0.10 or less, no battlefields, runes or tokens, never a card on
  any deck list; banned ones first, cards no other deck uses first, whole stacks first). **I pulled them** moves them into
  the deck. They're marked as backers, so they don't count as deck cards (not on the list, not extra, not in the deck's
  CSV, never pulled into another deck), but **Where is…** shows them in the deck. There's no one-to-one match: when a real
  card replaces a proxy, take out the proxy and the backer behind it, then tap **→ Junk 1** on that backer. **Take apart**
  leaves the backers (the proxies stay); **Dissolve** sends them home with everything else; the deck's **Undo** reverses a pull.
- **Basic runes are one card** (v1.43): the plain Fury/Calm/Mind/Body/Chaos/Order Rune of every set (Common, normal finish)
  is filed under the Origins printing (OGN-007 … OGN-214) and shows as "basic rune, any set", so a box, a deck, Where is…
  and Pull count them together. Foil runes and Showcase runes (alt art a/b, promo c) stay as their own printings.
- **Shared backers** (v1.42): under Backers, **Share backers with** lists your other decks; tick the ones whose backers
  you keep in one pile. Their backers then show as one list (**Shared backers: Kai'Sa / Irelia / Evelynn**) in each of
  those decks, and **→ Junk 1** takes any card from it: the card you took out can be recorded under another deck of the
  group, and the counts stay right for each deck. Untick a deck to give it its own backers again (it keeps the ones
  recorded under it).
- **Remove list** (a deck with no cards in it, only a list): goes away at once, no questions;
  **Undo** on the Collection tab brings it back.
- **Dissolve…**: the deck goes away, two ways:
  - **Rescan with the scanner**: the deck leaves your collection right away. Scan its cards with the
    phone scanner (the pile cue tells you where each one goes), then **Load** the scanner's CSV on the
    Sort tab. The **rescan check** at the top shows "54 of 56 scanned", which cards weren't scanned yet
    (with **+** to add one you know you have, or **Add missing to session**), cards that scanned as
    another printing, and foil-switch differences. **Put away** as usual; it warns if cards from the
    deck still aren't scanned. **Put the deck back** cancels (the deck returns as it was).
  - **Put every card where it belongs**: each card moves to the box the sorter picks, and a
    **put-back list** (by box, in card-number order, **Print**able) shows where each one goes.
  - **Undo** on the Collection tab brings a dissolved deck back.

The sorter shows the same version number as the app next to its title (click it to reload). If the
site has a newer version than the page you have open, a gold **Reload for v…** button appears.

## 10. Deck check (v1.44)
Check what's physically in a deck against its list, on the phone or in the box sorter. Nothing in a check changes
your binders or the collection.
- **Pick the list:** a deck saved in your collection file (on the phone, open the file under My collection first), or
  paste a decklist ("3 Card Name", "Card Name x3", section headers like Main Deck: and Sideboard:).
- **Phone:** tap **Check a deck** (under My collection). While a check is on, a gold bar shows over the controls and
  every card you add (camera, keypad, by hand, photos) goes into the check instead of a binder; the read panel says
  "On the list 2/3", "Extra", or "Not on this list", with its own sound. Undo and +1 again work on the check.
  **Stop** ends it and cards go to binders again.
- **Box sorter:** Collection tab → **Deck check**, or **Check this deck** in an open deck. Type a code or a name and
  press Enter (a count works: "3 Defy"), or paste many at once, one per line or separated by commas.
- **The result:** missing cards, proxy slots (saved decks only: a slot short of real cards that the deck has a proxy
  for shows as "proxy", not missing; a scanned proxy counts as a copy), extras (more copies than the list, or not on it),
  and what was found. **Copy missing** puts it on the clipboard as text.
- Cards match by name, so any printing counts (every basic rune of one colour is one card). Copies fill the main deck
  first, then the sideboard. The matching lives in `deckcheck.js`, shared by both pages.

## Files

- `index.html`, `app.js`: the app.
- `sort.html`, `sort.js`: the box sorter and collection for a computer (section 9).
- `deckcheck.js`: deck check matching (list parsing, missing / proxy / extra), shared by the app and the sorter (section 10).
- `cards.json`: 1,408 printings (Origins, Proving Grounds, Spiritforged, Unleashed,
  Vendetta, Radiance), from Riot's public card gallery via
  github.com/Dystorted888/riftbound-card-data, snapshot of 2026-10-26. The 77 battlefield
  printings are marked `"t":"B"` (from the same data's card type).
- `usage.json`: BoundRift play rates for the current set window and the one before (first copy taken
  2026-11-27; on GitHub it refreshes every Monday).
- `version.json`: the version number the app compares itself against to offer an update.
- `manifest.webmanifest`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`: the Home Screen name and icon.
- `tools/update.yml`: the GitHub workflow (goes at `.github/workflows/update.yml`, see section 1).
- `tools/update_usage.py`: the script the workflow runs to download play rates.
- `tess/`: the Tesseract.js 6.0.1 text reader (Apache-2.0 license, included), plus English data.
