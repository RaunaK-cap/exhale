import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  IcosahedronGeometry,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { Breath } from '../lib/breath'
import { camera as cameraConfig, halfHeight, orbRadius } from '../lib/layout'
import type { SkyStar } from '../lib/sky'
import type { Theme } from '../lib/themes'
import * as shaders from './shaders'
import { createShards } from './shards'
import { createTextDust, GRAIN_SPACING } from './textDust'

const BACKDROP_STARS = 900
const SMALLEST_ORB = 0.68
/** How long the crack takes to cross the shell. Matches SWEEP in the shaders. */
const SWEEP_SECONDS = 0.7
/** When the shell starts closing over the landed grains, and how long it takes. */
const CLOSE_AFTER_SECONDS = 2.2
const CLOSE_SECONDS = 0.9
const WHOLE_AFTER_SECONDS = 4
/** A shatter clock value at which every grain has long since arrived. */
const LONG_SCATTERED = 60
/** Gives the opening page dust in both of the theme’s colours. */
const OPENING_PROGRESS = 0.6

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
const smooth = (t: number) => t * t * (3 - 2 * t)

/** scattered → gathering → whole → scattered */
type Mode = 'scattered' | 'gathering' | 'whole'

/** Draws the orb, the words and the sky. It holds no session logic. */
export class OrbScene {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(cameraConfig.fov, 1, 0.1, 60)
  private uniforms = {
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uPixelRatio: { value: 1 },
    uProgress: { value: 0 },
    uCharge: { value: 0 },
    uAppear: { value: 0 },
    uScale: { value: 1 },
    uOrbSize: { value: 1 },
    uPointSize: { value: 1 },
    uTravel: { value: 1 },
    uShatter: { value: LONG_SCATTERED },
    uGather: { value: 0 },
    uGone: { value: 1 },
    uGlow: { value: 0 },
    uFlow: { value: 0 },
    uReduced: { value: 0 },
    uView: { value: new Vector2(1, 1) },
    uDeepStart: { value: new Vector3() },
    uDeepEnd: { value: new Vector3() },
    uBodyStart: { value: new Vector3() },
    uBodyEnd: { value: new Vector3() },
    uHotStart: { value: new Vector3() },
    uHotEnd: { value: new Vector3() },
    uHazeStart: { value: new Vector3() },
    uHazeEnd: { value: new Vector3() },
    uCameraDistance: { value: cameraConfig.distance },
  }
  private orb: Mesh<IcosahedronGeometry, ShaderMaterial>
  private glow: Mesh<PlaneGeometry, ShaderMaterial>
  private sky: Points<BufferGeometry, ShaderMaterial>
  private shards: Points<BufferGeometry, ShaderMaterial>
  private dust: Points<BufferGeometry, ShaderMaterial>
  private stars: SkyStar[] = []
  private thought = ''
  private radius = 1
  private halfWidth = 1
  private mode: Mode = 'scattered'
  private flowSpeed = 1
  private scatteredProgress = OPENING_PROGRESS
  private pulse = 0
  private pointer = { x: 0, y: 0 }
  private container: HTMLElement
  private reducedMotion: boolean

  constructor(container: HTMLElement, reducedMotion: boolean, theme: Theme) {
    this.container = container
    this.reducedMotion = reducedMotion
    this.uniforms.uTravel.value = reducedMotion ? 0.12 : 1
    this.uniforms.uReduced.value = reducedMotion ? 1 : 0
    this.applyTheme(theme)

    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' })
    this.renderer.setClearColor(0x060a16)
    container.append(this.renderer.domElement)

    const backdropGeometry = new BufferGeometry()
    backdropGeometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    )
    const backdrop = new Mesh(
      backdropGeometry,
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: shaders.nebulaVertex,
        fragmentShader: shaders.nebulaFragment,
        depthTest: false,
        depthWrite: false,
      }),
    )
    backdrop.frustumCulled = false
    backdrop.renderOrder = -1

    this.orb = new Mesh(
      new IcosahedronGeometry(1, 40),
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: shaders.orbVertex,
        fragmentShader: shaders.orbFragment,
        transparent: true,
        side: DoubleSide,
      }),
    )
    this.orb.renderOrder = 2

    this.glow = new Mesh(
      new PlaneGeometry(2, 2),
      this.additive(shaders.glowVertex, shaders.glowFragment),
    )
    this.glow.renderOrder = 1

    this.sky = this.points(new BufferGeometry(), shaders.starVertex, shaders.starFragment)

    this.shards = this.points(createShards(), shaders.shardVertex, shaders.shardFragment)
    this.shards.renderOrder = 4
    this.shards.material.depthTest = false

    this.dust = this.points(new BufferGeometry(), shaders.dustVertex, shaders.dustFragment)
    this.dust.renderOrder = 3
    this.dust.material.depthTest = false
    this.dust.visible = false

    this.scene.add(backdrop, this.createBackdropStars(), this.sky, this.glow, this.orb)
    this.scene.add(this.shards, this.dust)
    this.resize()
    // Build every shader up front, so pressing start doesn't stutter.
    this.renderer.compile(this.scene, this.camera)
  }

  resize() {
    const width = this.container.clientWidth || 1
    const height = this.container.clientHeight || 1
    const pixelRatio = Math.min(window.devicePixelRatio, 2)
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()

    this.halfWidth = halfHeight * this.camera.aspect
    this.radius = orbRadius(width, height)
    this.uniforms.uView.value.set(this.halfWidth, halfHeight)
    this.uniforms.uAspect.value = this.camera.aspect
    this.uniforms.uPixelRatio.value = pixelRatio
    const pixelsPerUnit = (height * pixelRatio) / (halfHeight * 2)
    this.uniforms.uPointSize.value = GRAIN_SPACING * this.radius * pixelsPerUnit * 1.7
    this.setStars(this.stars)
    if (this.thought) this.setThought(this.thought)
  }

  setPointer(x: number, y: number) {
    this.pointer = { x, y }
  }

  /** A small flicker, used while typing. */
  nudge() {
    this.pulse = Math.min(0.5, this.pulse + 0.18)
  }

  setThought(thought: string) {
    this.clearThought()
    this.thought = thought
    this.dust.geometry = createTextDust(thought, this.radius)
    this.dust.visible = true
  }

  /** While the dust is out, the last star fades in rather than popping up. */
  setStars(stars: SkyStar[]) {
    this.stars = stars
    const positions = new Float32Array(stars.length * 3)
    const sizes = new Float32Array(stars.length)
    const seeds = new Float32Array(stars.length)
    stars.forEach((star, i) => {
      positions[i * 3] = star.x * this.halfWidth
      positions[i * 3 + 1] = star.y * halfHeight
      const seed = Math.abs(star.x * 7.31 + star.y * 3.77) % 1
      sizes[i] = 13 + seed * 6
      seeds[i] = seed
    })
    this.sky.geometry.dispose()
    this.sky.geometry = this.starGeometry(positions, sizes, seeds)
    if (this.mode === 'scattered' && stars.length > 0) {
      this.sky.geometry.getAttribute('aFresh').setX(stars.length - 1, 1)
    }
  }

  /** Breaks the orb apart and scatters it across the page. */
  shatter() {
    this.mode = 'scattered'
    this.scatteredProgress = 1
    this.uniforms.uShatter.value = 0
  }

  /** Pulls the drifting grains together into a new, whole orb. */
  gather() {
    this.clearThought()
    this.mode = 'gathering'
    this.uniforms.uGather.value = 0
  }

  /** Skips straight to a whole orb. */
  reset() {
    this.clearThought()
    this.uniforms.uAppear.value = 0
    this.becomeWhole()
  }

  render(dt: number, breath: Breath) {
    const u = this.uniforms
    u.uTime.value += this.reducedMotion ? dt * 0.25 : dt
    u.uAppear.value = Math.min(1, u.uAppear.value + dt / 1.6)
    this.advance(dt)
    this.pulse *= Math.exp(-dt * 3)
    u.uCharge.value = Math.max(breath.charge, this.pulse)
    const progress = this.shownProgress(breath.progress)
    u.uProgress.value = progress
    const erosion = progress * progress * 0.55
    if (this.mode === 'whole') {
      u.uGone.value = erosion
      u.uGlow.value = 1
    } else if (this.mode === 'scattered') {
      u.uGone.value = Math.max(erosion, Math.min(1, u.uShatter.value / SWEEP_SECONDS))
      u.uGlow.value = Math.exp(-u.uShatter.value * 1.6)
    } else {
      u.uGone.value = 1 - clamp01((u.uGather.value - CLOSE_AFTER_SECONDS) / CLOSE_SECONDS)
      u.uGlow.value = smooth(clamp01((u.uGather.value - 0.8) / 2.4))
    }

    const swell = 1 + smooth(breath.charge) * (this.reducedMotion ? 0.02 : 0.08)
    const scale = lerp(1, SMALLEST_ORB, progress) * swell
    u.uScale.value = scale
    const size = this.radius * scale * lerp(0.92, 1, smooth(u.uAppear.value))
    u.uOrbSize.value = size
    this.orb.scale.setScalar(size)
    this.glow.scale.setScalar(size * 2.7 + 0.28)
    this.orb.visible = u.uGone.value < 1
    this.shards.visible = this.mode !== 'whole' || progress > 0

    const ease = 1 - Math.exp(-dt * 2)
    const reach = this.reducedMotion ? 0 : 0.18
    this.camera.position.x = lerp(this.camera.position.x, this.pointer.x * reach, ease)
    this.camera.position.y = lerp(this.camera.position.y, this.pointer.y * reach, ease)
    this.camera.position.z = cameraConfig.distance
    this.camera.lookAt(0, 0, 0)

    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof Points) {
        object.geometry.dispose()
        object.material.dispose()
      }
    })
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private applyTheme({ start, end }: Theme) {
    const u = this.uniforms
    u.uDeepStart.value.set(...start.deep)
    u.uDeepEnd.value.set(...end.deep)
    u.uBodyStart.value.set(...start.body)
    u.uBodyEnd.value.set(...end.body)
    u.uHotStart.value.set(...start.hot)
    u.uHotEnd.value.set(...end.hot)
    u.uHazeStart.value.set(...start.haze)
    u.uHazeEnd.value.set(...end.haze)
  }

  private advance(dt: number) {
    const u = this.uniforms
    const cruising = this.reducedMotion ? 0.25 : 1
    this.flowSpeed = lerp(
      this.flowSpeed,
      this.mode === 'scattered' ? cruising : 0,
      1 - Math.exp(-dt * 1.5),
    )
    u.uFlow.value += this.flowSpeed * dt
    if (this.mode === 'scattered') u.uShatter.value += dt
    if (this.mode !== 'gathering') return
    u.uGather.value += dt
    if (u.uGather.value >= WHOLE_AFTER_SECONDS) this.becomeWhole()
  }

  /** Clears the clocks while every grain is hidden, ready for the next shatter. */
  private becomeWhole() {
    this.mode = 'whole'
    this.flowSpeed = 0
    this.uniforms.uFlow.value = 0
    this.uniforms.uShatter.value = 0
    this.uniforms.uGather.value = 0
    this.setStars(this.stars)
  }

  /** Scattered dust keeps its colour, then returns to the starting one as it gathers. */
  private shownProgress(progress: number) {
    if (this.mode === 'whole') return progress
    if (this.mode === 'scattered') return this.scatteredProgress
    const left = 1 - smooth(clamp01(this.uniforms.uGather.value / CLOSE_AFTER_SECONDS))
    return Math.max(progress, this.scatteredProgress * left)
  }

  private clearThought() {
    this.thought = ''
    this.dust.visible = false
    this.dust.geometry.dispose()
  }

  private additive(vertexShader: string, fragmentShader: string) {
    return new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
  }

  private points(geometry: BufferGeometry, vertexShader: string, fragmentShader: string) {
    const points = new Points(geometry, this.additive(vertexShader, fragmentShader))
    points.frustumCulled = false
    return points
  }

  private starGeometry(positions: Float32Array, sizes: Float32Array, seeds: Float32Array) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    geometry.setAttribute('aSize', new BufferAttribute(sizes, 1))
    geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1))
    geometry.setAttribute('aFresh', new BufferAttribute(new Float32Array(seeds.length), 1))
    return geometry
  }

  private createBackdropStars() {
    const positions = new Float32Array(BACKDROP_STARS * 3)
    const sizes = new Float32Array(BACKDROP_STARS)
    const seeds = new Float32Array(BACKDROP_STARS)
    for (let i = 0; i < BACKDROP_STARS; i++) {
      const depth = 4 + Math.random() * 18
      const spread = (depth + cameraConfig.distance) * 0.5
      positions[i * 3] = (Math.random() * 2 - 1) * spread * 2.2
      positions[i * 3 + 1] = (Math.random() * 2 - 1) * spread
      positions[i * 3 + 2] = -depth
      sizes[i] = 2.5 + Math.random() ** 4 * 8
      seeds[i] = Math.random()
    }
    return this.points(
      this.starGeometry(positions, sizes, seeds),
      shaders.starVertex,
      shaders.starFragment,
    )
  }
}
