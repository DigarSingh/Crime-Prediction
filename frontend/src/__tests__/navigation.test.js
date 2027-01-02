import { describe, expect, it } from 'vitest';
import { directions, nextGuidance, project, reliable, updateProgress } from '../lib/navigation';

const route = {
  waypoints: [[28, 77], [28, 77.01], [28.01, 77.01]],
  steps: [{ instruction: 'Turn left', point: [28, 77.01] }],
};

describe('road navigation', () => {
  it('keeps the turn through GPS jitter and advances after passing it', () => {
    const steps = directions(route);
    const at = steps[0].at;
    let state;
    const keys = [400, 245, 55, 67, 5, -10, 2].map(m => {
      state = nextGuidance(steps, at - m, state);
      return state.key;
    });
    expect(keys).toEqual(['0-ahead', '0-prepare', '0-near', '0-near', '0-turn', '1-ahead', '1-ahead']);
    expect(nextGuidance(steps, at - 5).speech).toBe('Turn left');
  });
  it('does not announce arrival at the start of a loop', () => {
    const loop = { waypoints: [...route.waypoints, route.waypoints[0]] };
    const s = updateProgress({}, loop.waypoints[0], loop, 0);
    expect(updateProgress(s, loop.waypoints[0], loop, 5000).arrived).toBe(false);
    const end = project(loop.waypoints[0], loop.waypoints, 0, s.match.routeLength - 10);
    expect(end.along).toBeCloseTo(end.routeLength);
  });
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
