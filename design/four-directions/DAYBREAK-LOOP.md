# Daybreak continuous water

Run `npm run build` and open `/design-lab/daybreak/` on the built site.
This draft includes Daybreak and its six cases only, not the design chooser or the other concept pages.
Dive in links to `/ocean.html` on the same origin.

The Day and Night clips derive from the static Daybreak source at
`1c479701ce9d9898cda8e354f171de89add64131`. For each 60-frame source at
13 fps, keep frames 10–49, blend the final ten frames into the first ten,
then wrap back to frame 10. Both the H.264 and VP9 exports use the same 50-frame
edit. The change is baked into the files, not a flash, JS restart, or another
video element on loop boundaries.

The in-view background starts by default. The lower-right motion control pauses
or resumes it without restarting; the inactive sky and offscreen/hidden page
do not keep playing. Reduced motion and Save-Data leave a still image with a
working Day/Night switch. The case study entrance motion is unchanged.

`npm run test:daybreak` runs against `dist` and checks two natural wraps of each
sky, controls, offscreen suspension, reduced motion, six viewport widths, and
the case links. CI includes it in the browser smoke job.
