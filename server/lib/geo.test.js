import test from "node:test";
import assert from "node:assert/strict";
import { distanceMeters, isValidPoint, routeDistanceMeters, routePassesNearPoint } from "./geo.js";

test("validates coordinates and computes Haversine distance", () => {
  assert.equal(isValidPoint({ lat: 28.6139, lng: 77.209 }), true);
  assert.equal(isValidPoint({ lat: 91, lng: 77.209 }), false);
  assert.ok(Math.abs(distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) - 111_195) < 100);
});

test("matches volunteers near the next kilometre but not beyond it", () => {
  const route = Array.from({ length: 5 }, (_, index) => ({ lat: 0, lng: index * 0.005 }));
  assert.equal(routePassesNearPoint(route, 0, { lat: 0.001, lng: 0.004 }), true);
  assert.equal(routePassesNearPoint(route, 0, { lat: 0, lng: 0.03 }), false);
});

test("calculates remaining route distance from a position inside a segment", () => {
  const route = [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.01 }, { lat: 0, lng: 0.02 }];
  const remaining = routeDistanceMeters(route, 0, { lat: 0, lng: 0.005 });
  assert.ok(Math.abs(remaining - 1_667.9) < 10);
});
