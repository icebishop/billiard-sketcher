import { describe, it, expect } from 'vitest';
import { widgetBalls, BALL_STYLE } from './widgetBalls.js';

// **Validates: Requirements 15.1, 15.3**
describe('widgetBalls examples', () => {
  it('option off: yellow "2" object and white "1" reference', () => {
    const { object, reference } = widgetBalls({ cueBall: 'white', useLine: false });
    expect(object).toBe('yellow');
    expect(reference).toBe('white');
    expect(BALL_STYLE[object].label).toBe('2');
    expect(BALL_STYLE[reference].label).toBe('1');
  });

  it('line option on with a red target: object is red with label "3"', () => {
    const { object, reference } = widgetBalls({
      cueBall: 'white', lineTarget: 'red', useLine: true, lineUsable: true,
    });
    expect(object).toBe('red');
    expect(reference).toBe('white');
    expect(BALL_STYLE[object].label).toBe('3');
  });

  it('yellow cue by default: object is white', () => {
    const { object, reference } = widgetBalls({ cueBall: 'yellow' });
    expect(object).toBe('white');
    expect(reference).toBe('yellow');
  });

  it('cushion-first shot: object is null', () => {
    const { object, reference } = widgetBalls({
      cueBall: 'white', lineTarget: null, useLine: true, lineUsable: true,
    });
    expect(object).toBeNull();
    expect(reference).toBe('white');
  });
});
