// A soft portrait fill, not a scene light. Only the diver's own materials read this color.
const smooth = (start, end, value) => {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
};

export function surfaceDiverLighting(cameraToLightAlignment, night, immersion, color) {
  const back = 1 - smooth(-.77, .24, cameraToLightAlignment);
  const dark = smooth(0, 1, night);
  const surface = 1 - smooth(.08, .55, immersion);
  const level = surface * (.12 + .41 * back * (1 - .45 * dark) + .2 * dark);
  color.setRGB(level * (1 - .28 * dark), level * (.91 - .03 * dark), level * (.8 + .2 * dark));
  return level;
}
