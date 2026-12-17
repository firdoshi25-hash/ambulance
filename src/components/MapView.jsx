import { useEffect } from "react";
import L from "leaflet";
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents
} from "react-leaflet";
import { DELHI_CENTER, makeTrafficSignals } from "../geo.js";

const icons = {
  ambulance: L.divIcon({ className: "map-icon ambulance-map-icon", html: "🚑", iconSize: [34, 34], iconAnchor: [17, 17] }),
  hospital: L.divIcon({ className: "map-icon hospital-map-icon", html: "✚", iconSize: [30, 30], iconAnchor: [15, 15] }),
  volunteer: L.divIcon({ className: "map-icon volunteer-map-icon", html: "●", iconSize: [24, 24], iconAnchor: [12, 12] }),
  start: L.divIcon({ className: "map-icon start-map-icon", html: "A", iconSize: [28, 28], iconAnchor: [14, 14] }),
  signalGreen: L.divIcon({ className: "map-icon signal-map-icon", html: '<span class="signal-bulb green">●</span>', iconSize: [26, 26], iconAnchor: [13, 13] }),
  signalRed: L.divIcon({ className: "map-icon signal-map-icon", html: '<span class="signal-bulb red">●</span>', iconSize: [26, 26], iconAnchor: [13, 13] })
};

function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click(event) {
      onMapClick?.({ lat: event.latlng.lat, lng: event.latlng.lng });
    }
  });
  return null;
}

function KeepMapSized({ refreshKey }) {
  const map = useMap();
  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 100);
    return () => window.clearTimeout(timer);
  }, [map, refreshKey]);
  return null;
}

function FitMapToContent({ points, fitKey }) {
  const map = useMap();
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const validPoints = points.filter(({ lat, lng }) => Number.isFinite(lat) && Number.isFinite(lng));
      if (validPoints.length === 0) return;
      const bounds = L.latLngBounds(validPoints.map(({ lat, lng }) => [lat, lng]));
      map.invalidateSize();
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [fitKey, map]);
  return null;
}

function TripLayers({ trip, className = "" }) {
  if (!trip?.route?.length) return null;
  const signals = makeTrafficSignals(trip.route, trip.routeIndex || 0);
  return (
    <>
      <Polyline positions={trip.route.map(({ lat, lng }) => [lat, lng])} pathOptions={{ color: "#1687f8", weight: 5, opacity: 0.85, className }} />
      {trip.route[0] && <Marker position={[trip.route[0].lat, trip.route[0].lng]} icon={icons.start}><Tooltip>Starting point</Tooltip></Marker>}
      {trip.destination && <Marker position={[trip.destination.lat, trip.destination.lng]} icon={icons.hospital}><Tooltip>{trip.hospital}</Tooltip></Marker>}
      {trip.position && <Marker position={[trip.position.lat, trip.position.lng]} icon={icons.ambulance}><Tooltip>{trip.hospital} ambulance</Tooltip></Marker>}
      {signals.map((signal) => (
        <Marker key={signal.id} position={[signal.position.lat, signal.position.lng]} icon={signal.status === "green" ? icons.signalGreen : icons.signalRed}>
          <Tooltip>Traffic signal simulation · {signal.status === "green" ? "Green" : "Waiting"}</Tooltip>
        </Marker>
      ))}
    </>
  );
}

export default function MapView({
  activeTrips = [],
  volunteers = [],
  routePreview = [],
  startPoint = null,
  onMapClick,
  mapMode = "view",
  className = "",
  refreshKey
}) {
  const primaryTrip = activeTrips[0];
  const route = primaryTrip?.route?.length ? primaryTrip.route : routePreview;
  const focusPoints = [
    ...route,
    ...volunteers.map((volunteer) => volunteer.position).filter(Boolean),
    ...(!primaryTrip && routePreview.length === 0 && startPoint ? [startPoint] : [])
  ];
  const start = route[0];
  const destination = route[route.length - 1];
  const fitKey = [
    refreshKey,
    primaryTrip?.id,
    route.length,
    start?.lat,
    start?.lng,
    destination?.lat,
    destination?.lng,
    volunteers.map(({ id, position }) => `${id}:${position?.lat}:${position?.lng}`).join("|"),
    startPoint?.lat,
    startPoint?.lng
  ].join(":");

  return (
    <div className={`map-frame ${className} ${mapMode.startsWith("click") ? "map-clickable" : ""}`}>
      {mapMode === "click-start" && <div className="map-hint">Map par click karke ambulance ka starting point set karein</div>}
      {mapMode === "click-volunteer" && <div className="map-hint">Map par click karke apni location set karein</div>}
      <MapContainer center={[DELHI_CENTER.lat, DELHI_CENTER.lng]} zoom={12} scrollWheelZoom className="leaflet-map">
        <KeepMapSized refreshKey={refreshKey} />
        <FitMapToContent points={focusPoints} fitKey={fitKey} />
        <MapClickHandler onMapClick={onMapClick} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {routePreview.length > 1 && <Polyline positions={routePreview.map(({ lat, lng }) => [lat, lng])} pathOptions={{ color: "#1687f8", weight: 4, dashArray: "8 8" }} />}
        {startPoint && <Marker position={[startPoint.lat, startPoint.lng]} icon={icons.start}><Tooltip>Starting point</Tooltip></Marker>}
        {activeTrips.map((trip) => <TripLayers key={trip.id} trip={trip} />)}
        {volunteers.map((volunteer) => volunteer.position && (
          <Marker key={volunteer.id} position={[volunteer.position.lat, volunteer.position.lng]} icon={icons.volunteer}>
            <Tooltip>Volunteer online</Tooltip>
            <Circle center={[volunteer.position.lat, volunteer.position.lng]} radius={50} pathOptions={{ color: "#16a578", fillOpacity: 0.2 }} />
          </Marker>
        ))}
      </MapContainer>
      <div className="map-legend">
        {primaryTrip && <span><i className="legend-dot blue" /> Ambulance route</span>}
        {volunteers.length > 0 && <span><i className="legend-dot green" /> Volunteers</span>}
        {primaryTrip && <span><i className="legend-dot amber" /> Signal simulation</span>}
      </div>
    </div>
  );
}
