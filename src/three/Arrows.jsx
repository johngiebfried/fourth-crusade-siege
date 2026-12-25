/**
 * Archery from the walls, as background: a ragged flight every few seconds,
 * falling short of the camp. One instanced draw call. It never touches a
 * crusader and decides nothing; the dice do that.
 */

import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

const COUNT = 14
const PERIOD = 4.6
const FLIGHT = 1.25

/**
 * @param from  [x, y] of the wall head
 * @param to    [near, far] x where they come down
 * @param sink  fall into water and vanish, rather than standing in the turf
 */
export function Arrows({ from, to, halfLane = 17, sink = false }) {
  const mesh = useRef()
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const shots = useRef(null)
  const clock = useRef(PERIOD - 1.5)
  if (!shots.current) shots.current = Array.from({ length: COUNT }, () => null)

  useFrame((_, delta) => {
    clock.current += delta
    if (clock.current > PERIOD) {
      clock.current = 0
      const at = (Math.random() - 0.5) * 2 * halfLane
      shots.current = shots.current.map(() => {
        const z = at + (Math.random() - 0.5) * 9
        return {
          late: Math.random() * 0.45,
          a: [from[0], from[1], z],
          b: [to[0] + Math.random() * (to[1] - to[0]), 0.12, z + (Math.random() - 0.5) * 5],
          rise: 1.8 + Math.random() * 1.4,
        }
      })
    }
    shots.current.forEach((s, i) => {
      const k = s ? (clock.current - s.late) / FLIGHT : -1
      if (!s || k < 0 || (sink && k > 1)) {
        dummy.scale.setScalar(0)
      } else {
        const u = Math.min(1, k)
        const [dx, dy, dz] = [0, 1, 2].map((n) => s.b[n] - s.a[n])
        dummy.position.set(s.a[0] + dx * u, s.a[1] + dy * u + 4 * s.rise * u * (1 - u), s.a[2] + dz * u)
        // Points along its flight, and stays at that slant in the ground.
        dummy.lookAt(
          dummy.position.x + dx,
          dummy.position.y + dy + 4 * s.rise * (1 - 2 * u),
          dummy.position.z + dz
        )
        dummy.scale.setScalar(k > 2.6 ? Math.max(0, 1 - (k - 2.6) * 3) : 1)
      }
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
    })
    mesh.current.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, COUNT]} frustumCulled={false}>
      <boxGeometry args={[0.04, 0.04, 0.8]} />
      <meshBasicMaterial color="#3b2a1c" />
    </instancedMesh>
  )
}
