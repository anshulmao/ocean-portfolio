# Portfolio interface review

Compare the default midnight portfolio at `/` with the charcoal index at `/folio.html`. Both work without the 3D runtime. The index and its case pages are excluded from indexing and use the main portfolio URLs as canonical destinations.

## Reading and navigation

| Area | Finding and change | Coverage |
| --- | --- | --- |
| Home | The gauge competed with project results. Two outcomes now share one panel beside the ocean preview. | Check the headline and both outcomes at 320, 390, 768 and 1440 px. |
| Navigation | Hash-only selection could lag behind the page. The active link follows the visible section and exposes aria-current. | Scroll from Projects to Contact without changing the hash. |
| Projects | Two featured cards followed by a three-column grid left an orphan. The six projects now form three pairs on desktop. | Open all six case pages and check 320 px overflow. |
| Alternate design | Compare a pinned author introduction and expandable project index. The first result loads eagerly. | Use Tab and Enter without scripts. Open a project and follow All projects back to the index. |
| Experience and contact | The career track had 16 px targets and the contact heading wrapped over five lines. Increase the track height and shorten the invitation. | Check the timeline, role anchors, resume downloads and contact links. |
| Utility pages | The missing-page ocean link pointed at the reading page. Both recovery routes now have distinct links. | Check privacy and 404 at 320 px. |

## Ocean interface

| Area | Finding and change | Coverage |
| --- | --- | --- |
| Surface | Later island rules overrode the primary controls. Keep one owner for their finish. | Inspect the day surface, compact action picker, menu and direct reading link. |
| Settings and input | Selection was hard to distinguish from the base fill. Use blue selection, differentiated time icons, key focus and short disclosure transitions. | Check settings open, expanded state and Escape. |
| Planner | The habitat strip widened the mobile grid enough to displace the chart. Constrain the chart and let the strip scroll inside it. | Assert horizontal chart bounds on phone. |
| Archive, logs and profile | Refine the tabs, card edges and depth hierarchy. Keep icons with labels and values aligned on the right. | Exercise archive sections, a project, simulated dive recap, log and profile at four viewport sizes. |
| Guided controls and HUD | Give actions a dark contrast layer and preserve the geometry of the gauges, alerts, markers and touch inputs. | Inspect focus, hover, pressed, selected and disabled styles. Keep the renderer and simulation unchanged. |

Run `npm run test:build`, then `npm run test:ui` and `npm run test:editorial`. Browser captures are local under `.taste-skill/ui-review`. The UI suite uses simulated dive data. It does not certify every live dive outcome, device, controller or third-party destination.
