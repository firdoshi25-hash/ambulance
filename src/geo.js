export const DELHI_CENTER = { lat: 28.6139, lng: 77.209 };

export const HOSPITALS = {
  aiims: { name: "AIIMS Hospital", location: { lat: 28.5672, lng: 77.21 } },
  safdarjung: { name: "Safdarjung Hospital", location: { lat: 28.5687, lng: 77.2066 } },
  rml: { name: "RML Hospital", location: { lat: 28.6258, lng: 77.2012 } },
  lnjp: { name: "LNJP Hospital", location: { lat: 28.6391, lng: 77.241 } },
  gtb: { name: "GTB Hospital", location: { lat: 28.6845, lng: 77.3025 } }
};

const EARTH_RADIUS_METERS = 6_371_000;

export function distanceMeters(a, b) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(b.lat - a.lat);
  const longitudeDelta = radians(b.lng - a.lng);
  const startLatitude = radians(a.lat);
  const endLatitude = radians(b.lat);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(startLatitude) * Math.cos(endLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(haversine));
}

export function straightLineRoute(start, end) {
  const steps = 40;
  return Array.from({ length: steps + 1 }, (_, index) => {
    const progress = index / steps;
    return {
      lat: start.lat + (end.lat - start.lat) * progress,
      lng: start.lng + (end.lng - start.lng) * progress
    };
  });
}

export async function fetchRoute(start, end) {
  const coordinates = `${start.lng},${start.lat};${end.lng},${end.lat}`;
  const url = `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`;
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`Routing service returned ${response.status}.`);
  const result = await response.json();
  const coordinatesList = result.routes?.[0]?.geometry?.coordinates;
  if (!Array.isArray(coordinatesList) || coordinatesList.length < 2) {
    throw new Error("Routing service returned no usable route.");
  }
  const maxPoints = 1100;
  const stride = Math.max(1, Math.ceil(coordinatesList.length / maxPoints));
  const sampled = coordinatesList.filter((_, index) => index % stride === 0 || index === coordinatesList.length - 1);
  return sampled.map(([lng, lat]) => ({ lat, lng }));
}

export function nearestRouteIndex(route, position) {
  let closestIndex = 0;
  let closestDistance = Number.POSITIVE_INFINITY;
  route.forEach((point, index) => {
    const distance = distanceMeters(point, position);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestIndex = index;
    }
  });
  return closestIndex;
}

export function moveAlongRoute(route, routeIndex, position, metersToMove) {
  let pointIndex = Math.max(0, Math.min(routeIndex, route.length - 1));
  let current = position;
  let remaining = metersToMove;

  while (remaining > 0 && pointIndex < route.length - 1) {
    const next = route[pointIndex + 1];
    const segmentLength = distanceMeters(current, next);
    if (segmentLength <= remaining) {
      current = next;
      pointIndex += 1;
      remaining -= segmentLength;
    } else {
      const progress = remaining / segmentLength;
      current = {
        lat: current.lat + (next.lat - current.lat) * progress,
        lng: current.lng + (next.lng - current.lng) * progress
      };
      remaining = 0;
    }
  }
  return { position: current, routeIndex: pointIndex };
}

export function makeTrafficSignals(route, routeIndex) {
  const signals = [];
  let distanceAlongRoute = 0;
  const signalInterval = 700;
  let nextSignalAt = signalInterval;

  for (let index = 0; index < route.length - 1; index += 1) {
    distanceAlongRoute += distanceMeters(route[index], route[index + 1]);
    while (distanceAlongRoute >= nextSignalAt) {
      const isAhead = index >= routeIndex && index - routeIndex <= 12;
      signals.push({
        id: `${index}-${nextSignalAt}`,
        position: route[index + 1],
        status: isAhead ? "green" : "red"
      });
      nextSignalAt += signalInterval;
    }
  }
  return signals;
}
