import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'

describe('test runner smoke test', () => {
  it('runs a plain test', () => {
    expect(1 + 1).toBe(2)
  })

  it('runs a fast-check property', () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer(), (a, b) => a + b === b + a),
    )
  })
})
