/**
 * Three small shader dressings on the stock materials. No texture maps: each
 * is a few lines worked out from position, so they cost no assets and no extra
 * draw calls.
 */

import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

const NOISE = `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
  }
`

/**
 * Weathered masonry.
 *
 * Vertex colours can shade a course up and down but not along its length: a
 * course is one box seventy units long. So the wall's age is worked out per
 * fragment instead — blocks that differ, joints between them, rain-streaks
 * under the parapet, moss and damp at the foot, and the putlog holes the
 * builders' scaffolding left. The fine detail fades with distance rather than
 * shimmering.
 */
export const MASONRY = (() => {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 vStone;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vStone = (modelMatrix * vec4(position, 1.0)).xyz;'
      )
    shader.fragmentShader =
      `varying vec3 vStone;\n${NOISE}` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 n = normalize(cross(dFdx(vStone), dFdy(vStone)));
          float upright = 1.0 - smoothstep(0.5, 0.75, abs(n.y));
          float u = abs(n.x) > abs(n.z) ? vStone.z : vStone.x;
          float y = vStone.y;
          float near = 1.0 - smoothstep(0.10, 0.34, max(fwidth(u), fwidth(y)));
          float row = floor(y / 0.34);
          float along = u / 0.86 + h21(vec2(row, 3.0)) * 7.0;
          float block = h21(vec2(floor(along), row));
          vec3 c = diffuseColor.rgb;
          c *= 1.0 + (block - 0.5) * 0.26 * upright;
          c = mix(c, c * vec3(1.05, 0.98, 0.86), step(0.82, block) * upright);
          // Joints, only while there are pixels enough to draw them.
          float j = min(fract(along), 1.0 - fract(along)) * 0.86;
          float k = min(fract(y / 0.34), 1.0 - fract(y / 0.34)) * 0.34;
          c *= 1.0 - 0.26 * near * upright * (1.0 - smoothstep(0.0, 0.045, min(j, k)));
          // Rain running down from the wall head: long, thin and uneven.
          float run = vnoise(vec2(u * 1.7, y * 0.12)) * vnoise(vec2(u * 5.3, y * 0.3));
          c *= 1.0 - 0.42 * upright * smoothstep(0.30, 0.62, run);
          // Broad patches: old repairs, sun and soot.
          c *= 0.90 + 0.20 * vnoise(vec2(u * 0.22, y * 0.35) + 9.0);
          // Green at the foot.
          float foot = (1.0 - smoothstep(0.1, 1.5, y)) * vnoise(vec2(u * 0.9, y * 1.4));
          c = mix(c, vec3(0.19, 0.22, 0.09), foot * 0.62 * upright);
          // Putlog holes, in the rows the scaffold stood.
          vec2 g = vec2(u / 2.3, (y - 0.9) / 2.04);
          vec2 d = abs(fract(g) - 0.5) * vec2(2.3, 2.04);
          float hole = (1.0 - smoothstep(0.05, 0.10, max(d.x, d.y))) * step(0.35, h21(floor(g)));
          c *= 1.0 - 0.72 * hole * upright * step(1.2, y);
          diffuseColor.rgb = c;
        }`
      )
  }
  return m
})()

/** Shared, so it is attached as a primitive and never disposed with a screen. */
export const MasonryMaterial = () => <primitive object={MASONRY} attach="material" />

/**
 * Cloth on a staff: pinned at its left edge, rippling more toward the fly.
 * `width` is the flag's own width; the plane needs a few segments across.
 */
export function FlagMaterial({ map = null, color = '#ffffff', width = 1, speed = 5 }) {
  const time = useMemo(() => ({ value: Math.random() * 10 }), [])
  const material = useMemo(() => {
    const m = new THREE.MeshBasicMaterial({ map, color, side: THREE.DoubleSide, toneMapped: false })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time
      shader.uniforms.uWide = { value: width }
      shader.vertexShader =
        'uniform float uTime;\nuniform float uWide;\nvarying float vFold;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float fly = clamp(position.x / uWide + 0.5, 0.0, 1.0);
          float wave = sin(fly * 7.5 - uTime + position.y * 1.5 / uWide);
          transformed.z += wave * fly * uWide * 0.16;
          transformed.y += sin(fly * 5.0 - uTime * 0.8) * fly * uWide * 0.05;
          vFold = 1.0 + cos(fly * 7.5 - uTime) * 0.20 * fly;`
        )
      shader.fragmentShader =
        'varying float vFold;\n' +
        shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vFold;')
    }
    return m
  }, [map, color, width, time])
  useEffect(() => () => material.dispose(), [material])
  useFrame((_, delta) => {
    time.value += delta * speed
  })
  return <primitive object={material} attach="material" />
}

/**
 * The sea seen from high up: a slow broken ripple, and the sun's road across
 * it. The camera there is orthographic, so a real highlight would light the
 * whole sheet at once or not at all; the glitter is confined to a band instead.
 */
export function SeaMaterial({ color }) {
  const time = useMemo(() => ({ value: 0 }), [])
  const material = useMemo(() => {
    const m = new THREE.MeshLambertMaterial({ color })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time
      shader.vertexShader =
        'varying vec3 vSea;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vSea = (modelMatrix * vec4(position, 1.0)).xyz;'
        )
      shader.fragmentShader =
        `uniform float uTime;\nvarying vec3 vSea;\n${NOISE}` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            vec2 p = vSea.xz;
            float broad = vnoise(p * 0.07 + uTime * 0.02);
            float fine = vnoise(vec2(p.x * 1.5 + uTime * 0.4, p.y * 4.2 - uTime * 0.25))
                       * vnoise(vec2(p.x * 2.6 - uTime * 0.35, p.y * 6.4 + uTime * 0.3));
            diffuseColor.rgb *= 0.86 + broad * 0.30;
            diffuseColor.rgb += vec3(0.03, 0.055, 0.055) * smoothstep(0.36, 0.7, fine);
            float road = exp(-pow((p.x + p.y * 0.75 - 22.0) / 24.0, 2.0)) * smoothstep(14.0, 34.0, p.y);
            diffuseColor.rgb += vec3(1.0, 0.80, 0.48) * road * (0.07 + 0.42 * smoothstep(0.42, 0.75, fine));
          }`
        )
    }
    return m
  }, [color, time])
  useEffect(() => () => material.dispose(), [material])
  useFrame((_, delta) => {
    time.value += delta
  })
  return <primitive object={material} attach="material" />
}
