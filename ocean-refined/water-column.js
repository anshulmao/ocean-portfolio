// Colour of open water along a view ray. Shared with the sky dome and the
// underside of the surface so distant silhouettes dissolve into it exactly.
// blue (0..1): how deep the water around reads. Deep water and the drop-off are
// a clear ocean blue; the sunlit sand shallows keep a touch of green, as does a
// low sun. oceanBackdrop takes it from the eye's depth alone.
export const backdropGLSL = /* glsl */ `
vec3 oceanWater(vec3 ray, vec3 sun, float light, float depth, float blue) {
  float h = ray.y;
  blue = (.36 + .64 * blue) * (.81 + .19 * smoothstep(.15, .9, light));
  vec3 below = mix(vec3(.006,.149,.282), vec3(.004,.056,.183), blue);
  vec3 above = mix(vec3(.084,.57,.77), vec3(.036,.355,.72), blue);
  vec3 color = mix(below, above, smoothstep(-.27, .82, h));
  color = mix(color, vec3(.002,.026,.079), 1.0 - smoothstep(-.65, .10, h));
  vec3 toward = normalize(vec3(sun.x * .55, max(sun.y, .3), sun.z * .55));
  float glow = pow(max(dot(ray, toward), 0.0), 3.0);
  color += vec3(.033,.116,.108) * glow + vec3(.38,.59,.48) * pow(glow, 8.0);
  color *= .16 + .84 * smoothstep(0.0, .75, light);
  color *= mix(1.0, .59, depth);
  return color;
}
vec3 oceanBackdrop(vec3 ray, vec3 sun, float light, float depth) {
  return oceanWater(ray, sun, light, depth, depth);
}
`;

// RGB is the light that reaches the eye; A is the scattered fraction.
// Keep nearby silhouettes crisp without moving the far visibility/culling
// boundary. A longer path through blue water absorbs reds first. Additive
// life uses just the transmitted colour, never a second layer of sky.
export const transmissionGLSL = /* glsl */ `
vec4 waterTransmission(float distanceToEye, float worldY, float clarity, float depth) {
  float path = distanceToEye / max(clarity, .25);
  float hazePath = path * mix(.72, 1., smoothstep(0., 42., path));
  float direct = exp(-hazePath * mix(.034, .05, depth));
  float column = clamp(-worldY, 0., 42.) * smoothstep(0., 6., distanceToEye);
  vec3 tint = exp(-path * vec3(.028, .013, .008) - column * vec3(.013, .004, 0.));
  return vec4(tint * direct, 1. - direct);
}
`;

// Match the dome at the horizon and the local water colour over the shelf.
export const waterColumnGLSL = /* glsl */ `
${backdropGLSL}
${transmissionGLSL}
void waterColumn(vec3 world, vec3 ray, out vec3 transmitted, out vec3 haze) {
  float d = length(ray);
  vec4 path = waterTransmission(d, world.y, uLookClarity, uLookDepth);
  float blue = mix(max(uLookDepth, smoothstep(8., 38., -world.y)), uLookDepth, path.a * path.a);
  transmitted = path.rgb;
  haze = oceanWater(ray / max(d, .0001), uLookSun, uLookLight, uLookDepth, blue) * path.a;
}
`;
