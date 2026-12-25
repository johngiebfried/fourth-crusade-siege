/**
 * What moves in the panorama: cloud shadow, hearth smoke, sails, gulls — and
 * the names written on it.
 *
 * The city was a handsome model of a city with nothing happening in it. All of
 * this is a dozen draw calls and none of it matters to the game.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { PALETTE } from './palette.js'
import { FlagMaterial } from './geometry/Materials.jsx'
import { buildMooredCraft } from './geometry/landmarks.js'
import { mapLabelTexture } from './textures.js'
import {
  ASIA,
  EUROPE,
  LAND_WALL_FROM,
  LAND_WALL_TO,
  LAND_WALL_X,
  SHORE_Y,
  groundHeight,
  insidePeninsula,
  insidePolygon,
  rng,
} from './geometry/cityBuilder.js'

/* --------------------------------------------------------------- shallows */

/** Pale water along every coast, fading out to the deep, with a line of surf. */
export function Shallows() {
  const geometry = useMemo(() => {
    const pos = []
    const col = []
    const pale = new THREE.Color('#79b0a4')
    const surf = new THREE.Color('#e8efe6')
    const strip = (poly, wide, colour, alpha, y) => {
      const n = poly.length
      // A clean outward direction at each point, averaged from its two edges.
      const out = poly.map((p, i) => {
        const a = poly[(i + n - 1) % n]
        const b = poly[(i + 1) % n]
        const m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        const d = [(b[1] - a[1]) / m, -(b[0] - a[0]) / m]
        const s = insidePolygon(poly, p[0] + d[0] * 0.4, p[1] + d[1] * 0.4) ? -1 : 1
        return [d[0] * s, d[1] * s]
      })
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        const [p, q] = [poly[i], poly[j]]
        // The long straight closures are inland and off the shot.
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 12) continue
        const P = [p[0] + out[i][0] * wide, p[1] + out[i][1] * wide]
        const Q = [q[0] + out[j][0] * wide, q[1] + out[j][1] * wide]
        for (const [v, a] of [[p, alpha], [q, alpha], [Q, 0], [p, alpha], [Q, 0], [P, 0]]) {
          pos.push(v[0], y, v[1])
          col.push(colour.r, colour.g, colour.b, a)
        }
      }
    }
    for (const poly of [EUROPE, ASIA]) {
      strip(poly, 3.4, pale, 0.62, 0.3)
      strip(poly, 0.55, surf, 0.75, 0.34)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
    return g
  }, [])
  return (
    <mesh geometry={geometry} renderOrder={1}>
      <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  )
}

/* ----------------------------------------------------------- cloud shadow */

export function CloudShadows() {
  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), [])
  useFrame((_, delta) => {
    uniforms.uTime.value += delta
  })
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 16, 0]} renderOrder={5}>
      <planeGeometry args={[400, 360, 1, 1]} />
      <shaderMaterial
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`}
        fragmentShader={`
          uniform float uTime; varying vec2 vP;
          float h(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
          float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main() {
            vec2 p = vP * 0.026 + vec2(uTime * 0.035, uTime * 0.012);
            float c = n(p) * 0.6 + n(p * 2.3 + 4.0) * 0.28 + n(p * 5.1) * 0.12;
            gl_FragColor = vec4(0.05, 0.07, 0.13, smoothstep(0.50, 0.68, c) * 0.34);
          }`}
      />
    </mesh>
  )
}

/* ----------------------------------------------------------- hearth smoke */

const PUFFS = 6

export function HearthSmoke({ hearths = 16, seed = 5 }) {
  const mesh = useRef()
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const spots = useMemo(() => {
    const rand = rng(seed)
    const out = []
    for (let i = 0; i < 400 && out.length < hearths; i++) {
      const x = -28 + rand() * 60
      const z = -20 + rand() * 44
      if (insidePeninsula(x, z, 2.5)) out.push([x, groundHeight(x, z) + 1.2, z, rand()])
    }
    return out
  }, [hearths, seed])

  useFrame((state) => {
    const t = state.clock.elapsedTime
    spots.forEach(([x, y, z, r], i) => {
      for (let j = 0; j < PUFFS; j++) {
        const k = (t * (0.07 + r * 0.03) + j / PUFFS + r) % 1
        dummy.position.set(x + k * k * 3.2, y + k * 5.5, z - k * k * 1.6 + Math.sin(k * 7 + r * 9) * 0.2)
        // Swelling as it climbs, and thinning away to nothing at the top.
        dummy.scale.setScalar((0.16 + k * 0.8) * Math.min(1, (1 - k) * 3) * Math.min(1, k * 8))
        dummy.updateMatrix()
        mesh.current.setMatrixAt(i * PUFFS + j, dummy.matrix)
      }
    })
    mesh.current.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, spots.length * PUFFS]} frustumCulled={false} renderOrder={4}>
      <sphereGeometry args={[1, 7, 5]} />
      <meshBasicMaterial color="#ddd6c8" transparent opacity={0.2} depthWrite={false} />
    </instancedMesh>
  )
}

/* ------------------------------------------------------------------ sails */

/** Out in the Marmara and up the Bosphorus, and two boats plying the Horn. */
const COURSES = [
  { path: [[-96, 68], [-40, 46], [8, 36], [43, 22], [46.5, 0], [46.5, -60], [48, -130]], seconds: 150, at: 0.3, scale: 1.5 },
  { path: [[48, -130], [46, -60], [47, -4], [46, 26], [30, 52], [-10, 74]], seconds: 170, at: 0.62, scale: 1.35 },
  { path: [[-96, 68], [-40, 46], [8, 36], [43, 22], [46.5, 0], [46.5, -60], [48, -130]], seconds: 190, at: 0.12, scale: 1.2 },
  { path: [[4, -20.5], [16, -16.5], [28, -12], [37, -9.5]], seconds: 46, at: 0.2, scale: 0.9, back: true },
  { path: [[8, -18.2], [20, -14], [33, -11.8]], seconds: 58, at: 0.7, scale: 0.8, back: true },
]

function Sail({ path, seconds, at, scale, back }) {
  const group = useRef()
  const curve = useMemo(
    () => new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0.42, z))),
    [path]
  )
  const hull = useMemo(() => buildMooredCraft([{ x: 0, z: 0, r: 0, scale }]), [scale])
  const canvas = useMemo(() => {
    // A square sail, bellied out by the wind.
    const g = new THREE.PlaneGeometry(1.15 * scale, 0.95 * scale, 6, 3)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / (0.575 * scale)
      const v = p.getY(i) / (0.475 * scale)
      p.setZ(i, (1 - u * u) * (1 - v * v * 0.6) * 0.3 * scale)
    }
    g.rotateY(Math.PI / 2)
    g.translate(0.1 * scale, 0.92 * scale, 0)
    g.computeVertexNormals()
    return g
  }, [scale])
  const wake = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const s = scale
    const pos = []
    const col = []
    for (const side of [-1, 1]) {
      for (const [x, z, a] of [[0.8 * s, 0, 0.8], [-0.9 * s, side * 0.34 * s, 0.7], [-5.5 * s, side * 1.7 * s, 0]]) {
        pos.push(x, -0.06, z)
        col.push(0.9, 0.95, 0.93, a)
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
    return g
  }, [scale])

  useFrame((state) => {
    const t = state.clock.elapsedTime / seconds + at
    let k = t % 1
    let dir = 1
    if (back && Math.floor(t) % 2) {
      k = 1 - k
      dir = -1
    }
    const g = group.current
    curve.getPointAt(k, g.position)
    const h = curve.getTangentAt(k)
    g.rotation.y = Math.atan2(-h.z * dir, h.x * dir)
    g.position.y = 0.42 + Math.sin(state.clock.elapsedTime * 1.4 + at * 9) * 0.05
  })

  return (
    <group ref={group}>
      <mesh geometry={hull} castShadow>
        <meshLambertMaterial vertexColors flatShading />
      </mesh>
      <mesh geometry={canvas} castShadow>
        <meshLambertMaterial color="#efe3c6" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={wake} renderOrder={2}>
        <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

export const Sails = () => COURSES.map((c, i) => <Sail key={i} {...c} />)

/* ------------------------------------------------------------------ gulls */

const GULLS = 11

export function Gulls() {
  const ref = useRef()
  const birds = useMemo(() => {
    const rand = rng(31)
    return Array.from({ length: GULLS }, (_, i) => ({
      cx: i < 7 ? 24 + rand() * 10 : 6 + rand() * 20,
      cz: i < 7 ? -16 + rand() * 8 : 28 + rand() * 6,
      r: 3 + rand() * 6,
      y: 7 + rand() * 5,
      w: (0.22 + rand() * 0.16) * (rand() > 0.5 ? 1 : -1),
      p: rand() * 9,
    }))
  }, [])
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GULLS * 18), 3))
    return g
  }, [])
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const a = geometry.attributes.position
    birds.forEach((b, i) => {
      const th = t * b.w + b.p
      const x = b.cx + Math.cos(th) * b.r
      const z = b.cz + Math.sin(th) * b.r
      const s = Math.sign(b.w)
      const [fx, fz] = [-Math.sin(th) * s, Math.cos(th) * s]
      // Beat, then glide.
      const beat = Math.sin(t * 9 + b.p) * Math.max(0, Math.sin(t * 0.7 + b.p))
      for (const side of [0, 1]) {
        const m = side ? 1 : -1
        const o = i * 6 + side * 3
        a.setXYZ(o, x + fx * 0.22, b.y, z + fz * 0.22)
        a.setXYZ(o + 1, x - fx * 0.2, b.y, z - fz * 0.2)
        a.setXYZ(o + 2, x - fz * m * 0.72 - fx * 0.12, b.y + 0.12 + beat * 0.4, z + fx * m * 0.72 - fz * 0.12)
      }
    })
    a.needsUpdate = true
  })
  return (
    <mesh ref={ref} geometry={geometry} frustumCulled={false} renderOrder={6}>
      <meshBasicMaterial color="#fbf8ef" side={THREE.DoubleSide} />
    </mesh>
  )
}

/* ---------------------------------------------------------------- pennons */

/** Purple over the land walls, one to every other tower. */
export function WallPennons() {
  return [0, 2, 4, 6, 8, 10].map((i) => {
    const z = LAND_WALL_FROM + ((LAND_WALL_TO - LAND_WALL_FROM) * (i + 0.5)) / 11.5
    return (
      <group key={i} position={[LAND_WALL_X, SHORE_Y + 3.2, z]}>
        <mesh position={[0, 0.8, 0]}>
          <cylinderGeometry args={[0.04, 0.05, 1.8, 5]} />
          <meshLambertMaterial color="#4a3a2a" />
        </mesh>
        <mesh position={[0.6, 1.36, 0]}>
          <planeGeometry args={[1.2, 0.56, 8, 1]} />
          <FlagMaterial color={PALETTE.byzantinePurple} width={1.2} />
        </mesh>
      </group>
    )
  })
}

/* ------------------------------------------------------------- place names */

/** Only places the model actually shows. */
const PLACES = [
  { name: 'Hagia Sophia', at: [24, 9.4, -1], size: 2.2 },
  { name: 'Hippodrome', at: [4, 5.4, 2], size: 1.7 },
  { name: 'Great Palace', at: [15.5, 4.4, 7.5], size: 1.6 },
  { name: 'Blachernae', at: [-27, 10.2, -16.5], size: 1.8 },
  { name: 'The Land Walls', at: [-37, 6, 9], size: 1.9 },
  { name: 'Galata', at: [15, 3.6, -31], size: 2.2 },
  { name: 'The Golden Horn', at: [9, 1, -18.6], size: 1.8, sea: true },
  { name: 'Sea of Marmara', at: [24, 1, 16.5], size: 2.1, sea: true },
  { name: 'The Bosphorus', at: [41.5, 1, -2.5], size: 1.5, sea: true },
]

export function PlaceNames() {
  // Drawn only once the hand has loaded, or the canvas falls back to Georgia
  // and keeps it.
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    const done = () => live && setReady(true)
    document.fonts.load('64px Hand').then(done, done)
    return () => {
      live = false
    }
  }, [])
  if (!ready) return null
  return PLACES.map((p) => <PlaceName key={p.name} {...p} />)
}

function PlaceName({ name, at, size, sea }) {
  const { texture, aspect } = useMemo(() => mapLabelTexture(name, sea), [name, sea])
  return (
    <sprite position={at} scale={[size * aspect, size, 1]} renderOrder={20}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
    </sprite>
  )
}
