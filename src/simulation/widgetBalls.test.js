import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { widgetBalls, BALL_NAMES } from './widgetBalls.js';

// Feature: sketcher-2d-simulation, Property 23: Widget balls are distinct and follow the target
// **Validates: Requirements 15.1, 15.2, 15.3, 15.8**
describe('widgetBalls', () => {
  it('Property 23: Widget balls are distinct and follow the target', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('white', 'yellow'),
        fc.boolean(),
        fc.boolean(),
        fc.option(fc.constantFrom(...BALL_NAMES), { nil: null }),
        (cueBall, useLine, lineUsable, lineTarget) => {
          const { object, reference } = widgetBalls({ cueBall, lineTarget, useLine, lineUsable });
          const fallback = cueBall === 'white' ? 'yellow' : 'white';

          expect(reference).toBe(cueBall);
          if (object !== null) expect(object).not.toBe(reference);

          if (useLine && lineUsable && lineTarget === null) {
            // cushion first: no object ball
            expect(object).toBeNull();
          } else if (useLine && lineUsable && lineTarget !== cueBall) {
            expect(object).toBe(lineTarget);
          } else {
            expect(object).toBe(fallback);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('shows the default balls when the option is off', () => {
    expect(widgetBalls({ cueBall: 'white', lineTarget: 'red', useLine: false, lineUsable: true }))
      .toEqual({ object: 'yellow', reference: 'white' });
    expect(widgetBalls({ cueBall: 'yellow', lineTarget: null, useLine: true, lineUsable: false }))
      .toEqual({ object: 'white', reference: 'yellow' });
  });

  it('returns a null object for a cushion-first shot', () => {
    expect(widgetBalls({ cueBall: 'white', lineTarget: null, useLine: true, lineUsable: true }))
      .toEqual({ object: null, reference: 'white' });
  });
});
