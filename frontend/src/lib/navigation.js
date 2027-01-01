// Project short road segments onto a local metric plane. Distances are in metres.
export function distance(a, b) {
  return 111195 * Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] + b[0]) * Math.PI / 360));
}

export function project(point, path, start = 0) {
  let result = { offset: Infinity, along: 0, index: start };
  let travelled = 0;
  const k = Math.cos(point[0] * Math.PI / 180);
  for (let i = start; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const x = (b[1] - a[1]) * k, y = b[0] - a[0];
    const dot = (point[1] - a[1]) * k * x + (point[0] - a[0]) * y;
    const fraction = Math.min(1, Math.max(0, dot / (x * x + y * y || 1)));
    const offset = 111195 * Math.hypot((point[1] - a[1]) * k - x * fraction, point[0] - a[0] - y * fraction);
    const length = 111195 * Math.hypot(x, y);
    if (offset < result.offset) result = { offset, index: i, along: travelled + length * fraction };
    travelled += length;
  }
  return result;
}

export function directions(route) {
  const path = route.waypoints;
  const steps = (route.steps || []).map(step => ({ ...step, at: project(step.point, path).along }));
  if (!steps.length || distance(steps.at(-1).point, path.at(-1)) > 10) {
    steps.push({ instruction: 'Approach the destination', at: project(path.at(-1), path).along });
  }
  return steps;
}

// A single inaccurate fix or a brief diversion should never replace a selected route.
export function updateProgress(state, point, route, now) {
  const match = project(point, route.waypoints);
  const off = match.offset > 80;
  const since = off ? state.since ?? now : null;
  const count = off ? (state.count || 0) + 1 : 0;
  const near = distance(point, route.waypoints.at(-1)) < 35;
  const arrival = near ? state.arrival ?? now : null;
  return {
    since, count, arrival, match, off,
    arrived: near && now - arrival >= 3000,
    reroute: count >= 3 && now - since >= 4000,
  };
}

export function reliable(fix, now) {
  return fix && Number.isFinite(fix.accuracy) && fix.accuracy >= 0 && fix.accuracy <= 40 &&
    Number.isFinite(fix.latitude) && Number.isFinite(fix.longitude) &&
    Math.abs(fix.latitude) <= 90 && Math.abs(fix.longitude) <= 180 && Math.abs(now - fix.time) < 15000;
}
