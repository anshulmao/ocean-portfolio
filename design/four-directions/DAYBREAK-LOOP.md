# Daybreak's changing waterline

Run `npm run build` and open `/` on the built site.
The second hero action, **Dive the reef portfolio**, opens the playable Ocean at `/ocean.html` on the same origin. The first action jumps to Projects.

## Surface

Both skies retain their original full-resolution sky and island. Below the
waterline, moving wave crests are projected onto a receding plane. Surface
slopes carry light across the same crests, while overlapping directional
texture samples advect the water without a visible loop seam. A wide,
premultiplied-alpha feather keeps the far shoreline and water transition
registered to the underlying poster at all viewport shapes, without a bright
line at the canvas boundary. The 2D fallback uses the same shoreline fade. The GPU paints
one quad at up to 30 fps and at most 0.88 megapixels, with no new media or
requests. If WebGL is unavailable or its context is lost, a smaller 2D
renderer shifts water bands at up to 24 fps. If neither canvas works, the
intact poster and a subdued CSS reflection remain. Animation suspends offscreen,
in hidden tabs, below the surface, or with reduced motion or Save-Data.
No video downloads or media autoplay permissions are required.

A small group of gliding fish is a separate sighting after 32–74 seconds of
visible daytime, then after 63–123 seconds. The up-to-four silhouettes vary
course, direction, height, and timing. Their clock stops when the surface
animation suspends, or on Night.
For reviewers, `?sighting=preview` asks for one early Day sighting; the normal
route still uses the rare timing.

## Descent

Native scroll moves the same horizon up and out of a pinned view. A matching
wavy mask and highlight form the lens crossing; the shallow water, reef, and
shaft light translate at different rates into the opening section. The reef
still is from the actual playable world, adjusted for a static background.
The transition is scrubbed by scroll and reverses along the same path. The “Scroll down” cue gently brightens on a ten-second cycle. It reveals on keyboard focus and, only when activated, follows the same descent to About; user scroll input cancels the guided movement. Cached camera dimensions, fewer mask points, lighter refraction, and suspended surface drawing reduce the work during the descent.
Reduced motion, Save-Data, or no JavaScript use the still hero and short static
waterline without expanding the scroll sequence.

After the dive, the page reads About, Projects, Experience, Contact, and FAQ. Experience has a dark blue, vertical, proportional timeline with a moving progress dot. Bookshelf has its own canonical route at `/bookshelf/`, linked from navigation and the hobbies FAQ. It presents five completed books and three currently reading, with edition-inspired palettes, selectable spines, a larger book preview, keyboard browsing, and optional sound. The FAQ uses the shadcn New York accordion layout with native expandable details. Day uses a
lighter sea-glass version of the underwater palette below the waterline; Night
retains its original palette. Contact keeps labeled links for LinkedIn, GitHub,
and email, plus the site’s same-origin PDF as a separate download. The LinkedIn
and GitHub marks are adapted from [Bootstrap Icons](https://icons.getbootstrap.com/)
([MIT license](https://github.com/twbs/icons/blob/v1.13.1/LICENSE),
copyright 2019–2024 The Bootstrap Authors).

`npm run test:daybreak` runs against `dist` and covers continuously advancing motion for
each sky, a deterministic sighting preview, desktop and phone forward/reverse
motion, six widths and cases, automatic 2D fallback without WebGL, Save-Data,
offscreen suspension, reduced motion, no JavaScript,
the same-origin Ocean link, accessible contact labels, and actual PDF download. Set `DAYBREAK_CAMERA_SHOTS`
to an output directory to save the desktop and phone scroll poses.

The hero chromatic treatment is a static adaptation of the free [Hyperiux Vault chromatic-text effect](https://github.com/Hyperiux-Immersion-Labs/hyperiux-components/tree/main/registry/effects/text/chromatic-text). Its three layers respond to scroll velocity, using black foreground text with sunset-colored layers during Day and turquoise hues at Night.

All six project detail pages use the shared Daybreak navigation, sea-glass and Night palettes, project accent colors, and the Manrope reading layout. The Day/Night preference is carried between the home, project, and utility pages in the current tab. The privacy and not-found documents use the same static chrome. Case-study narratives, evidence, links, and analytics hooks stay intact.
