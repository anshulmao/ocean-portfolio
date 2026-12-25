// The turtle that leads the guided dive (ocean-refined/guided-turtle.js): it swims like an animal, leads where it can be
// seen, and is never in the way of the view, of what the guide is showing, or of the reef.
import assert from 'node:assert/strict';
import { guideTurtle, TURTLE } from '../ocean-refined/guided-turtle.js';

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z, size = a => Math.hypot(a.x, a.y, a.z);
const spot = p => ({ x: p[0], y: p[1], z: p[2] });
const legLength = pts => pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, k) => v - pts[i][k])), 0);
function on(pts, s) {
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])); if (s <= l || i === pts.length - 1) { const u = Math.min(1, s / l); return pts[i].map((v, k) => pts[i - 1][k] + (v - pts[i - 1][k]) * u); } s -= l; }
}
// A diver swum along `path` from the origin at the tour's pace, the view turning smoothly along the way (or held on `showing`).
function dive({ path = [[0, -8, -140]], seconds = 40, hz = 60, wide = 1, floor = () => -40, cover, pace = () => 2.85, showing = () => null, ball = null, status = () => 'travel', paused = () => false, waits = 0, look = [0, -14, -160], each }) {
  const guide = guideTurtle({ floor, cover: cover ?? floor }), points = [[0, -8, 0], ...path], total = legLength(points), goal = path.at(-1), samples = [], view = { x: 0, y: 0, z: -1 };
  const lead = { path, goal, look, course: 1, status: 'travel', paused: false, index: 1, stop: true, waits, showing: null };
  let s = 0, before = null;
  for (let frame = 0; frame < seconds * hz; frame++) {
    const dt = 1 / hz, time = frame * dt;
    lead.status = status(time, s >= total); lead.paused = paused(time); lead.showing = showing(time);
    const v = lead.paused || lead.status !== 'travel' ? 0 : pace(time); s = Math.min(total, s + v * dt);
    const me = spot(on(points, s)), next = sub(spot(on(points, Math.min(total, s + 3))), me), to = lead.showing ? sub(spot(lead.showing), me) : lead.status === 'dwell' ? sub(spot(look), me) : next, l = size(to);
    if (l > .1) for (const k of 'xyz') view[k] += (to[k] / l - view[k]) * (1 - Math.exp(-dt * 1.6));
    const t = guide.update(dt, { me, eye: me, fwd: view, wide, pace: s < total ? v : 0, lead, ball }), at = { x: t.x, y: t.y, z: t.z }, sample = { time, me, at, t: { ...t }, lead: { ...lead }, view: { ...view }, dt };
    if (before?.t.on && t.on) {
      const step = sub(at, before.at), far = size(step), c = Math.cos(t.pitch), facing = { x: Math.sin(t.yaw) * c, y: Math.sin(t.pitch), z: Math.cos(t.yaw) * c };
      assert.ok(Math.abs(Math.atan2(Math.sin(t.yaw - before.t.yaw), Math.cos(t.yaw - before.t.yaw))) <= TURTLE.turn * dt * 1.01, 'turns no faster than a turtle can');
      assert.ok(Math.abs(t.pitch - before.t.pitch) <= TURTLE.tilt * dt * 1.01, 'tilts no faster than a turtle can');
      assert.ok(far <= TURTLE.top * dt * 1.25 + 1e-6, `never jumps (${(far / dt).toFixed(1)} m/s at ${time.toFixed(1)} s)`);
      const flat = Math.hypot(step.x, step.z); if (flat > 1e-4) assert.ok((step.x * facing.x + step.z * facing.z) / (flat * Math.hypot(facing.x, facing.z)) > .999, 'moves the way it faces');
      assert.ok(at.y > floor(at.x, at.z) + .5, 'stays off the seabed');
      const from = sub(at, me); if (dot(from, view) > 0) assert.ok(size(from) > 3.2, `never close in front of the mask (${size(from).toFixed(1)} m at ${time.toFixed(1)} s)`);
    }
    samples.push(sample); each?.(sample); before = sample;
  }
  return samples;
}
const share = (samples, test) => samples.filter(test).length / samples.length;
const ahead = s => { const v = sub(s.at, s.me), l = Math.hypot(s.view.x, s.view.z); return (v.x * s.view.x + v.z * s.view.z) / l; };
const inView = wide => s => { const v = sub(s.at, s.me), l = Math.hypot(s.view.x, s.view.z), a = (v.x * s.view.x + v.z * s.view.z) / l, over = (v.x * -s.view.z + v.z * s.view.x) / l; return a > 0 && Math.abs(over) < a * wide; };

// It leads: ahead, in the view, at a steady distance, on a wide screen and through a phone's narrow lens.
for (const [name, wide, want] of [['wide', 1, TURTLE.lead[0]], ['narrow', .3, TURTLE.lead[1]]]) {
  const run = dive({ path: [[0, -8, -60], [20, -12, -110], [20, -14, -170]], seconds: 50, wide }), led = run.filter(s => s.time > 14 && s.lead.status === 'travel');
  assert.ok(share(led, s => Math.abs(ahead(s) - want) < 5) > .9, `${name}: keeps about ${want} m ahead`);
  assert.ok(share(led, inView(wide)) > .9, `${name}: leads where it can be seen (${share(led, inView(wide)).toFixed(2)})`);
  assert.ok(new Set(led.map(s => s.t.action)).has('swim') && new Set(led.map(s => s.t.action)).has('idle'), `${name}: rows and glides`);
}
console.log('PASS: the guide turtle leads ahead of the diver, in view, rowing and gliding.');

// The same swim at any frame rate.
{
  const [slow, fast] = [30, 120].map(hz => dive({ hz, seconds: 24 }).at(-1).at);
  assert.ok(size(sub(slow, fast)) < 2.5, 'swims the same course at 30 and 120 frames a second');
}
// Never between the eye and what the guide is showing, whichever side it is on.
for (const x of [-14, 14]) {
  const subject = [x, -11, -70], run = dive({ showing: t => t > 12 && t < 22 ? subject : null, seconds: 24 }), shown = run.filter(s => s.time > 14 && s.time < 22);
  const covered = share(shown, s => { const to = sub(spot(subject), s.me), v = sub(s.at, s.me), l = size(to), a = dot(v, to) / l; return a > 0 && a < l && Math.sqrt(Math.max(0, size(v) ** 2 - a * a)) < TURTLE.reach; });
  assert.equal(covered, 0, 'the turtle leaves the line to the subject clear');
}
console.log('PASS: it keeps clear of the line to whatever is being shown.');

// Round the bait ball while the diver goes through it.
{
  const ball = [0, -8, -60, 4.5], run = dive({ ball, seconds: 32 });
  assert.ok(Math.min(...run.map(s => size(sub(s.at, spot(ball))))) > ball[3] + .4, 'goes round the bait ball, not through it');
  assert.ok(Math.abs(ahead(run.at(-1)) - TURTLE.lead[0]) < 5, 'and is ahead again on the far side');
}
// Under an arch it keeps to the tour's own path, which is known to be clear; over a rise it goes over.
{
  const cover = (x, z) => z < -50 && z > -62 ? 4 : z < -90 && z > -100 ? -9 : -40, run = dive({ cover, seconds: 44 });
  const under = run.filter(s => s.at.z < -51 && s.at.z > -61); assert.ok(under.length > 60 && Math.max(...under.map(s => Math.hypot(s.at.x, s.at.y + 8.4))) < 1.6, 'swims through an arch along the path');
  assert.ok(Math.min(...run.filter(s => s.at.z < -91 && s.at.z > -99).map(s => s.at.y)) > -8.7, 'swims over a rise in the reef');
}
console.log('PASS: it rounds the bait ball, takes the arch and clears the reef.');

// Paused, it waits in slow circles near by, still swimming.
{
  const run = dive({ paused: t => t > 15, seconds: 45 }), held = run.filter(s => s.time > 18), from = held[0].at;
  assert.ok(held.every(s => s.t.doing === 'waiting' && size(sub(s.at, from)) < 9 && s.t.speed > .3), 'Pause: it circles where it was');
}
// At a stop it is there already, behind what is being read about; at the end it goes up for a breath and comes down.
{
  const path = [[0, -8, -70]], look = [0, -10, -78], status = (t, there) => there ? 'dwell' : 'travel', run = dive({ path, look, status, seconds: 60 }), there = run.filter(s => s.lead.status === 'dwell');
  assert.ok(there.length > 600 && share(there.slice(240), s => dot(sub(s.at, s.me), s.view) > 8) > .95, 'waits beyond what is being read about');
  const end = dive({ path, look, status: (t, there) => there ? 'done' : 'travel', seconds: 75 }), up = end.findIndex(s => s.t.doing === 'breathing' && s.at.y > -.9);
  assert.ok(up > 0, 'goes up for a breath at the end'); assert.ok(end.slice(up).some(s => s.at.y < -4), 'and comes down again');
}
// No tour, no turtle: not before one, and gone soon after.
{
  const guide = guideTurtle({ floor: () => -40 }), diver = { x: 0, y: -8, z: 0 }, view = { x: 0, y: 0, z: -1 };
  for (let i = 0; i < 60; i++) assert.equal(guide.update(1 / 60, { me: diver, eye: diver, fwd: view, lead: null }).on, false);
  const after = dive({ status: t => t < 15 ? 'travel' : 'off', seconds: 50 });
  assert.equal(after.at(-1).t.on, false, 'it swims off when the tour ends');
  const left = after.filter(s => s.time > 15 && s.t.on).at(-1); assert.ok(size(sub(left.at, left.me)) > 25 || ahead(left) < 0, 'and is far off, or out of the view, when it goes');
}
console.log('PASS: it waits at a pause and a stop, breathes at the end, and is there only for the tour.');
