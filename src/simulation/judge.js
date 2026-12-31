// Judges a three-cushion carom from normalized events (see events.js).
// Array order is the tie-breaker for equal times.

export function judgeShot(events, { cue = 0, objects = [1, 2] } = {}) {
  const [objA, objB] = objects
  let hitFirst = null
  let hitSecond = null
  let secondHitIndex = -1
  let cushionCount = 0

  const list = Array.isArray(events) ? events : []
  for (let i = 0; i < list.length; i++) {
    const ev = list[i]
    if (ev.type === 'cushion') {
      if (ev.ball === cue) cushionCount++
      continue
    }
    if (ev.type !== 'ballBall') continue

    let other = null
    if (ev.a === cue) other = ev.b
    else if (ev.b === cue) other = ev.a
    if (other !== objA && other !== objB) continue // object-object or unrelated contacts do not count

    if (hitFirst === null) {
      hitFirst = other
    } else if (other !== hitFirst) {
      hitSecond = other
      secondHitIndex = i
      break // events after the second hit never change the judgement
    }
  }

  const bothHit = hitSecond !== null
  const valid = bothHit && cushionCount >= 3
  let reason = null
  if (!valid) {
    if (hitFirst === null) reason = 'noObjectBall'
    else if (!bothHit) reason = 'noSecondBall'
    else reason = 'fewCushions'
  }

  return {
    valid,
    hitFirst: hitFirst !== null,
    hitSecond: bothHit,
    cushionCount,
    secondHitIndex,
    reason,
  }
}
