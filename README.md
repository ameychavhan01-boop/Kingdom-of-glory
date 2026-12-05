# 👑 Kingdom of Glory

A free medieval kingdom-builder and war game for the iPad (works in any modern browser).
Grow a happy village, look after its families, and defend your realm against three rival kings and
forest bandits. No ads, no payments, works offline.

**Play:** https://ameychavhan01-boop.github.io/Kingdom-of-glory/

## Add it to your iPad Home Screen
1. Open the link above in **Safari** on your iPad.
2. Tap the **Share** button (the square with an arrow pointing up).
3. Tap **Add to Home Screen**, then **Add**.
4. Open *Kingdom of Glory* from your Home Screen — it runs full screen and works without internet.

## What's inside
- **Village** — isometric medieval village: castle on the hill, cottages along dirt paths, a river with a
  bridge and fishing boats, farms with animals, market square with a well, windmill, water mill, blacksmith.
- **People** — families with names, ages, jobs and happiness. Real-time life cycle (each stage ≈ 3 months):
  babies are born, children grow up, couples marry, elders pass away. Time keeps passing while the game is closed.
- **Economy** — Gold, Food, Wood, Stone, Iron; instant building and upgrades; taxes and festivals.
- **Day & night** — a day lasts 20 minutes; tap Sleep for a 5-second night scene and a new dawn.
- **World map** — three rival kingdoms (run by the computer) and bandit camps; live marching armies.
- **Attack enemy towns** — Clash-of-Clans-style raids on 8 different towns (Easy → Very Hard): drop troops,
  the King and commanders around the edge; walls, archer towers, catapult towers, guards and Fire Dragons
  defend. Earn 1–3 stars and loot; 3 stars lets you conquer a town or spare its ruler.
- **Edit your village** — ✏️ Edit mode: drag any building or tree, draw roads with your finger, erase roads.
  Press-and-hold also drags a building anytime.
- **King View (3D)** — tap the castle → 👑 King View to walk through your village as the King in 3D
  (behind-the-King camera, joystick + drag to look, jump, sword). Real-time sky with sunset, night, stars and
  glowing windows. High / Smooth quality switch. Uses Three.js (MIT, included in `src/lib`).
- **Army** — Swordsmen, Archers, Knights, Catapults; 10 named commanders (they never die).
- **Living land** — the village sits in wide meadows and forests (no more floating island). Tap a tree to chop it
  for wood; stumps sprout again, saplings grow, and new trees appear by themselves.
- **Mount Emberfang** — a lava volcano on the right with a dragon treasure cave. Tap it to march there with the
  King and your army; three Fire Dragons attack. Kill them all to win a huge treasure (one time only).
- **Battles** — watch on the map or fight on the battlefield as the King with your own sword.
  Defeat a rival king, then choose to take his kingdom or spare him and take his treasure.

## For developers
- Plain ES modules + Canvas 2D, no build step. Open `index.html` through any static web server.
- `src/core` (state, save, input, audio, config) · `src/art` (all drawing) · `src/village` ·
  `src/world` · `src/battle` · `src/ui`.
- Save data is one JSON object in `localStorage` (`kingdom_of_glory_save_v1`), backed up in IndexedDB.
- After changing files run `node tools/build-sw.mjs` to refresh the offline file list in `sw.js`.
- Publishing: GitHub Pages serves this branch directly (Settings → Pages → Deploy from a branch).
