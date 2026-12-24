/**
 * A small on-device check for thoughts that deserve a person, not an animation.
 * It is deliberately narrow: "this deadline is killing me" must not trigger it.
 */
const PATTERNS = [
  /\bsuicid(e|al)\b/,
  /\bkms\b/,
  /\bkill(ing)? (myself|my self)\b/,
  /\b(end|ending|take|taking) my (own )?life\b/,
  /\bend(ing)? it all\b/,
  /\b(want|wanna|wanting|going|ready) (to )?die\b/,
  /\bwish i (was|were) (dead|never born)\b/,
  /\bbetter off (dead|without me)\b/,
  /\b(hurt|hurting|harm|harming|cut|cutting) myself\b/,
  /\bself[- ]?harm(ing)?\b/,
  /\b(don'?t|do not) (want to|wanna) (live|be alive|exist|wake up)\b/,
  /\bno (reason|point) (to|in) (live|living)\b/,
]

export function needsSupport(thought: string): boolean {
  const text = thought.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ')
  return PATTERNS.some((pattern) => pattern.test(text))
}
