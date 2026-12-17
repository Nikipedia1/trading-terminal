/**
 * OrbitTerrainBackground — cinematic WebGL ground + scan (TONNE-inspired).
 * Strong fuchsia heat, slow drift, horizontal scan line. Desktop-first; pauses when tab hidden.
 */
import { useEffect, useRef } from 'react'
import * as THREE from 'three'

export type OrbitTerrainIntensity = 'soft' | 'strong'

type Props = {
  className?: string
  intensity?: OrbitTerrainIntensity
  /** Extra CSS opacity on the canvas wrapper (0–1) */
  opacity?: number
}

const FUCHSIA = new THREE.Color('#E879F9')
const FUCHSIA_DEEP = new THREE.Color('#A21CAF')
const VOID = new THREE.Color('#05060A')

export function OrbitTerrainBackground({
  className = '',
  intensity = 'strong',
  opacity = 1,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    const strong = intensity === 'strong'
    const w0 = mount.clientWidth || window.innerWidth
    const h0 = mount.clientHeight || window.innerHeight

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setSize(w0, h0, false)
    renderer.setClearColor(0x000000, 0)
    renderer.domElement.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none'
    mount.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.fog = new THREE.FogExp2(0x05060a, strong ? 0.045 : 0.06)

    const camera = new THREE.PerspectiveCamera(42, w0 / h0, 0.1, 120)
    camera.position.set(0, 4.2, 9.5)
    camera.lookAt(0, 0.2, 0)

    // --- Terrain (displaced plane) ---
    const SEG = strong ? 96 : 64
    const geo = new THREE.PlaneGeometry(28, 28, SEG, SEG)
    geo.rotateX(-Math.PI / 2)

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFuchsia: { value: FUCHSIA },
        uFuchsiaDeep: { value: FUCHSIA_DEEP },
        uVoid: { value: VOID },
        uScan: { value: 0 },
        uStrong: { value: strong ? 1 : 0 },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vPos;
        varying float vElev;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p *= 2.05;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 p = position;
          float n = fbm(p.xz * 0.35 + uTime * 0.04);
          float ridge = abs(fbm(p.xz * 0.9 - uTime * 0.02) - 0.5) * 2.0;
          float elev = n * 1.35 + ridge * 0.55;
          p.y += elev;
          vElev = elev;
          vPos = p;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uFuchsia;
        uniform vec3 uFuchsiaDeep;
        uniform vec3 uVoid;
        uniform float uTime;
        uniform float uScan;
        uniform float uStrong;
        varying vec3 vPos;
        varying float vElev;

        void main() {
          float h = smoothstep(0.15, 1.6, vElev);
          vec3 base = mix(uVoid, uFuchsiaDeep * 0.35, h * 0.55);
          vec3 hot = mix(uFuchsiaDeep, uFuchsia, h);
          float veins = smoothstep(0.45, 0.95, h);
          vec3 col = mix(base, hot, veins * (0.55 + 0.35 * uStrong));

          // horizontal scan beam
          float dist = abs(vPos.z - uScan);
          float beam = exp(-dist * dist * 2.8) * (0.55 + 0.45 * uStrong);
          col += uFuchsia * beam * 0.85;

          // soft grid veins
          float gx = abs(fract(vPos.x * 0.45) - 0.5);
          float gz = abs(fract(vPos.z * 0.45) - 0.5);
          float grid = (1.0 - smoothstep(0.0, 0.04, min(gx, gz))) * 0.12 * uStrong;
          col += uFuchsia * grid * h;

          // vignette-ish falloff by distance from origin
          float fall = 1.0 - smoothstep(6.0, 14.0, length(vPos.xz));
          col *= 0.35 + 0.65 * fall;

          float alpha = 0.92;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: true,
    })

    const terrain = new THREE.Mesh(geo, mat)
    scene.add(terrain)

    // Glow dots (orbital markers)
    const dotCount = strong ? 48 : 28
    const dotGeo = new THREE.BufferGeometry()
    const positions = new Float32Array(dotCount * 3)
    for (let i = 0; i < dotCount; i++) {
      const a = (i / dotCount) * Math.PI * 2
      const r = 3 + (i % 5) * 1.1
      positions[i * 3] = Math.cos(a) * r
      positions[i * 3 + 1] = 0.4 + (i % 3) * 0.15
      positions[i * 3 + 2] = Math.sin(a) * r * 0.85
    }
    dotGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const dots = new THREE.Points(
      dotGeo,
      new THREE.PointsMaterial({
        color: 0xe879f9,
        size: strong ? 0.08 : 0.055,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
    scene.add(dots)

    // Ambient fill
    scene.add(new THREE.AmbientLight(0x1a0a22, 0.6))
    const key = new THREE.PointLight(0xe879f9, strong ? 1.4 : 0.9, 40)
    key.position.set(0, 6, 2)
    scene.add(key)

    let raf = 0
    let running = true
    const clock = new THREE.Clock()

    const onVis = () => {
      running = document.visibilityState === 'visible'
      if (running) clock.start()
    }
    document.addEventListener('visibilitychange', onVis)

    const onResize = () => {
      const w = mount.clientWidth || window.innerWidth
      const h = mount.clientHeight || window.innerHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
    }
    window.addEventListener('resize', onResize)

    const tick = () => {
      raf = requestAnimationFrame(tick)
      if (!running) return
      const t = clock.getElapsedTime()
      mat.uniforms.uTime.value = t
      // slow scan from -8 → 8
      mat.uniforms.uScan.value = Math.sin(t * 0.18) * 7.5

      // gentle camera drift
      camera.position.x = Math.sin(t * 0.07) * 1.15
      camera.position.y = 4.0 + Math.sin(t * 0.11) * 0.25
      camera.position.z = 9.2 + Math.cos(t * 0.06) * 0.4
      camera.lookAt(0, 0.15, 0)

      dots.rotation.y = t * 0.04
      renderer.render(scene, camera)
    }
    tick()

    return () => {
      running = false
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('resize', onResize)
      geo.dispose()
      mat.dispose()
      dotGeo.dispose()
      ;(dots.material as THREE.Material).dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement)
      }
    }
  }, [intensity])

  return (
    <div
      ref={mountRef}
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      style={{ opacity }}
      aria-hidden
    />
  )
}
