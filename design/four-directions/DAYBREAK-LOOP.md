# Daybreak's changing waterline

Run `npm run build` and open `/design-lab/daybreak/` on the built site.
This draft includes Daybreak and its six cases only. Dive in opens `/ocean.html`
on the same origin. The other design concepts, default page, and sitemap are not changed.

## Surface

Day uses a fresh render of the actual surface view at dawn, with the diver and
surface wildlife hidden for the static site's footage. The moving plate keeps the
procedural waves and reflection. With the same camera angle held, we sampled 70
frames at 13 fps, retained frames 11–58, and blended the last 11 into the first
11 before wrapping back to frame 11. H.264 and VP9 share the same edit. Night
keeps its existing footage and files.

Slow cloud shade and warm glints have independent periods. A small group of
gliding fish is a separate layered sighting after 32–74 seconds of visible
daytime, then after 63–123 seconds. The up-to-four silhouettes vary course,
direction, height, and timing. Those clocks stop out of view, on Night,
with a hidden tab, or when the camera has crossed below the surface. No animal pass is baked into the Day video.
For reviewers, `?sighting=preview` asks for one early Day sighting; the normal
route still uses the rare timing.

## Descent

Native scroll moves the same horizon up and out of a pinned view. A matching
wavy mask and highlight form the lens crossing; the shallow water, reef, and
shaft light translate at different rates into the opening section. The reef
still is from the actual playable world, adjusted for a static background.
The transition is purely scrubbed by scroll and reverses along the same path.
Reduced motion, Save-Data, or no JavaScript use the still hero and short static
waterline without expanding the scroll sequence.

After the dive, the page reads About, Projects, Experience, Contact. Day uses a
lighter sea-glass version of the underwater palette below the waterline; Night
retains its original palette. Contact keeps labeled links for LinkedIn, GitHub,
and email, plus the site’s same-origin PDF as a separate download. The LinkedIn
and GitHub marks are adapted from [Bootstrap Icons](https://icons.getbootstrap.com/)
([MIT license](https://github.com/twbs/icons/blob/v1.13.1/LICENSE),
copyright 2019–2024 The Bootstrap Authors).

`npm run test:daybreak` runs against `dist` and covers two natural wraps for
each sky, a deterministic sighting preview, desktop and phone forward/reverse
motion, six widths and cases, offscreen suspension, reduced motion, no JavaScript,
the same-origin Ocean link, accessible contact labels, and actual PDF download. Set `DAYBREAK_CAMERA_SHOTS`
to an output directory to save the desktop and phone scroll poses.
