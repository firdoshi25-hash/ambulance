# Ambulance Alert

A mobile-friendly Delhi demo app for sharing an ambulance route with nearby volunteer drivers. It includes a driver screen, volunteer alerts, a live dashboard, and JSON-backed trip history.

> **Demo prototype. In a real emergency call 112.**

## Requirements

- Node.js 18.18 or newer
- npm
- Internet access for OpenStreetMap tiles and the public OSRM demo routing service

No API key, account, database, or environment file is required.

## Run locally

```bash
npm install
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The Express/Socket.io server listens on port `3001`; Vite proxies API and socket traffic to it.

Useful commands:

```bash
npm test       # focused route-distance and volunteer proximity tests
npm run build  # production frontend in dist/
npm start      # production server, serves dist/ and Socket.io on PORT or 3001
```

For production, run `npm run build` before `npm start` and set `NODE_ENV=production`. The app uses the hosting platform's `PORT` when available. On Render, create a **Web Service**, set the build command to `npm install && npm run build`, and the start command to `npm start`.

## Demo walkthrough

1. Open **Driver**, select a hospital and priority, and click the map to set the ambulance starting point. Use **◎** to request the device GPS instead.
2. Leave mode on **Simulation** for a moving demo; choose **Real GPS** only on a device with location permission. Start the trip and watch ETA, remaining distance, and volunteer clearances.
3. Open **Volunteer** in another browser/device. Set a location with GPS or by clicking the map. A volunteer gets an alert when within 500 m of the ambulance or within 500 m of the next 1 km of its route. Confirm with **Maine raasta de diya**.
4. Open **Dashboard** to see live ambulances, online volunteers, traffic-signal simulation indicators, and recent trip history. End the trip from Driver to save a completed record.

For a quick nearby volunteer test, set the volunteer marker close to the route shown on the driver map. Voice alert is optional and requires browser speech support; vibration depends on device/browser support.

## What this demo does

- React + Vite frontend; Leaflet maps with OpenStreetMap tiles.
- Node.js + Express + Socket.io backend; live state is in memory.
- Routes use OSRM's public demo endpoint. If OSRM fails or is unavailable, the UI clearly reports the issue and uses a straight-line route.
- Haversine distance calculations; ETA assumes a constant 30 km/h.
- Route-nearby alerts check the next kilometre at regular sample points and require volunteer proximity within 500 m.
- Simulated vehicles move at 30 km/h. Simulated traffic signals turn green near the ambulance; they do not represent real traffic infrastructure.
- Trip records are written to `server/data/trips.json` and loaded on server startup. The history is capped at 1,000 records.
- Socket messages are validated on the server. An active trip is marked **Interrupted** and saved if its driver disconnects.

## Limitations and safety

This is a non-operational prototype, not an emergency dispatch or navigation system. It has no authentication, identity verification, persistence for live locations, guaranteed delivery, road-clearance verification, emergency-service integration, or live traffic-signal integration. Browser GPS may be inaccurate or unavailable, and public map/routing services can be slow, rate-limited, or unavailable. Volunteers and trip state reset when the server restarts; JSON history is local to the server filesystem and may not persist across redeploys or ephemeral hosting instances. Never rely on this app to make emergency decisions; call **112**.

## Future scope

- Verified volunteer onboarding, consent controls, and secure access.
- Reliable managed storage, audit logs, retention controls, and deployment backups.
- Production-grade routing/traffic data and emergency-service integrations.
- Delivery acknowledgements, abuse prevention, monitoring, accessibility testing, and operational safety review.
