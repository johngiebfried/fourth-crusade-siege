/**
 * The garrison, doing something about it.
 *
 * Two pieces. `GarrisonMesh` gives the long merged line on the walls a stir of
 * life in the vertex shader, still at one draw call. `LadderDefenders` is the
 * handful who matter: they run to wherever a man is coming up, jab at him, and
 * either throw him off or are driven back.
 */

import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { buildDefender } from './garrisonBuilder.js'

export function GarrisonMesh({ geometry }) {
  const time = useMemo(() => ({ value: 0 }), [])
  const material = useMemo(() => {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time
      shader.vertexShader =
        'uniform float uTime;\nattribute vec2 aSway;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float beat = uTime * (1.6 + fract(aSway.x * 0.37) * 1.3) + aSway.x;
          transformed.y += max(0.0, sin(beat)) * 0.05;
          transformed.x -= aSway.y * (0.08 + sin(beat * 0.5) * 0.10);
          transformed.z += aSway.y * sin(beat * 0.73) * 0.07;`
        )
    }
    return m
  }, [time])
  useFrame((_, delta) => {
    time.value += delta
  })
  return <mesh geometry={geometry} material={material} castShadow />
}

const POSTS = [
  { z: -0.72, from: -4.2, late: 0, varangian: true },
  { z: 0.72, from: 3.8, late: 0.12, varangian: false },
  { z: 1.45, from: 5.4, late: 0.3, varangian: false },
]

/**
 * @param {[number,number,number]} position  the parapet where he will arrive
 * @param {[number,number,number]} aim       where the man is when they hit him
 * @param {'fight'|'repel'|'overrun'} phase
 */
export function LadderDefenders({ position, aim, phase }) {
  const men = useRef([])
  const rock = useRef()
  const clock = useRef(0)
  const was = useRef(phase)
  const geometries = useMemo(
    () => POSTS.map((p, i) => buildDefender({ varangian: p.varangian, seed: 5 + i })),
    []
  )

  useFrame((_, delta) => {
    if (was.current !== phase) {
      was.current = phase
      clock.current = 0
    }
    clock.current += delta
    const t = clock.current

    POSTS.forEach((p, i) => {
      const g = men.current[i]
      if (!g) return
      if (phase === 'overrun') {
        // Driven back along the wall, and down off it.
        const k = Math.min(1, t / 0.9)
        g.position.z = p.z + (p.from - p.z) * k
        g.position.y = Math.abs(Math.sin(t * 13)) * 0.07 - k * k * 1.3
        g.rotation.z = -0.25
        g.visible = k < 1
        return
      }
      g.visible = true
      if (phase === 'repel') {
        // One great shove, out over the parapet, then back upright.
        const shove = Math.exp(-Math.pow((t - 0.12 - p.late * 0.4) * 5, 2))
        g.position.set(-shove * 0.3, 0, p.z)
        g.rotation.z = 0.1 + shove * 0.75
        // And a cheer, when he is down.
        if (t > 0.8) g.position.y = Math.max(0, Math.sin((t - 0.8) * 11 + i)) * 0.16
        return
      }
      const k = Math.min(1, Math.max(0, (t - p.late) / 0.9))
      const run = 1 - (1 - k) * (1 - k)
      g.position.z = p.from + (p.z - p.from) * run
      g.position.y = k < 1 ? Math.abs(Math.sin(t * 13 + i)) * 0.09 : 0
      // On his post: jabbing down at whoever is below.
      const jab = k < 1 ? 0 : Math.pow(Math.max(0, Math.sin(t * 6.5 + i * 2.1)), 3)
      g.position.x = -jab * 0.2
      g.rotation.z = k * 0.14 + jab * 0.42
    })

    if (rock.current) {
      const k = t / 0.34
      rock.current.visible = phase === 'repel' && k < 1
      if (rock.current.visible && aim) {
        rock.current.position.set(
          (aim[0] - position[0]) * k,
          1 + (aim[1] + 0.8 - position[1] - 1) * k * k,
          (aim[2] - position[2]) * k
        )
        rock.current.rotation.set(t * 9, t * 7, 0)
      }
    }
  })

  return (
    <group position={position}>
      {POSTS.map((p, i) => (
        <mesh key={i} ref={(m) => (men.current[i] = m)} geometry={geometries[i]} position={[0, 0, p.from]} castShadow>
          <meshLambertMaterial vertexColors flatShading />
        </mesh>
      ))}
      <mesh ref={rock} visible={false} castShadow>
        <dodecahedronGeometry args={[0.24, 0]} />
        <meshLambertMaterial color="#9a8f7a" flatShading />
      </mesh>
    </group>
  )
}
