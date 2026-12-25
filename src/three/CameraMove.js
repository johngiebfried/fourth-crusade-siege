/**
 * The camera leaning in.
 *
 * Each stage has one framing, solved and checked in `lane.js`. While a die is
 * in the air the camera now moves part of the way toward the man it is for,
 * then eases back. It only ever travels in along its own sight line and across
 * toward him, from well above the walls, so it cannot end up in masonry.
 */

import * as THREE from 'three'

export const LEAN = { across: 0.72, in: 0.76, lift: 2.6 }

const goal = new THREE.Vector3()
const aim = new THREE.Vector3()

/**
 * @param cam    the camera
 * @param look   a persistent Vector3: where it is looking now
 * @param frame  { pos, look } for the stage
 * @param watch  [x, y, z] of the man rolling, or null
 * @param shake  0..1, how hard the ground is jumping
 */
export function moveCamera(cam, look, frame, watch, rate, delta, shake = 0, t = 0) {
  aim.copy(frame.look)
  goal.copy(frame.pos).sub(frame.look)
  if (watch) {
    aim.x += (watch[0] - aim.x) * LEAN.across
    aim.y += (watch[1] - aim.y) * LEAN.across
    aim.z += (watch[2] - aim.z) * LEAN.across
    // Looking a little below him puts him above the roll panel, not behind it.
    aim.y -= LEAN.lift
    goal.multiplyScalar(LEAN.in)
  }
  goal.add(aim)
  for (const k of ['x', 'y', 'z']) {
    cam.position[k] = THREE.MathUtils.damp(cam.position[k], goal[k], rate, delta)
    look[k] = THREE.MathUtils.damp(look[k], aim[k], rate, delta)
  }
  cam.lookAt(look)
  if (shake > 0) {
    cam.rotation.x += Math.sin(t * 71) * 0.0035 * shake
    cam.rotation.y += Math.sin(t * 57 + 1) * 0.0035 * shake
  }
}
