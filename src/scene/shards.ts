import { BufferAttribute, BufferGeometry } from 'three'

const COUNT = 16_000

/** Grains covering a unit sphere, each with a place on the page to end up. */
export function createShards(): BufferGeometry {
  const positions = new Float32Array(COUNT * 3)
  const targets = new Float32Array(COUNT * 3)
  const seeds = new Float32Array(COUNT)

  for (let i = 0; i < COUNT; i++) {
    // x and y are fractions of the visible half-size, a little past each edge.
    const targetX = (Math.random() * 2 - 1) * 1.15
    const targetY = (Math.random() * 2 - 1) * 1.15
    targets.set([targetX, targetY, 5 - Math.random() ** 0.8 * 17], i * 3)

    // Start on the side facing the target, so grains fly outward, not across.
    const angle = Math.atan2(targetY, targetX) + (Math.random() - 0.5) * 0.9
    const z = Math.random() * 2 - 1
    const ring = Math.sqrt(1 - z * z)
    positions.set([Math.cos(angle) * ring, Math.sin(angle) * ring, z], i * 3)
    seeds[i] = Math.random()
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('aTarget', new BufferAttribute(targets, 3))
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1))
  return geometry
}
