// The turtle that leads the guided dive: where it swims and how it moves. Plain numbers in and out, no scene:
// living-world.js hands it the diver, the camera and the tour (guided-dive.js `lead`) and poses the model with what comes
// back, so the unit test (tools/test-guided-turtle.mjs) runs the same animal.
//
// It is an animal first. It only ever moves the way it faces, turns and tilts no faster than a turtle can, rows with its
// forelimbs and glides between strokes, and gathers way on each downstroke. What the tour is doing only decides the point
// it makes for and how fast:
//   leading  ahead of the diver on the tour's own path, low and to one side of the view: the side away from what the guide
//            is showing, and never between the two;
//   waiting  (a stop, Pause, a slow fly-by, the visitor swimming off) circling slowly where it can be seen;
//   the end  up to the surface for a breath, and down again;
//   no tour  it swims off, and stops being drawn once it is out of sight.
const TAU = Math.PI * 2, SURFACE = -.55, ROOM = 6.5;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
const smooth = (v, low, high) => { const t = clamp((v - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };

// scale: of the creature set's green turtle, smaller than the reef's residents so it never fills the view; reach: half its
// span across the forelimbs (m). lead: how far ahead it keeps (m) in a wide view and a phone's narrow one.
// turn, tilt: the most it turns and tilts (rad/s). strokes: seconds of one stroke of the model's `swim` and `fast` clips.
export const TURTLE = { scale: .62, reach: 1.5, lead: [10, 13], turn: .95, tilt: .7, top: 5.2, slow: .6, strokes: { swim: 3.4, fast: 1.8 } };

/** floor(x, z) and cover(x, z): the seabed, and the top of whatever stands on it. */
export function guideTurtle({ floor, cover = floor }) {
  const t = { on: false, doing: 'away', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, turn: 0, action: 'idle', rate: 1 };
  // The path it leads along: the tour's waypoints from where the diver took them up, with the length run at each.
  const path = [], run = []; let course = -1, done = 0, piece = 0;
  const point = { x: 0, y: 0, z: 0, dx: 0, dz: -1 }, aim = { x: 0, y: 0, z: 0, over: 0, down: 0 }, was = { x: 0, y: 0, z: 0, seen: false };
  // How far ahead of the diver it is, along the way the path goes on, and how far it means to be (m).
  let ahead = 0, gap = TURTLE.lead[0];
  // side: +1 right of the way ahead, -1 left. off, drop: how far over and below the path it swims, eased. kept: since it last changed sides (s).
  let side = -1, kept = 9, off = 0, drop = 0, tight = 0;
  // The stroke: rowing or gliding, for how long, and how far through this stroke it is.
  let rowing = false, stroke = 0, phase = 0, strokes = 0;
  // A wait: the middle of its circle, the way round (+1 or -1), and which wait it is for. breath: the trip up for air.
  const ring = { x: 0, y: 0, z: 0, r: 3.2, way: 1, key: '' }, breath = { stage: 'down', for: 0 };

  function take(me, points) {
    path.length = run.length = 0; done = 0; piece = 0;
    path.push(me.x, me.y, me.z); run.push(0);
    for (const p of points) {
      const n = path.length, step = Math.hypot(p[0] - path[n - 3], p[1] - path[n - 2], p[2] - path[n - 1]);
      if (step > .05) { path.push(p[0], p[1], p[2]); run.push(run[run.length - 1] + step); }
    }
  }
  const length = () => run.length ? run[run.length - 1] : 0;
  // How far along the path the diver is: the nearest point on this stretch or the two after it, and never back.
  function follow(me) {
    let best = Infinity, at = done, on = piece;
    for (let i = piece; i < Math.min(piece + 3, run.length - 1); i++) {
      const k = i * 3, ax = path[k], ay = path[k + 1], az = path[k + 2], bx = path[k + 3] - ax, by = path[k + 4] - ay, bz = path[k + 5] - az, l = run[i + 1] - run[i];
      const u = clamp(((me.x - ax) * bx + (me.y - ay) * by + (me.z - az) * bz) / (l * l), 0, 1), d = Math.hypot(me.x - ax - bx * u, me.y - ay - by * u, me.z - az - bz * u);
      if (d < best - .05) { best = d; at = run[i] + l * u; on = i; }
    }
    done = Math.max(done, at); piece = on;
  }
  // The point `s` metres along the path and the way the path goes there (dx, dz), written to `point`.
  function along(s) {
    let i = Math.min(piece, Math.max(0, run.length - 2)); while (i > 0 && run[i] > s) i--; while (i < run.length - 2 && run[i + 1] < s) i++;
    const k = i * 3, l = run[i + 1] - run[i] || 1, u = clamp((s - run[i]) / l, 0, 1);
    const bx = path[k + 3] - path[k], by = path[k + 4] - path[k + 1], bz = path[k + 5] - path[k + 2], flat = Math.hypot(bx, bz);
    point.x = path[k] + bx * u; point.y = path[k + 1] + by * u; point.z = path[k + 2] + bz * u;
    if (flat > .1) { point.dx = bx / flat; point.dz = bz / flat; }
    return point;
  }

  // It comes in from behind the diver's left shoulder, out of the view, and swims past to take the lead.
  function enter(eye, fwd) {
    const l = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / l, fz = fwd.z / l;
    t.x = eye.x - fx * 6 + fz * 6.5; t.z = eye.z - fz * 6 - fx * 6.5; t.y = Math.max(eye.y - 1.4, cover(t.x, t.z) + 1.3);
    t.yaw = Math.atan2(fx, fz); t.pitch = t.roll = t.turn = 0; t.speed = 2.4; t.on = true; t.action = 'swim'; rowing = true; stroke = phase = strokes = 0; side = -1; kept = 9; off = -6; drop = -1.3; tight = 0; ring.key = '';
  }
  // Straight into its circle, for a cut: the diver is somewhere else from one frame to the next, and so is the turtle.
  function settle() {
    t.x = ring.x + ring.r; t.z = ring.z; t.y = ring.y; t.yaw = ring.way > 0 ? 0 : Math.PI; t.pitch = 0; t.turn = 0; t.roll = 0; t.speed = 1.1;
    t.on = true; rowing = false; stroke = 0; t.action = 'idle';
  }
  // A circle tangent to the way it is already going, on the side with the more open water.
  function hold(key) {
    if (ring.key === key) return;
    ring.key = key; ring.r = 2.8;
    const lx = Math.cos(t.yaw), lz = -Math.sin(t.yaw), left = cover(t.x + lx * 6, t.z + lz * 6), right = cover(t.x - lx * 6, t.z - lz * 6);
    ring.way = left <= right ? 1 : -1; ring.x = t.x + lx * ring.r * ring.way; ring.z = t.z + lz * ring.r * ring.way; ring.y = t.y;
  }
  // At a stop: beyond what the visitor is reading about and to one side of it, where the view has room, clear of the seabed.
  function attend(key, lead, wide) {
    if (ring.key === key) return;
    ring.key = key; ring.r = 2.6;
    const dx = lead.look[0] - lead.goal[0], dz = lead.look[2] - lead.goal[2], flat = Math.hypot(dx, dz) || 1, fx = dx / flat, fz = dz / flat;
    const beyond = flat + 6.5, over = Math.min(wide * .44, .5) * beyond; let best = Infinity;
    for (const way of lead.waits ? [lead.waits] : [-1, 1]) {
      const x = lead.goal[0] + fx * beyond - fz * over * way, z = lead.goal[2] + fz * beyond + fx * over * way;
      const top = Math.max(cover(x, z), cover(x + 2.5, z), cover(x - 2.5, z), cover(x, z + 2.5), cover(x, z - 2.5));
      if (top < best - 1) { best = top; ring.x = x; ring.z = z; }
    }
    ring.y = Math.max(lead.goal[1] - .3, best + 1.5);
    ring.way = Math.sin(t.yaw) * (ring.z - t.z) - Math.cos(t.yaw) * (ring.x - t.x) > 0 ? -1 : 1;
  }

  function choose(way) { if (way !== side && kept > 4) { side = way; kept = 0; } }
  // Round its circle: it makes for the point a little further round than where it is.
  function circle(want = 1.05) {
    const bx = t.x - ring.x, bz = t.z - ring.z, out = Math.hypot(bx, bz), a = Math.atan2(bz, bx) - ring.way * (out > ring.r * 1.8 ? .35 : .8);
    aim.x = ring.x + Math.cos(a) * ring.r; aim.z = ring.z + Math.sin(a) * ring.r; aim.y = ring.y + .4 * Math.sin(stroke * .4);
    return out > ring.r + 3 ? 2.6 : want;
  }

  // The point to make for while it leads.
  function guideAlong(me, eye, fwd, wide, lead, ball) {
    const narrow = wide < .5, half = Math.atan(wide), D = gap = TURTLE.lead[narrow ? 1 : 0];
    along(Math.min(done + D, length())); let hx = point.x - me.x, hz = point.z - me.z; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
    ahead = (t.x - me.x) * hx + (t.z - me.z) * hz;
    // Where the path itself runs under or between things (seen well before it gets there), it keeps to the path, which is
    // known to be clear.
    const own = done + Math.max(ahead, 0); let shut = false;
    for (let k = 0; k < 5 && !shut; k++) { along(Math.min(own + k * 3, length())); shut = cover(point.x, point.z) > point.y - .4; }
    along(Math.min(own + 4.5, length()));
    const rx = -point.dz, rz = point.dx, subject = lead.showing;
    // Where the camera looks from the way ahead (right is positive). It keeps to one side of the middle of the view, the
    // side nearer the path, so a look off to one side still has it in the corner of the eye.
    const look = Math.atan2(fwd.x * -hz + fwd.z * hx, fwd.x * hx + fwd.z * hz), aside = half * (narrow ? .3 : .42);
    if (Math.abs(look) > .22) choose(look > 0 ? -1 : 1);
    let want = Math.tan(clamp(look + side * aside, narrow ? -.3 : -.7, narrow ? .3 : .7)) * D;
    // Coming up from behind, it passes well out to the side it is on.
    if (ahead < 5) { const on = (t.x - me.x) * -hz + (t.z - me.z) * hx >= 0 ? 1 : -1; want = on * Math.max(6, want * on); }
    const closed = shut || cover(point.x + rx * want, point.z + rz * want) > point.y + 1.1;
    tight = closed ? 1 : Math.max(0, tight - .02);
    aim.over = closed ? 0 : want; aim.down = closed ? -.2 : -D * (narrow ? .05 : .13);
    aim.x = point.x + rx * off; aim.z = point.z + rz * off; aim.y = point.y + drop;
    // Clear of the line between the eye and the subject.
    if (subject) {
      let ux = subject[0] - eye.x, uy = subject[1] - eye.y, uz = subject[2] - eye.z; const ds = Math.hypot(ux, uy, uz) || 1; ux /= ds; uy /= ds; uz /= ds;
      const vx = aim.x - eye.x, vy = aim.y - eye.y, vz = aim.z - eye.z, a = vx * ux + vy * uy + vz * uz;
      if (a > 0 && a < ds + 1.5) {
        const px = vx - ux * a, py = vy - uy * a, pz = vz - uz * a, p = Math.hypot(px, py, pz), need = TURTLE.reach + a * .24;
        if (p < need && !closed) { const k = need - p, q = p > .4 ? 1 / p : 0; aim.x += (q ? px * q : rx * side) * k; aim.y += (q ? py * q : -.4) * k; aim.z += (q ? pz * q : rz * side) * k; }
      }
    }
    // Round the bait ball, under it and to its own side, while the diver goes through.
    if (ball) {
      const keep = ball[3] + 2.6, bx = aim.x - ball[0], by = aim.y - ball[1], bz = aim.z - ball[2];
      if (Math.hypot(bx, by, bz) < keep) {
        const gx = bx + rx * side * 3, gy = by - 2.4, gz = bz + rz * side * 3, g = Math.hypot(gx, gy, gz) || 1;
        aim.x = ball[0] + gx / g * keep; aim.y = ball[1] + gy / g * keep; aim.z = ball[2] + gz / g * keep;
      }
    }
    if (!closed) aim.y = Math.max(aim.y, cover(aim.x, aim.z) + 1.2);
  }
  // Never close to the mask: it gives the diver room, sideways and below, whatever else it is making for.
  function giveRoom(eye) {
    const dx = t.x - eye.x, dy = t.y - eye.y, dz = t.z - eye.z, d = Math.hypot(dx, dy, dz), short = ROOM - d; if (short <= 0) return;
    const flat = Math.hypot(dx, dz) || 1; aim.x += dx / flat * short * 2.4; aim.z += dz / flat * short * 2.4; aim.y -= short * .5;
  }

  // One step of the animal toward `aim`, wanting to go at `want` m/s.
  function swim(dt, want) {
    const dx = aim.x - t.x, dy = aim.y - t.y, dz = aim.z - t.z, flat = Math.hypot(dx, dz);
    const ask = flat > .4 ? clamp(wrap(Math.atan2(dx, dz) - t.yaw) * 1.2, -TURTLE.turn, TURTLE.turn) : 0;
    t.turn += (ask - t.turn) * ease(dt, 2.4); t.yaw = wrap(t.yaw + t.turn * dt);
    const tilt = clamp(Math.atan2(dy, Math.max(flat, 2.5)), -.7, .85), nod = rowing ? .035 * Math.sin(TAU * (phase - .3)) : 0;
    t.pitch += clamp((tilt + nod - t.pitch) * 1.6, -TURTLE.tilt, TURTLE.tilt) * dt;
    t.roll += (clamp(-t.turn * (.35 + .22 * t.speed), -.62, .62) - t.roll) * ease(dt, 2.2);
    // Row until it has the way it wants, then glide until it has lost a good part of it. Climbing and catching up are all rowing.
    stroke += dt; const hard = want > 3.7;
    if (rowing) {
      t.rate = hard ? clamp(t.speed / 3.1, 1, 1.5) : clamp(.95 + want * .32, 1.05, 1.9); t.action = hard ? 'fast' : 'swim';
      const before = phase; phase += dt * t.rate / TURTLE.strokes[t.action]; if (Math.floor(phase) > Math.floor(before)) strokes++;
      // The downstroke, in the middle of the clip's cycle, is what drives it.
      const drive = want * 1.28 * (1 + .15 * Math.cos(TAU * (phase - .5)));
      t.speed += clamp(drive - t.speed, -1.1 * dt, 2.1 * dt);
      if (strokes >= 2 && !hard && t.speed > want * 1.1 && t.pitch < .3 && phase % 1 > .8) { rowing = false; stroke = 0; t.action = 'idle'; t.rate = 1; }
    } else {
      t.speed += clamp(want * .55 - t.speed, -(.12 + .1 * t.speed) * dt, .4 * dt);
      if (stroke > 1 && (t.speed < want * .78 || t.pitch > .34) || hard) { rowing = true; stroke = 0; phase = 0; strokes = 0; t.action = hard ? 'fast' : 'swim'; }
    }
    t.speed = clamp(t.speed, .35, TURTLE.top);
    const c = Math.cos(t.pitch); t.x += Math.sin(t.yaw) * c * t.speed * dt; t.z += Math.cos(t.yaw) * c * t.speed * dt; t.y += Math.sin(t.pitch) * t.speed * dt;
    // Over the reef, not through it: the path it leads along is clear of it, but a wide turn may not be. What stands far
    // above it is a roof (the arch), not a rise.
    let base = cover(t.x, t.z) + .8; if (tight > .2 || base > t.y + 3) base = floor(t.x, t.z) + .8;
    if (t.y < base) t.y += Math.min((base - t.y) * 3, 1.3) * dt;
    if (t.y > SURFACE) t.y = SURFACE;
  }

  /**
   * me, eye: the diver and the camera; fwd: the way the camera looks; wide: the tangent of half the view's width; pace: the
   * diver's speed (m/s); lead: the tour (guided-dive.js), or null; ball: the bait ball [x, y, z, radius], or null.
   */
  function update(dt, { me, eye, fwd, wide = 1, pace = 0, lead = null, ball = null }) {
    if (!(dt > 0)) return t;
    const touring = Boolean(lead) && lead.status !== 'off' && lead.status !== 'starting', jumped = was.seen && Math.hypot(me.x - was.x, me.y - was.y, me.z - was.z) > 6;
    was.x = me.x; was.y = me.y; was.z = me.z; was.seen = true; kept += dt;
    if (!touring) {
      if (!t.on) return t;
      t.doing = 'leaving'; course = -1;
      // Away from the diver, over whatever is in the way, until it is lost in the haze or out of the view.
      const dx = t.x - me.x, dz = t.z - me.z, d = Math.hypot(dx, dz) || 1, ahead = (t.x - eye.x) * fwd.x + (t.z - eye.z) * fwd.z;
      aim.x = t.x + dx / d * 6 + Math.sin(t.yaw) * 4; aim.z = t.z + dz / d * 6 + Math.cos(t.yaw) * 4; aim.y = Math.max(t.y - .4, cover(aim.x, aim.z) + 1.6);
      swim(dt, 2.6);
      if (d > 46 || ahead < -3 && d > 9 || jumped) { t.on = false; t.doing = 'away'; }
      return t;
    }
    if (lead.course !== course) { course = lead.course; if (lead.path.length) take(me, lead.path); }
    if (!t.on) enter(eye, fwd);
    if (run.length > 1) follow(me);
    const stopped = lead.status === 'dwell' || lead.status === 'done', left = length() - done;
    // It goes on ahead to the site as the swim closes in, and is there first.
    const near = lead.status === 'travel' && !lead.paused && run.length > 1 && left < 13 && lead.stop;
    let want;
    if (stopped || near) {
      attend(`stop ${lead.index}`, lead, wide);
      if (jumped) settle();
      if (lead.status === 'done') want = breathe(dt, eye, fwd); else { breath.stage = 'down'; breath.for = 6; t.doing = 'waiting'; want = circle(); }
    } else if (run.length > 1 && !lead.paused && (lead.status === 'travel' || lead.status === 'intro' && left > 5)) {
      if (jumped) enter(eye, fwd);
      guideAlong(me, eye, fwd, wide, lead, ball);
      off += (aim.over - off) * ease(dt, .9); drop += (aim.down - drop) * ease(dt, .9);
      // Slow swims, to look at something, it leads at a glide. Far ahead of one that has all but stopped, it waits.
      const waits = tight < .2 && (ring.key === 'slow' ? ahead > gap + 2 && pace < 1.7 : ahead > gap + 7 && pace < 1.1);
      if (waits) { hold('slow'); t.doing = 'waiting'; want = circle(.95); }
      else { ring.key = ''; t.doing = 'leading'; want = clamp(Math.max(pace, .5) + clamp((gap - ahead) * .5, -1.6, 2.6), TURTLE.slow, TURTLE.top); }
    } else {
      if (jumped) enter(eye, fwd);
      hold(lead.status === 'intro' ? 'welcome' : 'hold'); t.doing = 'waiting'; want = circle();
      ring.y = Math.max(ring.y, cover(ring.x, ring.z) + 1.6);
    }
    giveRoom(eye); swim(dt, want);
    return t;
  }
  // At the end it circles by the line, goes up for a breath, lies at the surface a moment and comes down again.
  function breathe(dt, eye, fwd) {
    breath.for -= dt; t.doing = 'waiting';
    if (breath.stage === 'down') { if (breath.for <= 0) breath.stage = 'up'; return circle(); }
    t.doing = 'breathing';
    if (breath.stage === 'up') {
      const l = Math.hypot(fwd.x, fwd.z) || 1; aim.x = eye.x + fwd.x / l * 15; aim.z = eye.z + fwd.z / l * 15; aim.y = SURFACE + .4;
      if (t.y > SURFACE - .25) { breath.stage = 'air'; breath.for = 3.2; }
      return 2;
    }
    aim.x = t.x + Math.sin(t.yaw) * 5; aim.z = t.z + Math.cos(t.yaw) * 5; aim.y = SURFACE;
    if (breath.for <= 0) { breath.stage = 'down'; breath.for = 34; }
    return .6;
  }
  return { state: t, update };
}
