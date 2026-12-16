/**
 * Mini orb 3D JARVIS (Three.js) — stato reactive: idle / thinking / listening / alert.
 */

import { useEffect, useRef } from 'react'
import * as THREE from 'three'

export type OrbState = 'idle' | 'thinking' | 'listening' | 'alert'

const COLORS: Record<OrbState, number> = {
  idle: 0xf0b90b,
  thinking: 0x3b82f6,
  listening: 0x22c55e,
  alert: 0xef4444,
}

export function JarvisOrb3D({
  state = 'idle',
  size = 56,
}: {
  state?: OrbState
  size?: number
}) {
  const mountRef = useRef<HTMLDivElement>(null)
  const stateRef = useRef<OrbState>(state)
  stateRef.current = state

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    const w = size
    const h = size
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
    camera.position.z = 3.2

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w, h)
    renderer.setClearColor(0x000000, 0)
    mount.appendChild(renderer.domElement)

    const group = new THREE.Group()
    scene.add(group)

    const geo = new THREE.IcosahedronGeometry(1, 3)
    const mat = new THREE.MeshStandardMaterial({
      color: COLORS.idle,
      emissive: COLORS.idle,
      emissiveIntensity: 0.35,
      metalness: 0.55,
      roughness: 0.25,
      wireframe: false,
    })
    const core = new THREE.Mesh(geo, mat)
    group.add(core)

    const wireGeo = new THREE.IcosahedronGeometry(1.08, 1)
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xf0b90b,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    })
    const shell = new THREE.Mesh(wireGeo, wireMat)
    group.add(shell)

    const ringGeo = new THREE.TorusGeometry(1.35, 0.02, 8, 64)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf0b90b,
      transparent: true,
      opacity: 0.45,
    })
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = Math.PI / 2.4
    group.add(ring)

    const light = new THREE.PointLight(0xffffff, 1.2, 20)
    light.position.set(2, 2, 3)
    scene.add(light)
    scene.add(new THREE.AmbientLight(0x404040, 0.6))

    let raf = 0
    const t0 = performance.now()

    const tick = () => {
      const t = (performance.now() - t0) / 1000
      const st = stateRef.current
      const col = COLORS[st] ?? COLORS.idle

      mat.color.setHex(col)
      mat.emissive.setHex(col)
      wireMat.color.setHex(col)
      ringMat.color.setHex(col)

      const spin =
        st === 'thinking' ? 1.8 : st === 'listening' ? 1.2 : st === 'alert' ? 2.4 : 0.45
      const pulse =
        st === 'thinking'
          ? 1 + Math.sin(t * 6) * 0.06
          : st === 'listening'
            ? 1 + Math.sin(t * 4) * 0.08
            : st === 'alert'
              ? 1 + Math.sin(t * 10) * 0.1
              : 1 + Math.sin(t * 2) * 0.03

      mat.emissiveIntensity =
        st === 'thinking' ? 0.55 + Math.sin(t * 5) * 0.2 : st === 'alert' ? 0.7 : 0.35

      core.scale.setScalar(pulse)
      shell.rotation.y = t * spin
      shell.rotation.x = t * spin * 0.4
      core.rotation.y = t * spin * 0.6
      ring.rotation.z = t * 0.5
      ring.scale.setScalar(0.95 + Math.sin(t * 3) * 0.04)

      renderer.render(scene, camera)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      geo.dispose()
      wireGeo.dispose()
      ringGeo.dispose()
      mat.dispose()
      wireMat.dispose()
      ringMat.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement)
      }
    }
  }, [size])

  return (
    <div
      ref={mountRef}
      className="relative shrink-0 rounded-full overflow-hidden"
      style={{ width: size, height: size }}
      title={`JARVIS · ${state}`}
      aria-hidden
    />
  )
}
