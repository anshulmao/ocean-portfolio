# Daybreak's changing waterline

Run `npm run build` and open `/` on the built site.
Dive in opens the playable Ocean at `/ocean.html` on the same origin.

## Surface

Both skies use their original Ocean stills and a continuously advancing,
textured surface. Overlapping directional samples blend as the wave and cloud
offsets wrap, preserving the original water texture without a secondary ripple pattern. Day also
has a subtle variation in the sunlight. The effect draws at up to 30 fps and
is suspended as the visitor starts descending, offscreen, in hidden tabs, or
when reduced motion or Save-Data is enabled. If WebGL is unavailable or its
context is lost, a lighter 2D renderer moves the water using the same image.
Both renderers start automatically when the surface is visible; no video or
media autoplay permission is required. The still is retained if neither is available.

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
The transition is scrubbed by scroll and reverses along the same path. Cached camera dimensions, fewer mask points, lighter refraction, and suspended surface drawing reduce the work during the descent.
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
