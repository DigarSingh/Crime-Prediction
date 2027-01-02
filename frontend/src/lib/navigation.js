// Project short road segments onto a local metric plane. Distances are in metres.
export function distance(a, b) {
  return 111195 * Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] + b[0]) * Math.PI / 360));
}

export function project(point, path, start = 0, previousAlong = null) {
  let result = { offset: Infinity, along: 0, index: start };
  let bestScore = Infinity;
  let travelled = 0;
  const k = Math.cos(point[0] * Math.PI / 180);
  for (let i = start; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const x = (b[1] - a[1]) * k, y = b[0] - a[0];
    const dot = (point[1] - a[1]) * k * x + (point[0] - a[0]) * y;
    const fraction = Math.min(1, Math.max(0, dot / (x * x + y * y || 1)));
    const offset = 111195 * Math.hypot((point[1] - a[1]) * k - x * fraction, point[0] - a[0] - y * fraction);
    const length = distance(a, b);
    const along = travelled + length * fraction;
    // At intersections prefer the current leg only when both candidates are close.
    const score = offset + (previousAlong == null ? 0 : Math.min(12, Math.abs(along - previousAlong) * 0.05));
    if (score < bestScore) {
      bestScore = score;
      result = { offset, index: i, along };
    }
    travelled += length;
  }
  return { ...result, routeLength: travelled };
}

export function directions(route) {
  const path = route.waypoints;
  let start = 0, prefix = 0, last = 0;
  const steps = (route.steps || []).map(step => {
    const match = project(step.point, path, start);
    last = Math.max(last, prefix + match.along);
    while (start < match.index) {
      prefix += distance(path[start], path[start + 1]);
      start++;
    }
    return { ...step, at: last };
  });
  const end = path.slice(1).reduce((sum, b, i) => sum + distance(path[i], b), 0);
  if (!steps.length || distance(steps.at(-1).point, path.at(-1)) > 10) {
    steps.push({ instruction: 'Approach the destination', at: end });
  } else steps.at(-1).at = end;
  return steps;
}

export function formatMetres(metres) {
  return metres >= 1000 ? (metres / 1000).toFixed(1) + ' km' : Math.round(metres) + ' m';
}

// A maneuver stays visible through the turn. Small backwards GPS jumps must
// neither repeat an earlier prompt nor switch back to a completed maneuver.
export function nextGuidance(steps, along, previous = null) {
  const last = steps.length - 1;
  const progress = previous && previous.progress - along < 40 ? Math.max(along, previous.progress) : along;
  let index = steps.findIndex((step, i) => (i > 0 || step.at > 1) && step.at >= progress - 6);
  if (index < 0) index = last;
  const next = steps[index];
  const metres = Math.max(0, next.at - progress);
  const stage = metres <= 18 ? 'turn' : metres <= 60 ? 'near' : metres <= 250 ? 'prepare' : 'ahead';
  const distanceWords = metres >= 1000
    ? (metres / 1000).toFixed(1) + ' kilometres'
    : Math.round(metres / 5) * 5 + ' metres';
  return {
    index, progress, key: index + '-' + stage,
    cue: (stage === 'turn' ? 'Now' : formatMetres(metres)) + ' · ' + next.instruction,
    speech: stage === 'turn' ? next.instruction : `In ${distanceWords}, ${next.instruction}`,
    remaining: formatMetres(Math.max(0, steps[last].at - progress)),
    following: steps[index + 1]?.instruction,
  };
}

// A single inaccurate fix or a brief diversion should never replace a selected route.
export function updateProgress(state, point, route, now) {
  const match = project(point, route.waypoints, 0, state.match?.along);
  const off = match.offset > 80;
  const since = off ? state.since ?? now : null;
  const count = off ? (state.count || 0) + 1 : 0;
  const near = !off && distance(point, route.waypoints.at(-1)) < 35 &&
    match.routeLength - match.along < 65;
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
