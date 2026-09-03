# 06 — Open questions

None of these is a blocker. Each states a default to build today; a maintainer answer can change it
later without invalidating the milestone it belongs to.

---

### Q1 — Is Brood War a per-game mode the UI ever has to switch at runtime?

`ruleset.broodWar` arrives on the view and never changes for the life of a game. **Default:** treat
it as fixed at seed time — construct the `CatalogIndex` once per game with the flag, as M1 does, and
do not build a re-index path. If a future variant makes it mutable, the constructor argument is
already the seam.

---

### Q2 — Should base-ruleset surfaces show Brood War components greyed out, or hide them?

**Default: hide.** `CatalogIndex.isAvailable` returns `false` and the component is not rostered at
all. Showing a component the engine will refuse with `ComponentNotAvailableUnderRuleset` is an
affordance that lies. If a maintainer wants "here is what Brood War adds" as a teaching aid, that is
a catalog *browser* feature, not a live-game one.

---

### Q3 — Do the two factions of a race share one Brood War combat-card ordinal table?

They do for the base game's 18 designs (`cardArtManifest.ts` records the verification). For Brood
War the per-faction counts differ *by race pair* — Raynor/Mengsk 5+2, Kerrigan/Overmind 7+0,
Tassadar/Aldaris 4+1 — which is consistent with the sharing still holding **within** a race pair.

**Default:** assume it still holds within a race pair, and verify it on the first pair you map
before reusing the table for the other two. Closed by measurement, not by ruling.

---

### Q4 — What do the two Brood War "station" tiles look like as map geometry?

`avernus_station`, `erebus_station` and `gehenna_station` are named as stations rather than planets.
Whether they share the ordinary planet area topology is unknown from the catalog alone — the exported
`areas` array will say how many areas and what limits, but not what the tile looks like.

**Default:** read the scans in `assets/!New/Planets/BW/` and the exported `areas` before authoring
any `PLANET_MANIFEST` entry. Do not extrapolate one station's geometry from another's.

---

### Q5 — Where do card-held units live on screen?

[`03`](./03-new-surfaces.md) §6. They have no board position at all.

**Default:** a slot on the Leadership card row M2 builds — the card is what holds them, so the card
is where they belong. The alternative (an off-board tray beside the map) is a second surface for the
same thing and would need its own answer to "which card is this unit on".

---

### Q6 — Should the live game-over screen show the victory explanation?

[`03`](./03-new-surfaces.md) §10. The data is there and `sc-console` already renders it.

**Default:** yes, and fold it into whichever milestone next touches that screen rather than giving it
one of its own. It is a few lines, and it is strictly more honest than the bare victory kind the
screen shows now.
