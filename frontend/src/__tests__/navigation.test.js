import { describe, expect, it } from 'vitest';
import { directions, project, reliable, updateProgress } from '../lib/navigation';

const route = {
  waypoints: [[28, 77], [28, 77.01], [28.01, 77.01]],
  steps: [{ instruction: 'Turn left', point: [28, 77.01] }],
};

describe('road navigation', () => {
  it('matches the segment between sparse road points', () => {
    const fix = project([28, 77.005], route.waypoints);
    expect(fix.offset).toBeLessThan(1);
    expect(fix.along).toBeGreaterThan(450);
    expect(directions(route)[0].at).toBeCloseTo(982, -1);
    expect(directions(route)).toHaveLength(2);
  });
  it('rejects stale or inaccurate fixes', () => {
    const fix = { latitude: 28, longitude: 77, accuracy: 10, time: 100 };
    expect(reliable(fix, 300)).toBe(true);
    expect(reliable(fix, 18000)).toBe(false);
    expect(reliable({ ...fix, accuracy: 90 }, 300)).toBe(false);
  });
  it('requires sustained deviation and resets on returning to the road', () => {
    let s = {};
    for (const t of [0, 1500, 2500]) {
      s = updateProgress(s, [28.02, 77], route, t);
      expect(s.reroute).toBe(false);
    }
    expect(updateProgress(s, [28.02, 77], route, 4100).reroute).toBe(true);
    expect(updateProgress(s, [28, 77.005], route, 4200).count).toBe(0);
  });
  it('requires more than one fix near the destination', () => {
    const s = updateProgress({}, route.waypoints[2], route, 0);
    expect(s.arrived).toBe(false);
    expect(updateProgress(s, route.waypoints[2], route, 3100).arrived).toBe(true);
  });
});
