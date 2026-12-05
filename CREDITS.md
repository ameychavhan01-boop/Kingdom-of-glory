# Credits

**Kingdom of Glory** — a free medieval kingdom-builder and war game.

## Art
Every picture in the game (buildings, castle, trees, villagers, soldiers, animals, the world map, icons)
is **drawn in code** by the files in [`src/art/`](src/art/). No outside image packs are used, so the
game works fully offline and has no licence restrictions.

The art lives in one folder on purpose: to swap in an image pack later (for example free CC0 packs from
[Kenney.nl](https://kenney.nl) or [OpenGameArt.org](https://opengameart.org)), replace the drawing
functions in `src/art/` with image drawing — the rest of the game does not need to change.

## Music & sound
All music (lute, recorder, drums, horns) and sound effects (coins, building, swords, birds, the river,
crickets, the rooster at dawn) are **synthesised live** with the Web Audio API in
[`src/core/audio.js`](src/core/audio.js). No sound files are used.

## Fonts
The game uses fonts already built into the iPad (Avenir Next, Baskerville, Georgia).

## Code
Plain JavaScript and HTML5 Canvas. King View (3D) uses **Three.js** r170 (MIT licence, © three.js authors),
included in `src/lib/` with its licence in `src/lib/THREE-LICENSE.txt`.
