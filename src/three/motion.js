/**
 * How a man gets from the camp to the top of a wall.
 *
 * Pawns used to be damped straight at their next position, so a crusader slid
 * diagonally out of the camp, over the moat and up through the air to the
 * parapet, passing the ladder raised for him on the way. A route is a list of
 * legs, each walked, climbed or fallen, and `routeAt` says where he is at any
 * moment. Pure functions, so `check-engines.mjs` can sample them.
 */

import { HEIGHTS, LANE } from './lane.js'

const OUTER_LIP = LANE.moatX - LANE.moatWidth / 2
const INNER_LIP = LANE.moatX + LANE.moatWidth / 2

/** The boards laid over the counterscarp and the ditch, foot to foot. */
export const PLANK = [
  [OUTER_LIP - 2.6, 0.06],
  [OUTER_LIP - 0.6, 1.42],
  [INNER_LIP + 0.7, 0.42],
  [INNER_LIP + 1.5, 0.06],
]

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** A point `k` of the way up a leaning ladder, a body's depth off the rungs. */
export function onLadder(ladder, k) {
  const h = ladder.height * k
  return [
    ladder.position[0] + Math.sin(ladder.lean) * h - 0.22,
    ladder.position[1] + Math.cos(ladder.lean) * h,
    ladder.position[2],
  ]
}

/** Give each leg a share of `seconds` in proportion to its length. */
function timed(start, legs, seconds) {
  let from = start
  const lengths = legs.map((l) => {
    const d = dist(from, l.to)
    from = l.to
    return d
  })
  const total = lengths.reduce((a, b) => a + b, 0) || 1
  return legs.map((l, i) => ({ ...l, d: (seconds * lengths[i]) / total }))
}

/** From where he stands to the foot of his ladder, or to the gate. */
export function approachRoute(stageKey, start, ladder, seconds) {
  const z = start[2]
  const walk = (x, y, zz = z) => ({ to: [x, y, zz], kind: 'walk' })
  const climb = (x, y, zz = z) => ({ to: [x, y, zz], kind: 'climb' })
  let legs
  if (stageKey === 'first-wall') {
    legs = [...PLANK.map(([x, y]) => walk(x, y)), walk(...onLadder(ladder, 0))]
  } else if (stageKey === 'second-wall') {
    // Down the back of the outer wall, and across the terrace.
    const back = LANE.outerWallX + LANE.outerWallWidth / 2 + 0.35
    legs = [walk(back, HEIGHTS.outerWall + 0.2), climb(back, 0), walk(...onLadder(ladder, 0))]
  } else {
    const back = LANE.innerWallX + LANE.innerWallWidth / 2 + 0.4
    legs = [
      walk(back, HEIGHTS.innerWall + 0.2),
      climb(back, 0),
      walk(LANE.gateX - LANE.gateWidth / 2 - 1.1, 0, z * 0.06),
    ]
  }
  return { legs: timed(start, legs, seconds) }
}

/** Seconds to climb a ladder: a man in mail, under shot, is not quick. */
export const climbSeconds = (ladder) => 0.5 + ladder.height * 0.27

/** Up the ladder and over, or in through the gate. */
export function successRoute(ladder, target) {
  if (!ladder) {
    return {
      legs: [
        { to: [LANE.gateX + LANE.gateWidth / 2 + 0.8, 0, 0], kind: 'walk', d: 0.9 },
        { to: target, kind: 'walk', d: 1.2 },
      ],
    }
  }
  return {
    legs: [
      { to: onLadder(ladder, 1), kind: 'climb', d: climbSeconds(ladder) },
      { to: target, kind: 'walk', d: 0.4 },
    ],
  }
}

/** How far up he gets before the defenders have him off. */
export const REPELLED_AT = 0.62

export function repelledRoute(ladder) {
  const from = onLadder(ladder, REPELLED_AT)
  return {
    legs: [
      { to: from, kind: 'climb', d: climbSeconds(ladder) * REPELLED_AT },
      { to: [ladder.position[0] - 1.3, 0.05, from[2] + 0.5], kind: 'fall', d: 0.62 },
    ],
  }
}

export const routeSeconds = (route) => route.legs.reduce((s, l) => s + l.d, 0)

/** Where he is `t` seconds into a route, and what he is doing there. */
export function routeAt(route, start, t) {
  let from = start
  let left = t
  for (const leg of route.legs) {
    if (left < leg.d) {
      const u = Math.max(0, left / leg.d)
      let k = u
      if (leg.kind === 'climb') {
        // Rung by rung: a pull, then a pause while the other hand reaches.
        const pulls = Math.max(2, Math.round(dist(from, leg.to) / 0.55))
        k = u - (Math.sin(u * pulls * Math.PI * 2) / (pulls * Math.PI * 2)) * 0.85
      }
      const at = (i) => from[i] + (leg.to[i] - from[i]) * k
      const y = leg.kind === 'fall' ? from[1] + (leg.to[1] - from[1]) * u * u : at(1)
      return { position: [at(0), y, at(2)], kind: leg.kind, u, done: false }
    }
    left -= leg.d
    from = leg.to
  }
  return { position: from, kind: 'stand', u: 1, done: true }
}
