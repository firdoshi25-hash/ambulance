import express from "express";
import { createServer } from "node:http";
import { readFile, mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import { distanceMeters, isValidPoint, routeDistanceMeters, routePassesNearPoint } from "./lib/geo.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(currentDirectory, "..");
const historyFile = path.join(currentDirectory, "data", "trips.json");
const port = Number(process.env.PORT) || 3001;
const hospitals = {
  aiims: { name: "AIIMS Hospital", location: { lat: 28.5672, lng: 77.21 } },
  safdarjung: { name: "Safdarjung Hospital", location: { lat: 28.5687, lng: 77.2066 } },
  rml: { name: "RML Hospital", location: { lat: 28.6258, lng: 77.2012 } },
  lnjp: { name: "LNJP Hospital", location: { lat: 28.6391, lng: 77.241 } },
  gtb: { name: "GTB Hospital", location: { lat: 28.6845, lng: 77.3025 } }
};

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { maxHttpBufferSize: 1e6 });
const activeTrips = new Map();
const volunteers = new Map();
let tripHistory = [];
let historyWrite = Promise.resolve();

async function loadHistory() {
  try {
    const contents = await readFile(historyFile, "utf8");
    const parsed = JSON.parse(contents);
    if (!Array.isArray(parsed)) throw new Error("Trip history must be a JSON array.");
    tripHistory = parsed;
  } catch (error) {
    if (error.code === "ENOENT") {
      await mkdir(path.dirname(historyFile), { recursive: true });
      await writeFile(historyFile, "[]\n", "utf8");
      tripHistory = [];
      return;
    }
    throw error;
  }
}

function saveHistory() {
  historyWrite = historyWrite
    .then(async () => {
      const temporaryFile = `${historyFile}.tmp`;
      await writeFile(temporaryFile, `${JSON.stringify(tripHistory, null, 2)}\n`, "utf8");
      await rename(temporaryFile, historyFile);
    })
    .catch((error) => {
      console.error("Could not save trip history:", error);
    });
  return historyWrite;
}

function publicTrip(trip) {
  const { driverSocketId, alertedVolunteerIds, clearedVolunteerIds, ...visibleTrip } = trip;
  return { ...visibleTrip, volunteersCleared: clearedVolunteerIds.size };
}

function snapshot() {
  return {
    activeTrips: [...activeTrips.values()].map(publicTrip),
    volunteersOnline: volunteers.size,
    volunteers: [...volunteers.values()].map(({ socketId, position }) => ({ id: socketId, position })),
    history: tripHistory
  };
}

function broadcastSnapshot() {
  io.emit("state", snapshot());
}

function socketError(socket, message) {
  socket.emit("app_error", { message });
}

function isDelhiPoint(point) {
  return point.lat >= 27.8 && point.lat <= 29.1 && point.lng >= 76.5 && point.lng <= 77.8;
}

function validRoute(route, destination) {
  return Array.isArray(route) &&
    route.length >= 2 &&
    route.length <= 1200 &&
    route.every((point) => isValidPoint(point) && isDelhiPoint(point)) &&
    distanceMeters(route[route.length - 1], destination) <= 200;
}

function calculateTripMetrics(trip, position, routeIndex) {
  const distanceLeftMeters = routeDistanceMeters(trip.route, routeIndex, position);
  return {
    distanceRemainingKm: Number((distanceLeftMeters / 1000).toFixed(2)),
    etaMinutes: Math.ceil((distanceLeftMeters / 1000 / 30) * 60)
  };
}

function updateVolunteerAlerts(trip) {
  for (const volunteer of volunteers.values()) {
    if (trip.clearedVolunteerIds.has(volunteer.socketId)) continue;
    const distance = distanceMeters(trip.position, volunteer.position);
    const onRoute = routePassesNearPoint(trip.route, trip.routeIndex, volunteer.position);
    const isAlerted = distance <= 500 || onRoute;

    if (isAlerted) {
      trip.alertedVolunteerIds.add(volunteer.socketId);
      io.to(volunteer.socketId).emit("volunteer_alert", {
        active: true,
        tripId: trip.id,
        hospital: trip.hospital,
        priority: trip.priority,
        distanceMeters: Math.round(distance),
        ambulancePosition: trip.position
      });
    } else if (trip.alertedVolunteerIds.delete(volunteer.socketId)) {
      io.to(volunteer.socketId).emit("volunteer_alert", { active: false, tripId: trip.id });
    }
  }
}

async function finishTrip(trip, status) {
  if (!activeTrips.has(trip.id)) return;
  activeTrips.delete(trip.id);
  const historyEntry = {
    id: trip.id,
    hospital: trip.hospital,
    priority: trip.priority,
    start: trip.route[0],
    end: trip.position,
    distanceKm: Number(((trip.distanceTravelledMeters || 0) / 1000).toFixed(2)),
    durationMinutes: Math.max(1, Math.round((Date.now() - trip.startedAt) / 60_000)),
    volunteersCleared: trip.clearedVolunteerIds.size,
    status,
    completedAt: new Date().toISOString()
  };
  tripHistory = [historyEntry, ...tripHistory].slice(0, 1000);
  await saveHistory();
  for (const volunteerId of trip.alertedVolunteerIds) {
    io.to(volunteerId).emit("volunteer_alert", { active: false, tripId: trip.id });
  }
  broadcastSnapshot();
}

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok", service: "Ambulance Alert" });
});
app.get("/api/state", (_request, response) => {
  response.json(snapshot());
});

if (process.env.NODE_ENV === "production") {
  app.use(express.static(path.join(projectDirectory, "dist")));
  app.get("*", (_request, response) => response.sendFile(path.join(projectDirectory, "dist", "index.html")));
}

io.on("connection", (socket) => {
  socket.emit("state", snapshot());

  socket.on("register_volunteer", (payload) => {
    if (!payload || !isValidPoint(payload.position) || !isDelhiPoint(payload.position)) {
      socketError(socket, "Delhi ke andar valid location zaroori hai to join the volunteer network.");
      return;
    }
    volunteers.set(socket.id, { socketId: socket.id, position: payload.position });
    broadcastSnapshot();
    for (const trip of activeTrips.values()) updateVolunteerAlerts(trip);
  });

  socket.on("volunteer_location", (payload) => {
    const volunteer = volunteers.get(socket.id);
    if (!volunteer || !payload || !isValidPoint(payload.position) || !isDelhiPoint(payload.position)) {
      socketError(socket, "Volunteer location update valid nahi hai.");
      return;
    }
    volunteer.position = payload.position;
    broadcastSnapshot();
    for (const trip of activeTrips.values()) updateVolunteerAlerts(trip);
  });

  socket.on("start_trip", (payload) => {
    if (
      !payload ||
      typeof payload.hospitalId !== "string" ||
      !Object.hasOwn(hospitals, payload.hospitalId) ||
      !["Critical", "Serious"].includes(payload.priority) ||
      !["simulation", "gps"].includes(payload.mode) ||
      !validRoute(payload.route, hospitals[payload.hospitalId].location) ||
      activeTrips.size >= 100
    ) {
      socketError(socket, "Trip details valid nahi hain. Hospital, priority aur route check karein.");
      return;
    }

    const hospital = hospitals[payload.hospitalId];
    const trip = {
      id: `${Date.now()}-${socket.id}`,
      driverSocketId: socket.id,
      hospitalId: payload.hospitalId,
      hospital: hospital.name,
      destination: hospital.location,
      priority: payload.priority,
      mode: payload.mode,
      route: payload.route,
      routeIndex: 0,
      position: payload.route[0],
      startedAt: Date.now(),
      distanceTravelledMeters: 0,
      alertedVolunteerIds: new Set(),
      clearedVolunteerIds: new Set(),
      ...calculateTripMetrics({ route: payload.route }, payload.route[0], 0)
    };
    activeTrips.set(trip.id, trip);
    socket.emit("trip_started", publicTrip(trip));
    updateVolunteerAlerts(trip);
    broadcastSnapshot();
  });

  socket.on("update_trip", (payload) => {
    if (!payload || typeof payload.tripId !== "string") {
      socketError(socket, "Trip update malformed hai.");
      return;
    }
    const trip = activeTrips.get(payload.tripId);
    if (
      !trip ||
      trip.driverSocketId !== socket.id ||
      !isValidPoint(payload.position) ||
      !isDelhiPoint(payload.position) ||
      !Number.isInteger(payload.routeIndex) ||
      payload.routeIndex < 0 ||
      payload.routeIndex >= trip.route.length
    ) {
      socketError(socket, "Trip update accept nahi hua. Location ya trip check karein.");
      return;
    }

    trip.distanceTravelledMeters += distanceMeters(trip.position, payload.position);
    trip.position = payload.position;
    trip.routeIndex = payload.routeIndex;
    Object.assign(trip, calculateTripMetrics(trip, trip.position, trip.routeIndex));
    updateVolunteerAlerts(trip);
    broadcastSnapshot();
  });

  socket.on("end_trip", async (payload) => {
    if (!payload || typeof payload.tripId !== "string") {
      socketError(socket, "Trip end request malformed hai.");
      return;
    }
    const trip = activeTrips.get(payload.tripId);
    if (!trip || trip.driverSocketId !== socket.id) {
      socketError(socket, "Trip nahi mila ya aap is trip ke driver nahi hain.");
      return;
    }
    await finishTrip(trip, "Completed");
    socket.emit("trip_ended", { tripId: trip.id });
  });

  socket.on("clear_way", (payload) => {
    if (!payload || typeof payload.tripId !== "string" || !volunteers.has(socket.id)) {
      socketError(socket, "Volunteer acknowledgement valid nahi hai.");
      return;
    }
    const trip = activeTrips.get(payload.tripId);
    if (!trip || !trip.alertedVolunteerIds.has(socket.id)) {
      socketError(socket, "Is trip ka active alert available nahi hai.");
      return;
    }
    trip.clearedVolunteerIds.add(socket.id);
    io.to(socket.id).emit("way_cleared", { tripId: trip.id });
    broadcastSnapshot();
  });

  socket.on("disconnect", async () => {
    const volunteerWasOnline = volunteers.delete(socket.id);
    const driverTrips = [...activeTrips.values()].filter((trip) => trip.driverSocketId === socket.id);
    for (const trip of driverTrips) await finishTrip(trip, "Interrupted");
    if (volunteerWasOnline) broadcastSnapshot();
  });
});

await loadHistory();
httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Ambulance Alert server listening on http://localhost:${port}`);
});
