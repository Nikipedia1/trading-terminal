/**
 * Scene 3D JARVIS: Orb · Candles · Globe (Three.js).
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Candle } from '@/types'
import { useMarketStore } from '@/stores/marketStore'
import { useThemeStore } from '@/stores/themeStore'
import { VIZ3D_THEMES } from '@/analysis/viz3d/themes'

export type JarvisSceneMode = 'orb' | 'candles' | 'globe'

function hexNum(hex: string): number {
  const h = hex.replace('#', '').slice(0, 6)
  return parseInt(h, 16)
}

export function JarvisScene3D({
  mode,
  state = 'idle',
  height = 150,
}: {
  mode: JarvisSceneMode
  state?: 'idle' | 'thinking' | 'listening' | 'alert'
  height?: number
}) {
  const mountRef = useRef<HTMLDivElement>(null)
  const candles = useMarketStore((s) => s.candles)
  const symbol = useMarketStore((s) => s.symbol)
  const themeId = useThemeStore((s) => s.themeId)
  const theme = VIZ3D_THEMES[themeId] ?? VIZ3D_THEMES.desk
  const slice = useMemo(() => candles.slice(-40), [candles])

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    const w = mount.clientWidth || 280
    const h = height
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(hexNum(theme.bg))

    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 200)
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w, h)
    mount.innerHTML = ''
    mount.appendChild(renderer.domElement)

    const light = new THREE.PointLight(0xffffff, 1.3, 50)
    light.position.set(4, 6, 8)
    scene.add(light)
    scene.add(new THREE.AmbientLight(0x8899aa, 0.55))

    const group = new THREE.Group()
    scene.add(group)

    const accent = hexNum(theme.accent)
    const buy = hexNum(theme.buy)
    const sell = hexNum(theme.sell)

    if (mode === 'orb') {
      camera.position.set(0, 0.2, 3.4)
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1, 3),
        new THREE.MeshStandardMaterial({
          color: accent,
          emissive: accent,
          emissiveIntensity: 0.4,
          metalness: 0.6,
          roughness: 0.25,
        })
      )
      const shell = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.12, 1),
        new THREE.MeshBasicMaterial({
          color: accent,
          wireframe: true,
          transparent: true,
          opacity: 0.25,
        })
      )
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.4, 0.025, 8, 64),
        new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.5 })
      )
      ring.rotation.x = Math.PI / 2.3
      group.add(core, shell, ring)

      let raf = 0
      const t0 = performance.now()
      const tick = () => {
        const t = (performance.now() - t0) / 1000
        const spin = state === 'thinking' ? 1.8 : state === 'listening' ? 1.3 : 0.5
        core.rotation.y = t * spin
        shell.rotation.y = -t * spin * 0.7
        shell.rotation.x = t * 0.3
        ring.rotation.z = t * 0.4
        const pulse =
          state === 'thinking' ? 1 + Math.sin(t * 6) * 0.07 : 1 + Math.sin(t * 2) * 0.03
        core.scale.setScalar(pulse)
        renderer.render(scene, camera)
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      return () => {
        cancelAnimationFrame(raf)
        renderer.dispose()
        mount.innerHTML = ''
      }
    }

    if (mode === 'candles') {
      camera.position.set(0, 2.2, 6.5)
      camera.lookAt(0, 0.5, 0)
      const bars = slice.length ? slice : demoCandles()
      const closes = bars.map((c) => c.close)
      const min = Math.min(...closes)
      const max = Math.max(...closes)
      const span = max - min || 1
      bars.forEach((c, i) => {
        const x = (i - bars.length / 2) * 0.22
        const body = Math.max(0.08, (Math.abs(c.close - c.open) / span) * 2.2)
        const y0 = ((Math.min(c.open, c.close) - min) / span) * 2.2
        const up = c.close >= c.open
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, body, 0.14),
          new THREE.MeshStandardMaterial({
            color: up ? buy : sell,
            metalness: 0.3,
            roughness: 0.4,
          })
        )
        mesh.position.set(x, y0 + body / 2, 0)
        group.add(mesh)
        const wickH = Math.max(0.05, ((c.high - c.low) / span) * 2.2)
        const wick = new THREE.Mesh(
          new THREE.BoxGeometry(0.03, wickH, 0.03),
          new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
        )
        wick.position.set(x, ((c.low - min) / span) * 2.2 + wickH / 2, 0)
        group.add(wick)
      })
      const grid = new THREE.GridHelper(10, 20, 0x334155, 0x1e293b)
      grid.position.y = 0
      scene.add(grid)

      let raf = 0
      const t0 = performance.now()
      const tick = () => {
        const t = (performance.now() - t0) / 1000
        group.rotation.y = Math.sin(t * 0.25) * 0.15
        renderer.render(scene, camera)
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      return () => {
        cancelAnimationFrame(raf)
        renderer.dispose()
        mount.innerHTML = ''
      }
    }

    // globe
    camera.position.set(0, 0.4, 3.6)
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 32, 32),
      new THREE.MeshStandardMaterial({
        color: 0x0b1220,
        emissive: accent,
        emissiveIntensity: 0.12,
        metalness: 0.5,
        roughness: 0.45,
      })
    )
    const wire = new THREE.Mesh(
      new THREE.SphereGeometry(1.18, 16, 16),
      new THREE.MeshBasicMaterial({
        color: accent,
        wireframe: true,
        transparent: true,
        opacity: 0.22,
      })
    )
    group.add(sphere, wire)
    // market dots
    const dotGeo = new THREE.SphereGeometry(0.03, 8, 8)
    for (let i = 0; i < 48; i++) {
      const phi = Math.acos(2 * Math.random() - 1)
      const theta = Math.random() * Math.PI * 2
      const r = 1.2
      const dot = new THREE.Mesh(
        dotGeo,
        new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? buy : accent })
      )
      dot.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta)
      )
      group.add(dot)
    }

    let raf = 0
    const t0 = performance.now()
    const tick = () => {
      const t = (performance.now() - t0) / 1000
      group.rotation.y = t * 0.35
      group.rotation.x = Math.sin(t * 0.2) * 0.1
      renderer.render(scene, camera)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      renderer.dispose()
      mount.innerHTML = ''
    }
  }, [mode, state, height, themeId, theme.bg, theme.accent, theme.buy, theme.sell, slice, symbol])

  return (
    <div
      ref={mountRef}
      className="w-full rounded-lg border border-[#2b3139]/80 overflow-hidden"
      style={{ height }}
    />
  )
}

function demoCandles(): Candle[] {
  const out: Candle[] = []
  let p = 100
  const now = Date.now()
  for (let i = 0; i < 32; i++) {
    const o = p
    const c = p + (Math.random() - 0.48) * 3
    const h = Math.max(o, c) + Math.random()
    const l = Math.min(o, c) - Math.random()
    out.push({ time: now - (32 - i) * 60_000, open: o, high: h, low: l, close: c, volume: 1 })
    p = c
  }
  return out
}

export function JarvisSceneToolbar({
  mode,
  onMode,
}: {
  mode: JarvisSceneMode
  onMode: (m: JarvisSceneMode) => void
}) {
  const items: { id: JarvisSceneMode; label: string }[] = [
    { id: 'orb', label: 'Orb' },
    { id: 'candles', label: 'Candles 3D' },
    { id: 'globe', label: 'Globe' },
  ]
  return (
    <div className="flex gap-1 px-2 py-1">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => onMode(it.id)}
          className={`text-[10px] px-2 py-0.5 rounded-md border ${
            mode === it.id
              ? 'border-[#f0b90b]/50 text-[#f0b90b] bg-[#f0b90b]/10'
              : 'border-[#2b3139] text-[#848e9c]'
          }`}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}
