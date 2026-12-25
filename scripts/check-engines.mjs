/**
 * The siege engines' firing cycle.
 *
 * This exists because every fault in the mangonel was found by squinting at a
 * still frame, and stills are the wrong instrument. The preview harness
 * throttles animation to roughly a frame a second, so the swing, the release
 * and the winch were never actually watched — they were inferred, badly, and
 * shipped three times with the beam launching its stone from the wrong side of
 * the axle, stopping half a unit above the crossbeam it is meant to strike, and
 * standing in a hole with its sling buried in the turf.
 *
 * So the motion was pulled out of the component into `mangonelMotion`, and this
 * samples it across the whole cycle and asserts the things a screenshot cannot.
 */

import fs from 'node:fs'

const base = new URL('..', import.meta.url).pathname
const camp = await import(base + 'src/three/geometry/siegeCamp.js')
const lane = await import(base + 'src/three/lane.js')

const { MANGONEL: M, mangonelMotion, MANGONEL_CYCLE, MANGONEL_IMPACT } = camp

let failures = 0
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok   ${name}`)
  else {
    failures++
    console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`)
  }
}

const ORIGIN = [lane.LANE.campX - 5, 0, -16]
const TARGET = [lane.LANE.outerWallX, lane.HEIGHTS.outerWall + 0.3, -18.5]
const at = (t) => mangonelMotion(t, { facing: -1, origin: ORIGIN, target: TARGET })

// Sample the cycle finely enough to catch a dip of a few centimetres.
const STEP = 0.004
const samples = []
for (let t = 0; t <= MANGONEL_CYCLE + 0.4; t += STEP) samples.push({ t, ...at(t) })

console.log(`\nThe engine's cycle (${MANGONEL_CYCLE.toFixed(2)}s, ${samples.length} samples)`)

const pouchOf = (s) => [
  s.head[0] - Math.cos(s.sling) * M.sling,
  s.head[1] + Math.sin(s.sling) * M.sling,
]

/* ------------------------------------------------- nothing in the ground */
{
  check('the head of the arm never goes below ground', Math.min(...samples.map((s) => s.head[1])) > 0.05)
  const low = Math.min(...samples.map((s) => pouchOf(s)[1]))
  check('the pouch never goes below ground', low > 0.2, `lowest ${low.toFixed(2)}`)
}

/* ------------------------------------------------------- the swing itself */
{
  const swing = samples.filter((s) => s.t <= M.swing)
  check('the beam only travels one way through the swing', swing.every((s, i) => i === 0 || s.angle >= swing[i - 1].angle - 1e-9))
  const third = Math.floor(swing.length / 3)
  const early = swing[third].angle - swing[0].angle
  const late = swing[swing.length - 1].angle - swing[swing.length - 1 - third].angle
  check('the swing accelerates rather than eases out', late > early * 2, `${early.toFixed(2)} then ${late.toFixed(2)}`)
  check('the swing lasts long enough to be seen', M.swing >= 0.5, `${M.swing}s`)
  // At sixty frames a second no part may jump: that is a teleport, not a throw.
  let arm = 0
  let sling = 0
  for (let i = 4; i < samples.length; i++) {
    arm = Math.max(arm, Math.abs(samples[i].angle - samples[i - 4].angle))
    const a = pouchOf(samples[i])
    const b = pouchOf(samples[i - 4])
    sling = Math.max(sling, Math.hypot(a[0] - b[0], a[1] - b[1]))
  }
  check('the arm never jumps between frames', arm < 0.2, `${arm.toFixed(2)} rad`)
  check('the pouch never jumps between frames', sling < 1.0, `${sling.toFixed(2)} units`)
}

/* -------------------------------------------------------------- the sling */
{
  const ready = at(-1)
  check('ready, the pouch lies on the ground', pouchOf(ready)[1] < 0.35)
  check('and is laid toward the wall, under the arm', pouchOf(ready)[0] > ready.head[0] + 0.8)
  // The fault that made it look wrong: a sling welded to the beam.
  const rel = samples.filter((s) => s.t < M.swing * M.release).map((s) => s.sling - s.angle)
  check('the sling turns against the arm, not with it', Math.max(...rel) - Math.min(...rel) > 1.5)
  const loose = at(M.swing * M.release - 0.001)
  check('it has whipped over the top by release', pouchOf(loose)[1] > loose.head[1] + 1)
  const hanging = at(M.swing + M.rest)
  check('empty, it ends up hanging down', pouchOf(hanging)[1] < hanging.head[1] - 1)
  check('the crew are down on the ropes at the end of the pull', at(M.swing).haul > 0.95 && ready.haul === 0)
}

/* ----------------------------------------------------------- the shot */

{
  const flying = samples.filter((s) => s.stone && s.released)
  check('a stone is loosed', flying.length > 20, `${flying.length} samples in flight`)

  // It leaves from the pouch, not from thin air beside it.
  const first = flying[0]
  const [px, py] = pouchOf(at(M.swing * M.release - 0.0005))
  const gap = Math.hypot(first.stone[0] - px, first.stone[1] - py)
  check('it leaves from the pouch', gap < 0.3, `${gap.toFixed(2)} away`)

  // And arrive on the target.
  const last = flying[flying.length - 1]
  const miss = Math.hypot(
    last.stone[0] - TARGET[0],
    last.stone[1] - TARGET[1],
    last.stone[2] - TARGET[2]
  )
  check('it lands on the wall it was aimed at', miss < 0.4, `${miss.toFixed(2)} off`)

  // Travelling toward the wall the whole way, and never through the ground.
  const forward = flying.every((s, i) => i === 0 || s.stone[0] >= flying[i - 1].stone[0] - 1e-9)
  check('it travels toward the wall throughout', forward)
  check('it never passes through the ground', Math.min(...flying.map((s) => s.stone[1])) > 0.5)

  // It must arc: a stone on a straight line reads as a thrown dart.
  const straightAt = (ft) => first.stone[1] + (last.stone[1] - first.stone[1]) * ft
  const midway = flying[Math.floor(flying.length / 2)]
  check(
    'it arcs rather than flying flat',
    midway.stone[1] - straightAt(0.5) > 1.2,
    `rise over the chord ${(midway.stone[1] - straightAt(0.5)).toFixed(2)}`
  )

  // It must clear the counterscarp and the ditch on its way in.
  const outerLip = lane.LANE.moatX - lane.LANE.moatWidth / 2
  const overMoat = flying.filter((s) => s.stone[0] > outerLip - 1 && s.stone[0] < lane.LANE.moatX + 2)
  check(
    'it passes well over the ditch rather than into it',
    overMoat.length === 0 || Math.min(...overMoat.map((s) => s.stone[1])) > 3,
    overMoat.length ? `lowest ${Math.min(...overMoat.map((s) => s.stone[1])).toFixed(2)}` : 'n/a'
  )
}

/* ------------------------------------------------------ the winch, and time */

{
  const winchStart = M.swing + M.rest
  const winch = samples.filter((s) => s.t > winchStart && s.t < winchStart + M.winch)
  const backwards = winch.every((s, i) => i === 0 || s.angle <= winch[i - 1].angle + 1e-9)
  check('the crew wind it back down without it climbing again', backwards)

  const end = at(MANGONEL_CYCLE + 0.05)
  check('it finishes cocked and ready', Math.abs(end.angle - M.cocked) < 1e-6 && end.done)

  // It must be back down before it is wanted again. The engines fire on the
  // first attempt and every third after it.
  const src = fs.readFileSync(base + 'src/screens/LandAssault.jsx', 'utf8')
  const num = (k) => Number(src.match(new RegExp(k + ':\\s*(\\d+)'))[1])
  const every = Number(src.match(/ENGINE_EVERY = (\d+)/)[1])
  const attempt = (num('tumble') + num('hold') + num('impact') + num('resolve')) / 1000
  const gap = attempt * every
  check(
    'it is cocked again before the next volley',
    MANGONEL_CYCLE < gap,
    `cycle ${MANGONEL_CYCLE.toFixed(2)}s against ${gap.toFixed(2)}s between volleys`
  )

  // And the stone must strike while the man is on the ladder, not before he
  // starts or after he arrives.
  const climb = num('resolve') / 1000
  check(
    'the stone strikes during the climb, not before or after it',
    MANGONEL_IMPACT > 0.1 && MANGONEL_IMPACT < climb * 0.75,
    `impact ${MANGONEL_IMPACT.toFixed(2)}s into a ${climb.toFixed(2)}s climb`
  )
  check(
    'the beat the app waits for matches the engine',
    Math.abs(num('impact') / 1000 - MANGONEL_IMPACT) < 0.06,
    `BEAT.impact ${num('impact')}ms vs ${(MANGONEL_IMPACT * 1000).toFixed(0)}ms`
  )
}

/* ------------------------------------------- the men, and their ladders */
{
  const R = await import(base + 'src/three/motion.js')
  for (const key of ['first-wall', 'second-wall']) {
    const ladder = lane.ladderFor(key, 3)
    const start = key === 'first-wall' ? [-22, 0, 3] : [lane.LANE.outerWallX, lane.HEIGHTS.outerWall + 0.5, 3]
    const walk = R.approachRoute(key, start, ladder, 2.4)
    const foot = R.routeAt(walk, start, 99).position
    check(`${key}: he ends his run at the foot of his ladder`, Math.hypot(foot[0] - ladder.position[0], foot[1]) < 0.4)
    const up = R.successRoute(ladder, [0, 9, 3])
    const climb = up.legs[0].d
    let off = 0
    for (let t = 0; t < climb; t += 0.02) {
      const [x, y] = R.routeAt(up, foot, t).position
      // Distance from the ladder's own line, worked out from its foot and lean.
      const dx = x - ladder.position[0]
      off = Math.max(off, Math.abs(dx * Math.cos(ladder.lean) - y * Math.sin(ladder.lean)))
    }
    check(`${key}: he climbs on the ladder, not through the air`, off < 0.35, `${off.toFixed(2)} off it`)
    const down = R.repelledRoute(ladder)
    check(`${key}: thrown off, he comes down to the ground`, R.routeAt(down, foot, 99).position[1] < 0.2)
  }
}

console.log('')
if (failures) {
  console.error(`${failures} engine check(s) failed`)
  process.exit(1)
}
console.log('The engines work.')
