# One interface for both halves

The reading site (`/`) and the ocean (`/ocean.html`) are one product. They share a skeleton: one typeface, one set of
measures, one section bar, the same names for the same things. That is `ocean-refined/portfolio-ui.css`, and both load it.

They differ in one thing, on purpose: the finish. The reading pages wear a quiet brushed finish. Inside the 3D world the
interface is made of the world. That is `ocean-refined/world-ui.css`, which only the ocean loads and which gives the
shared roles their value there. No other sheet defines a colour, a typeface or a button.

## What the shared sheet owns

| Role | Use |
| --- | --- |
| `--ui-font` | Manrope, the only typeface. One 24 KB file, shared by both halves. Numbers that change use tabular figures. |
| `--ui-title` + `--ui-title-tracking` | Headlines. `--ui-strong` for controls and labels, `--ui-text` for running text. |
| `--ui-page`, `--ui-ground`, `--ui-surface`, `--ui-raised` | The page, then panels on it, from back to front. |
| `--ui-ink`, `--ui-secondary`, `--ui-muted`, `--ui-accent` | Text on those. They turn over at night. Never use one as a background. |
| `--ui-deep`, `--ui-deep-raised`, `--ui-deep-line`, `--ui-foam`, `--ui-foam-muted` | Panels over deep water and the text on them. The same by day and by night. |
| `--ui-control*` | An ordinary button. |
| `--ui-primary*` | The one action a view is for. One per view. |
| `--ui-focus` | Focus ring, 2 px, visible on every control. |
| `--ui-pill`, `--ui-radius` (10 px), `--ui-sheet` (16 px) | Controls; tiles and inputs; cards and panels. No other radii. |
| `--ui-fast`, `--ui-normal`, `--ui-slow`, `--ui-ease`, `--ui-spring` | Feedback, arrivals, and the few things that travel. |
| `--ui-bar-top`, `--ui-bar-end` | Where the section bar starts and ends. Place whatever comes under it from the second. |

Night is `html[data-theme="night"]` in the ocean and `body[data-daybreak-sky="night"]` on the reading pages. Inside a
`.ui-deep` panel the controls always wear their night finish.

A button is written once per sheet, from roles:

    border:1px solid var(--ui-control-edge);border-radius:var(--ui-pill);
    color:var(--ui-control-ink);background:var(--ui-control) var(--ui-control-base);
    box-shadow:inset 0 1px 0 var(--ui-control-halo),0 2px 5px var(--ui-control-drop);

## In the world

**Everything on screen is something the diver would have with them.** The colours are the models' own.

| Where | Material | Shape | From the scene |
| --- | --- | --- | --- |
| At the surface and ashore, by day | Sailcloth: warm canvas, indigo ink, a red mark | Round ends | The boat's sail and its red band, the wetsuit's indigo |
| The same places at night | The same cloth by lantern light | Round ends | The jetty's lanterns, the camp fire |
| Under water | Dark glass the reef shows through, foam-white lettering, sea-glass for what is live | Square-cornered keys | The wetsuit, its sea-glass panels, a dive computer |

The parts, all in `world-ui.css`, shown over real scenes in `design/world-ui/index.html`:

- `.w-btn`: anything that can be pressed. `.w-go` is the one action a view is for. `.w-round` holds only an icon and needs
  a name for screen readers.
- `.w-tag`: the thing you can do here, on a line to the thing itself. It says the verb, then the object: *Pick up, Sun
  shell*. One at a time. On touch the tag only names the object, and the verb is on the button under the thumb.
- `.w-note`: one line that comes and goes. What just happened, or what is near. Never two at once, never over a tag.
- `.w-card` with `.w-rows`: a menu, a journal, settings. Rows ruled by hairlines; no boxes inside the box.
- `.w-read`: an instrument. A number, its unit, one quiet word. Read, never pressed.
- `.w-thumb`, `.w-stick`: touch. A stick on the left. On the right, one large button that says what it does, and at most
  three small ones round it.

What keeps it quiet:

- **The scene is the picture.** With nothing to do, a view shows two round buttons and nothing else.
- **A control is on screen when it can do something here and now**, and leaves when it cannot. No disabled buttons, no dock
  of everything. The rest is one tap away in the menu.
- **No control starts something the visitor did not ask for.** Pressing nothing in particular does nothing.
- A key letter is drawn as a key only on the tag. In a row or on a button it is a quiet letter at the end.
- No outlines in glowing colours, no scan lines, no tracked capitals, no readouts nobody needs, no text shadows.

Decisions that stand under water, from the guided dive's own specification (`release/guided-dive/SPEC.md`): one row of tools
at the bottom left under the depth reading; the guide's card is glass with square-cornered keys; a site's own card is the only
thing that names it; the welcome is quiet; the diver's card carries the light and dark switch.

## The section bar

`.site-bar` is the same element on every page: About, Projects, Experience, Contact, in the order the home page reads, in
one centred row. No name in it: the headline introduces the person. Its last place is for one control, day and night on the
reading pages and settings in the ocean. Wider screens add Bookshelf; on phones that lives in the footer. On the home page
a bead marks the section being read. Under water the sections leave and only the settings button stays; ashore the whole bar
gives way to the island's own controls.

## Rules

- Text over the moving scene sits on a panel or on the hero's wash, at 4.5:1 or better.
- Targets are 44 px, and never under 40 px. Position with the layout zones in `tokens.css`, not with new numbers.
- Sentence case. Plain verbs. The same thing has the same name in both halves.
- Motion shows where something came from or that it was pressed. With reduced motion, nothing travels.

## Checks

`npm run test:ui` compares the bar's sections, place, size and lettering in the two halves and fails when they differ; it also
fails when the world's bar is not made of the world's material. It covers contrast, no-JavaScript reading, dialogs and keyboard dismissal at four sizes. `npm run test:daybreak` covers the bar's
contents, centring, target sizes and section mark. `npm run test:layout` covers overlap and touch targets in the ocean.
