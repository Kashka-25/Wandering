import { followHeading, roseAngle, shortestTurn } from '@/ui/compassHeading';

const rad = (deg: number) => (deg * Math.PI) / 180;

describe('the compass that turns with the phone', () => {
  it('turns the rose by minus the heading, so north stays north', () => {
    // Facing east (azimuth 90°), Android reports alpha = -90°: the rose turns 90° anticlockwise.
    expect(roseAngle({ alpha: rad(-90), beta: rad(-30) })).toBeCloseTo(-90);
    expect(roseAngle({ alpha: 0, beta: 0 })).toBe(0);
  });

  it('holds still when the phone is held upright or the reading is missing', () => {
    expect(roseAngle({ alpha: rad(-90), beta: rad(-85) })).toBeNull();
    expect(roseAngle({ alpha: Number.NaN, beta: 0 })).toBeNull();
    expect(roseAngle(null)).toBeNull();
  });

  it('turns the short way round, never spinning back through 180°', () => {
    expect(shortestTurn(350, 10)).toBe(20);
    expect(shortestTurn(10, 350)).toBe(-20);
    expect(shortestTurn(0, 180)).toBe(180);
    expect(shortestTurn(720 + 5, 0)).toBe(-5);
  });

  it('eases toward the reading and keeps counting past a full turn', () => {
    expect(followHeading(350, 10)).toBeCloseTo(355); // a quarter of the 20° turn
    let a = 350;
    for (let i = 0; i < 60; i++) a = followHeading(a, 10);
    expect(a).toBeGreaterThan(369);
    expect(a).toBeLessThanOrEqual(370); // 370°, which is 10°, reached without a jump
  });

  it('ignores the tiny wobbles of a phone at rest', () => {
    expect(followHeading(42, 42.3)).toBe(42);
  });
});
