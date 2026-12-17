/**
 * OrbitTerrainBackground — custom GLSL terrain (TONNE-inspired, NACS fuchsia).
 *
 * Shader features:
 *  - domain-warped FBM displacement
 *  - analytic normals from height field
 *  - flow veins + heat ridges
 *  - dual scan beams + soft orbital ring
 *  - atmospheric falloff + rim light
 *  - additive hotspot points
 *
 * Pauses when tab hidden. Desktop-first.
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
const FUCHSIA_DEEP = new THREE.Color('#86198F')
const FUCHSIA_HOT = new THREE.Color('#F5D0FE')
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
    scene.fog = new THREE.FogExp2(0x05060a, strong ? 0.038 : 0.055)

    const camera = new THREE.PerspectiveCamera(40, w0 / h0, 0.1, 140)
    camera.position.set(0, 4.6, 10.2)
    camera.lookAt(0, 0.15, 0)

    // Shared noise helpers (vertex + fragment)
    const NOISE_GLSL = /* glsl */ `
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
        for (int i = 0; i < 5; i++) {
          v += a * valueNoise(p);
          p = m * p;
          a *= 0.5;
        }
        return v;
      }
      // Domain-warped height: more organic ridges (lava / orbital topography)
      float terrainHeight(vec2 xz, float t) {
        vec2 p = xz * 0.28;
        vec2 q = vec2(
          fbm(p + vec2(0.0, t * 0.035)),
          fbm(p + vec2(5.2, 1.3) - t * 0.028)
        );
        vec2 r = vec2(
          fbm(p + 1.7 * q + vec2(1.7, 9.2) + t * 0.02),
          fbm(p + 1.7 * q + vec2(8.3, 2.8) - t * 0.018)
        );
        float n = fbm(p + 2.4 * r);
        float ridge = 1.0 - abs(fbm(p * 1.8 - t * 0.025) * 2.0 - 1.0);
        ridge = pow(ridge, 2.2);
        return n * 1.15 + ridge * 0.85;
      }
    `

    const SEG = strong ? 128 : 80
    const geo = new THREE.PlaneGeometry(32, 32, SEG, SEG)
    geo.rotateX(-Math.PI / 2)

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFuchsia: { value: FUCHSIA },
        uFuchsiaDeep: { value: FUCHSIA_DEEP },
        uFuchsiaHot: { value: FUCHSIA_HOT },
        uVoid: { value: VOID },
        uScan: { value: 0 },
        uScan2: { value: 0 },
        uStrong: { value: strong ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorld;
        varying float vElev;
        varying vec3 vNormalW;

        ${NOISE_GLSL}

        void main() {
          vec3 p = position;
          float e = terrainHeight(p.xz, uTime);
          p.y += e;

          // Analytic normal from finite differences on the same height field
          float eps = 0.12;
          float hx = terrainHeight(p.xz + vec2(eps, 0.0), uTime);
          float hz = terrainHeight(p.xz + vec2(0.0, eps), uTime);
          vec3 n = normalize(vec3(e - hx, eps, e - hz));

          vElev = e;
          vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vNormalW = normalize(mat3(modelMatrix) * n);

          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uFuchsia;
        uniform vec3 uFuchsiaDeep;
        uniform vec3 uFuchsiaHot;
        uniform vec3 uVoid;
        uniform float uTime;
        uniform float uScan;
        uniform float uScan2;
        uniform float uStrong;
        varying vec3 vWorld;
        varying float vElev;
        varying vec3 vNormalW;

        ${NOISE_GLSL}

        void main() {
          float h = smoothstep(0.2, 1.85, vElev);

          // Base topography color
          vec3 deep = mix(uVoid, uFuchsiaDeep * 0.45, h * 0.7);
          vec3 mid = mix(uFuchsiaDeep, uFuchsia, smoothstep(0.35, 1.1, h));
          vec3 col = mix(deep, mid, h);

          // Flow veins (animated noise isolines)
          vec2 flowUv = vWorld.xz * 0.55 + vec2(uTime * 0.03, -uTime * 0.02);
          float flow = fbm(flowUv);
          float vein = smoothstep(0.42, 0.5, flow) * (1.0 - smoothstep(0.5, 0.58, flow));
          col += uFuchsia * vein * (0.35 + 0.4 * uStrong) * (0.4 + h);

          // Heat ridges on peaks
          float peak = smoothstep(0.9, 1.55, vElev);
          col = mix(col, uFuchsiaHot * 0.85, peak * 0.35 * (0.5 + 0.5 * uStrong));

          // Dual scan beams (primary + softer secondary)
          float d1 = abs(vWorld.z - uScan);
          float d2 = abs(vWorld.z - uScan2);
          float beam1 = exp(-d1 * d1 * 3.2);
          float beam2 = exp(-d2 * d2 * 1.4) * 0.45;
          col += uFuchsia * (beam1 * 0.95 + beam2 * 0.55) * (0.5 + 0.5 * uStrong);

          // Soft orbital ring
          float ringR = length(vWorld.xz);
          float ring = exp(-pow(ringR - 6.2, 2.0) * 1.8);
          col += uFuchsia * ring * 0.22 * (0.4 + 0.6 * uStrong);

          // Micro grid (very subtle)
          float gx = abs(fract(vWorld.x * 0.5) - 0.5);
          float gz = abs(fract(vWorld.z * 0.5) - 0.5);
          float grid = (1.0 - smoothstep(0.0, 0.035, min(gx, gz))) * 0.08 * uStrong;
          col += uFuchsia * grid * h;

          // Rim / fresnel from analytic normal
          vec3 viewDir = normalize(cameraPosition - vWorld);
          float rim = pow(1.0 - max(dot(normalize(vNormalW), viewDir), 0.0), 3.0);
          col += uFuchsiaHot * rim * 0.28 * (0.5 + 0.5 * uStrong);

          // Distance falloff (keeps edges dark)
          float fall = 1.0 - smoothstep(7.0, 16.0, length(vWorld.xz));
          col *= 0.28 + 0.72 * fall;

          // Slight vertical haze
          col = mix(col, uVoid, 0.12);

          float alpha = 0.94;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: true,
    })

    const terrain = new THREE.Mesh(geo, mat)
    scene.add(terrain)

    // --- Atmosphere haze plane (simple fullscreen-ish soft layer) ---
    const hazeGeo = new THREE.PlaneGeometry(40, 20)
    const hazeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFuchsia: { value: FUCHSIA },
        uStrong: { value: strong ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uFuchsia;
        uniform float uStrong;
        varying vec2 vUv;
        void main() {
          vec2 uv = vUv - 0.5;
          float d = length(uv * vec2(1.0, 1.4));
          float pulse = 0.5 + 0.5 * sin(uTime * 0.35);
          float glow = exp(-d * d * 4.5) * (0.12 + 0.1 * uStrong) * (0.85 + 0.15 * pulse);
          gl_FragColor = vec4(uFuchsia * glow, glow);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const haze = new THREE.Mesh(hazeGeo, hazeMat)
    haze.position.set(0, 3.2, -2)
    haze.rotation.x = -0.25
    scene.add(haze)

    // Hotspot particles
    const dotCount = strong ? 64 : 36
    const dotGeo = new THREE.BufferGeometry()
    const positions = new Float32Array(dotCount * 3)
    const phases = new Float32Array(dotCount)
    for (let i = 0; i < dotCount; i++) {
      const a = (i / dotCount) * Math.PI * 2 + (i % 3) * 0.4
      const r = 2.4 + (i % 7) * 0.95
      positions[i * 3] = Math.cos(a) * r
      positions[i * 3 + 1] = 0.35 + (i % 5) * 0.12
      positions[i * 3 + 2] = Math.sin(a) * r * 0.88
      phases[i] = Math.random() * Math.PI * 2
    }
    dotGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    dotGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))

    const dotsMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: FUCHSIA_HOT },
        uStrong: { value: strong ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.8 + aPhase) * 0.12;
          vAlpha = 0.55 + 0.45 * sin(uTime * 1.2 + aPhase);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (strongSize()) * (300.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
        float strongSize() {
          return 2.8;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uStrong;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (d > 0.5) discard;
          float g = exp(-d * d * 10.0);
          gl_FragColor = vec4(uColor, g * vAlpha * (0.55 + 0.35 * uStrong));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })

    // Fix: vertex shader referenced strongSize incorrectly for soft mode — bake size in uniform
    dotsMat.vertexShader = /* glsl */ `
      attribute float aPhase;
      uniform float uTime;
      uniform float uStrong;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.8 + aPhase) * 0.12;
        vAlpha = 0.55 + 0.45 * sin(uTime * 1.2 + aPhase);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float sz = mix(2.0, 3.2, uStrong);
        gl_PointSize = sz * (280.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `

    const dots = new THREE.Points(dotGeo, dotsMat)
    scene.add(dots)

    scene.add(new THREE.AmbientLight(0x1a0a22, 0.5))
    const key = new THREE.PointLight(0xe879f9, strong ? 1.5 : 0.95, 45)
    key.position.set(0, 6.5, 2)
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
      mat.uniforms.uScan.value = Math.sin(t * 0.16) * 8.0
      mat.uniforms.uScan2.value = Math.sin(t * 0.11 + 1.7) * 6.5

      hazeMat.uniforms.uTime.value = t
      dotsMat.uniforms.uTime.value = t

      camera.position.x = Math.sin(t * 0.06) * 1.25
      camera.position.y = 4.4 + Math.sin(t * 0.09) * 0.28
      camera.position.z = 10.0 + Math.cos(t * 0.05) * 0.45
      camera.lookAt(0, 0.12, 0)

      dots.rotation.y = t * 0.035
      key.intensity = (strong ? 1.35 : 0.9) + Math.sin(t * 0.4) * 0.15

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
      hazeGeo.dispose()
      hazeMat.dispose()
      dotGeo.dispose()
      dotsMat.dispose()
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
