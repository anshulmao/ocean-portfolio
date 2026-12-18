# Palm Island beach break

## Try it

1. Open the ocean and choose **Visit shore → Palm Island**.
2. Choose **Volleyball** (V), or select the court in the island journal. Walking to the court is cancellable by steering.
3. **Space / Serve** starts a rally. **A/D / left-right arrows**, or the two touch buttons, move along your half. Get under a descending ball to bump it automatically.
4. **Space / Jump** jumps. Contact in the air sends a faster spike. Move left at contact to aim short, right to aim deep.
5. The local monkey opponent reacts and moves; it cannot teleport. Points are awarded on a landing or an out-of-bounds ball. First to 7, win by 2, capped at 11. The winner serves next; the monkey serves after a short pause.
6. Pause/resume or start a new match with the labelled controls. **Escape / Leave court** restores shore walking. Nothing interrupts a guided dive or normal exploration.

This is a side-on arcade mini-game, not a full volleyball rules simulation. No account, multiplayer service, external models or new network requests are needed. Match state resets on leaving. Reduced motion removes decorative limb/ball rotation and camera bob; ball travel and manual movement remain because they are gameplay. The camera never orbits. Switching tabs pauses the match.

## Camp placement and fire

- While the hologram is active, left-click empty scene space to rotate left, right-click to rotate right. **Z/X** and the rotation buttons remain available; arrows/WASD or nudge buttons move it. **F / Place** confirms.
- **Find best spot** searches the nearby clearing, applying the same whole-footprint tide, slope, path, vegetation, court, gear and find checks as manual placement. It only previews a valid result. If none exists, it leaves your current preview alone and explains the failure.
- Lighting a campfire keeps it visibly lit when you leave the camp, sail/swim, or revisit the shore. Extinguish it explicitly or pack up. Camps, like the rest of the shore session, reset on page reload.
- Camps have their own scene group, separate from hidden shore collectibles. Distant fires retain their last visible pose without per-frame flame animation; no extra render loop is created.

## Verification

- `npm run test:unit` includes pure physics/scoring, a simulated rally-driven winning match, court ground and bounded camp-search cases.
- `npm run test:beach -- URL` exercises keyboard and real emulated touch input, scoring/pause/restart/exit, six viewport sizes, mouse rotation, invalid-site recovery and fire leave/return/extinguish/pack.
- Existing `newqa/island-camp.mjs` and `newqa/island-boat-desktop.mjs` cover gear, walking, photography, surface swim and sailing.
- Browser checks use Chromium/SwiftShader and emulated viewports. They are not physical-device frame-rate or touch-hardware certification.
