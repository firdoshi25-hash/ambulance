const EARTH_RADIUS_METERS = 6_371_000;

export function isValidPoint(point) {
  return Boolean(
    point &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180
  );
}

export function distanceMeters(a, b) {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(b.lat - a.lat);
  const longitudeDelta = toRadians(b.lng - a.lng);
  const startLatitude = toRadians(a.lat);
  const endLatitude = toRadians(b.lat);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(startLatitude) *
      Math.cos(endLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(haversine));
}

export function routeDistanceMeters(route, startIndex = 0, currentPosition = null) {
  if (!Array.isArray(route) || route.length === 0) return 0;
  const index = Math.max(0, Math.min(startIndex, route.length - 1));
  let distance = currentPosition && index < route.length - 1
    ? distanceMeters(currentPosition, route[index + 1])
    : currentPosition ? distanceMeters(currentPosition, route[index]) : 0;

  for (let pointIndex = index + 1; pointIndex < route.length - 1; pointIndex += 1) {
    distance += distanceMeters(route[pointIndex], route[pointIndex + 1]);
  }
  return distance;
}

export function routePassesNearPoint(route, startIndex, position, radiusMeters = 500) {
  if (!Array.isArray(route) || route.length === 0 || !isValidPoint(position)) return false;
  let distanceAhead = 0;
  const index = Math.max(0, Math.min(startIndex, route.length - 1));
  let previous = route[index];

  if (distanceMeters(previous, position) <= radiusMeters) return true;

  for (let pointIndex = index; pointIndex < route.length - 1 && distanceAhead < 1000; pointIndex += 1) {
    const next = route[pointIndex + 1];
    const segmentLength = distanceMeters(previous, next);
    const segmentLimit = Math.min(segmentLength, 1000 - distanceAhead);
    const samples = Math.max(1, Math.ceil(segmentLimit / 100));

    for (let sampleIndex = 1; sampleIndex <= samples; sampleIndex += 1) {
      const progress = (segmentLimit * sampleIndex) / samples / (segmentLength || 1);
      const sample = {
        lat: previous.lat + (next.lat - previous.lat) * progress,
        lng: previous.lng + (next.lng - previous.lng) * progress
      };
      if (distanceMeters(sample, position) <= radiusMeters) return true;
    }

    distanceAhead += segmentLimit;
    if (segmentLimit < segmentLength) break;
    previous = next;
  }

  return false;
}
