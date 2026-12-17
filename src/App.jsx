import { useEffect, useMemo, useRef, useState } from "react";
import MapView from "./components/MapView.jsx";
import { socket } from "./socket.js";
import {
  DELHI_CENTER,
  HOSPITALS,
  distanceMeters,
  fetchRoute,
  moveAlongRoute,
  nearestRouteIndex,
  straightLineRoute
} from "./geo.js";

const EMPTY_STATE = { activeTrips: [], volunteersOnline: 0, volunteers: [], history: [] };
const TABS = [
  { id: "dashboard", icon: "▦", label: "Dashboard" },
  { id: "driver", icon: "🚑", label: "Driver" },
  { id: "volunteer", icon: "✚", label: "Volunteer" }
];

function formatDistance(kilometers = 0) {
  return kilometers < 1 ? `${Math.round(kilometers * 1000)} m` : `${kilometers.toFixed(1)} km`;
}

function useLocation() {
  const [error, setError] = useState("");
  const request = (onSuccess) => {
    if (!navigator.geolocation) {
      setError("Is device mein GPS location available nahi hai. Map par click karein.");
      return;
    }
    setError("");
    navigator.geolocation.getCurrentPosition(
      (position) => onSuccess({ lat: position.coords.latitude, lng: position.coords.longitude }),
      (locationError) => setError(`Location nahi mil paayi: ${locationError.message}. Map par click karein.`),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 5_000 }
    );
  };
  return { request, error };
}

function App() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [connected, setConnected] = useState(socket.connected);
  const [appState, setAppState] = useState(EMPTY_STATE);
  const [appError, setAppError] = useState("");

  useEffect(() => {
    const handleState = (nextState) => setAppState(nextState);
    const handleConnect = () => {
      setConnected(true);
      setAppError("");
      fetch("/api/state")
        .then((response) => {
          if (!response.ok) throw new Error(`Server returned ${response.status}`);
          return response.json();
        })
        .then(handleState)
        .catch((error) => setAppError(`Server data load nahi hua: ${error.message}`));
    };
    const handleDisconnect = () => setConnected(false);
    const handleError = ({ message } = {}) => setAppError(message || "Request complete nahi hua. Dobara try karein.");
    socket.on("state", handleState);
    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("app_error", handleError);
    if (socket.connected) handleConnect();
    return () => {
      socket.off("state", handleState);
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("app_error", handleError);
    };
  }, []);

  const onlineVolunteer = useMemo(
    () => appState.volunteers.find((volunteer) => volunteer.id === socket.id),
    [appState.volunteers, connected]
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#dashboard" onClick={(event) => { event.preventDefault(); setActiveTab("dashboard"); }}>
          <span className="brand-mark">🚑</span>
          <span>Ambulance <b>Alert</b><small>DELHI · COMMUNITY NETWORK</small></span>
        </a>
        <nav className="side-nav" aria-label="Main navigation">
          {TABS.map((tab) => (
            <button key={tab.id} className={`nav-item ${activeTab === tab.id ? "selected" : ""}`} onClick={() => setActiveTab(tab.id)}>
              <span className="nav-icon">{tab.icon}</span>{tab.label}
            </button>
          ))}
        </nav>
        <div className={`connection-card ${connected ? "online" : "offline"}`}>
          <span className="connection-dot" />
          <span><b>{connected ? "Live system online" : "Reconnecting…"}</b><small>Delhi, India</small></span>
        </div>
        <p className="sidebar-note">Demo prototype.<br />Emergency mein <b>112</b> call karein.</p>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand"><span>🚑</span> Ambulance <b>Alert</b></div>
          <div><p className="eyebrow">DELHI EMERGENCY RESPONSE</p><h1>{TABS.find((tab) => tab.id === activeTab)?.label}</h1></div>
          <div className={`status-pill ${connected ? "connected" : "disconnected"}`}><i />{connected ? "Live system online" : "Connecting…"}</div>
        </header>
        {appError && <div className="error-banner" role="alert"><span>⚠</span><span>{appError}</span><button aria-label="Dismiss error" onClick={() => setAppError("")}>×</button></div>}

        <div className={activeTab === "dashboard" ? "screen" : "screen screen-hidden"} aria-hidden={activeTab !== "dashboard"}>
          <Dashboard state={appState} onOpenDriver={() => setActiveTab("driver")} refreshKey={activeTab} />
        </div>
        <div className={activeTab === "driver" ? "screen" : "screen screen-hidden"} aria-hidden={activeTab !== "driver"}>
          <DriverScreen connected={connected} socket={socket} state={appState} refreshKey={activeTab} />
        </div>
        <div className={activeTab === "volunteer" ? "screen" : "screen screen-hidden"} aria-hidden={activeTab !== "volunteer"}>
          <VolunteerScreen connected={connected} socket={socket} state={appState} volunteer={onlineVolunteer} refreshKey={activeTab} />
        </div>
        <footer className="emergency-note">Demo prototype. In a real emergency call <a href="tel:112">112</a>.</footer>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {TABS.map((tab) => (
          <button key={tab.id} className={activeTab === tab.id ? "selected" : ""} onClick={() => setActiveTab(tab.id)}>
            <span>{tab.icon}</span>{tab.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function Dashboard({ state, onOpenDriver, refreshKey }) {
  const activeTrips = state.activeTrips || [];
  const history = state.history || [];
  const completedCount = history.filter((trip) => trip.status === "Completed").length;
  const clearedCount = history.reduce((total, trip) => total + (trip.volunteersCleared || 0), 0);
  return (
    <section className="dashboard-screen">
      <div className="stat-grid">
        <StatCard icon="🚑" label="Active ambulances" value={activeTrips.length} color="red" />
        <StatCard icon="✚" label="Volunteers online" value={state.volunteersOnline || 0} color="green" />
        <StatCard icon="✓" label="Completed trips" value={completedCount} color="blue" />
        <StatCard icon="🛡" label="Road clearances" value={clearedCount} color="purple" />
      </div>

      <div className="section-heading">
        <div><p className="eyebrow">LIVE SITUATION</p><h2>Delhi response map</h2></div>
        <button className="button button-primary button-small" onClick={onOpenDriver}>＋ Start a trip</button>
      </div>
      <div className="dashboard-map-card">
        <MapView activeTrips={activeTrips} volunteers={state.volunteers || []} refreshKey={refreshKey} />
        <aside className="live-trip-list">
          <div className="card-title-row"><h3>Live trip info</h3><span className="live-tag">LIVE</span></div>
          {activeTrips.length === 0 ? (
            <div className="empty-mini"><span>🛣️</span><b>Abhi koi active ambulance nahi</b><small>Driver tab se demo trip shuru karein.</small></div>
          ) : activeTrips.map((trip) => (
            <div className="live-trip-item" key={trip.id}>
              <b>{trip.hospital}</b>
              <span>Priority: <strong className={trip.priority === "Critical" ? "critical-text" : "serious-text"}>{trip.priority}</strong></span>
              <span>ETA: {trip.etaMinutes ?? "—"} min · {formatDistance(trip.distanceRemainingKm || 0)} baaki</span>
              <span>✚ {trip.volunteersCleared || 0} volunteers cleared</span>
            </div>
          ))}
        </aside>
      </div>
      <div className="signal-note"><span>🚦</span> Traffic signal indicators are a simulation, not connected to real traffic lights.</div>

      <section className="history-card">
        <div className="section-heading compact">
          <div><p className="eyebrow">RECENT ACTIVITY</p><h2>Trip history</h2></div>
          <span className="muted">{history.length} trips</span>
        </div>
        {history.length === 0 ? (
          <div className="empty-state"><span>📋</span><h3>Trip history abhi khaali hai</h3><p>Completed ya interrupted trips yahan dikhengi.</p></div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Date & time</th><th>Hospital</th><th>Priority</th><th>Status</th><th>Distance</th><th>Volunteers</th></tr></thead>
              <tbody>{history.slice(0, 20).map((trip) => (
                <tr key={trip.id}>
                  <td>{new Date(trip.completedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td>{trip.hospital}</td>
                  <td><span className={`priority-badge ${trip.priority === "Critical" ? "critical" : "serious"}`}>{trip.priority}</span></td>
                  <td><span className={`status-badge ${trip.status === "Completed" ? "complete" : "interrupted"}`}>{trip.status}</span></td>
                  <td>{trip.distanceKm} km</td><td>{trip.volunteersCleared || 0}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}

function StatCard({ icon, label, value, color }) {
  return <div className="stat-card"><span className={`stat-icon ${color}`}>{icon}</span><div><b>{value}</b><span>{label}</span></div></div>;
}

function DriverScreen({ connected, socket: liveSocket, state, refreshKey }) {
  const [hospitalId, setHospitalId] = useState("aiims");
  const [priority, setPriority] = useState("Critical");
  const [mode, setMode] = useState("simulation");
  const [startPoint, setStartPoint] = useState(null);
  const [routePreview, setRoutePreview] = useState([]);
  const [activeTrip, setActiveTrip] = useState(null);
  const [starting, setStarting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState("");
  const [destinationReached, setDestinationReached] = useState(false);
  const tripRef = useRef(null);
  const { request: requestLocation, error: locationError } = useLocation();

  useEffect(() => {
    const handleStarted = (trip) => {
      tripRef.current = trip;
      setActiveTrip(trip);
      setRoutePreview(trip.route);
      setStarting(false);
      setMessage("Trip live hai — nearby volunteers ko alert bheja gaya.");
      setDestinationReached(false);
    };
    const handleEnded = () => {
      tripRef.current = null;
      setActiveTrip(null);
      setEnding(false);
      setDestinationReached(false);
      setMessage("Trip end ho gayi. History dashboard par save hai.");
    };
    liveSocket.on("trip_started", handleStarted);
    liveSocket.on("trip_ended", handleEnded);
    return () => {
      liveSocket.off("trip_started", handleStarted);
      liveSocket.off("trip_ended", handleEnded);
    };
  }, [liveSocket]);

  useEffect(() => {
    if (!activeTrip || activeTrip.mode !== "simulation") return undefined;
    const timer = window.setInterval(() => {
      const currentTrip = tripRef.current;
      if (!currentTrip) return;
      const moved = moveAlongRoute(currentTrip.route, currentTrip.routeIndex, currentTrip.position, 8.33);
      const nextTrip = { ...currentTrip, ...moved };
      tripRef.current = nextTrip;
      setActiveTrip(nextTrip);
      liveSocket.emit("update_trip", {
        tripId: nextTrip.id,
        position: nextTrip.position,
        routeIndex: nextTrip.routeIndex
      });
      if (nextTrip.routeIndex >= nextTrip.route.length - 1) setDestinationReached(true);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeTrip?.id, activeTrip?.mode, liveSocket]);

  useEffect(() => {
    if (!activeTrip || activeTrip.mode !== "gps" || !navigator.geolocation) return undefined;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        const currentTrip = tripRef.current;
        if (!currentTrip) return;
        const nextTrip = { ...currentTrip, position: point, routeIndex: nearestRouteIndex(currentTrip.route, point) };
        tripRef.current = nextTrip;
        setActiveTrip(nextTrip);
        liveSocket.emit("update_trip", { tripId: nextTrip.id, position: point, routeIndex: nextTrip.routeIndex });
      },
      (error) => setMessage(`GPS update nahi ho paaya: ${error.message}. GPS permission check karein.`),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10_000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [activeTrip?.id, activeTrip?.mode, liveSocket]);

  const chooseStart = (point) => {
    if (!activeTrip) {
      setStartPoint(point);
      setRoutePreview([]);
      setMessage(`Starting location set: ${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`);
      setWarning("");
    }
  };

  const startTrip = async () => {
    if (!connected) return setMessage("Server se connection nahi hai. Thodi der mein try karein.");
    if (!startPoint) return setMessage("Pehle map par click karke starting point set karein.");
    if (!hospitalId || !HOSPITALS[hospitalId]) return setMessage("Hospital select karein.");
    setStarting(true);
    setMessage("");
    setWarning("");
    const hospital = HOSPITALS[hospitalId];
    let route;
    try {
      route = await fetchRoute(startPoint, hospital.location);
    } catch (error) {
      route = straightLineRoute(startPoint, hospital.location);
      setWarning(`OSRM route unavailable (${error.message}); straight-line fallback dikhaya ja raha hai.`);
    }
    setRoutePreview(route);
    liveSocket.emit("start_trip", { hospitalId, priority, mode, route });
    window.setTimeout(() => setStarting(false), 5000);
  };

  const endTrip = () => {
    if (!activeTrip || ending) return;
    setEnding(true);
    liveSocket.emit("end_trip", { tripId: activeTrip.id });
  };

  const useGpsAsStart = () => requestLocation((point) => {
    setStartPoint(point);
    setMessage("GPS starting location set ho gayi.");
  });

  const serverTrip = (state.activeTrips || []).find((trip) => trip.id === activeTrip?.id);
  const displayedTrip = serverTrip ? { ...activeTrip, ...serverTrip } : activeTrip;

  return (
    <section className="driver-layout">
      <div className="driver-panel panel">
        <div className="panel-heading"><span className="panel-icon red">🚑</span><div><p className="eyebrow">EMERGENCY VEHICLE</p><h2>Driver panel</h2></div></div>
        <label className="field-label" htmlFor="hospital">Destination hospital</label>
        <select id="hospital" value={hospitalId} onChange={(event) => setHospitalId(event.target.value)} disabled={Boolean(activeTrip)}>
          {Object.entries(HOSPITALS).map(([id, hospital]) => <option value={id} key={id}>{hospital.name}</option>)}
        </select>

        <fieldset className="choice-group" disabled={Boolean(activeTrip)}>
          <legend>Priority</legend>
          <label className={`choice-card ${priority === "Critical" ? "active critical-choice" : ""}`}>
            <input type="radio" name="priority" value="Critical" checked={priority === "Critical"} onChange={() => setPriority("Critical")} />
            <span className="radio-dot" />Critical
          </label>
          <label className={`choice-card ${priority === "Serious" ? "active serious-choice" : ""}`}>
            <input type="radio" name="priority" value="Serious" checked={priority === "Serious"} onChange={() => setPriority("Serious")} />
            <span className="radio-dot" />Serious
          </label>
        </fieldset>

        <fieldset className="choice-group mode-group" disabled={Boolean(activeTrip)}>
          <legend>Trip mode</legend>
          <label className={`choice-card ${mode === "simulation" ? "active" : ""}`}>
            <input type="radio" name="mode" value="simulation" checked={mode === "simulation"} onChange={() => setMode("simulation")} />
            <span className="radio-dot" />Simulation
          </label>
          <label className={`choice-card ${mode === "gps" ? "active" : ""}`}>
            <input type="radio" name="mode" value="gps" checked={mode === "gps"} onChange={() => setMode("gps")} />
            <span className="radio-dot" />Real GPS
          </label>
        </fieldset>

        <div className="location-prompt">
          <span className="location-pin">⌖</span>
          <div><b>{startPoint ? "Starting location set" : "Set starting location"}</b><small>{startPoint ? `${startPoint.lat.toFixed(4)}, ${startPoint.lng.toFixed(4)}` : "Map par click karein ya GPS use karein"}</small></div>
          {!activeTrip && <button className="icon-button" title="Use current GPS location" onClick={useGpsAsStart}>◎</button>}
        </div>
        {locationError && <p className="inline-error">{locationError}</p>}

        {!activeTrip ? (
          <button className="button button-primary start-button" onClick={startTrip} disabled={starting || !connected}>
            {starting ? "Route bana rahe hain…" : "▶  Start trip"}
          </button>
        ) : (
          <button className="button button-danger start-button" onClick={endTrip} disabled={ending}>
            {ending ? "Trip end ho rahi hai…" : "■  End trip"}
          </button>
        )}
        {message && <p className="inline-message" role="status">{message}</p>}
        {warning && <p className="inline-warning" role="status">{warning}</p>}

        {displayedTrip && (
          <div className="driver-metrics">
            <div><span>ETA</span><b>{displayedTrip.etaMinutes ?? "—"} min</b></div>
            <div><span>Distance left</span><b>{formatDistance(displayedTrip.distanceRemainingKm || 0)}</b></div>
            <div><span>Raasta clear</span><b>{displayedTrip.volunteersCleared || 0} volunteers</b></div>
          </div>
        )}
        {destinationReached && <div className="success-message">Hospital ke paas pahunch gaye. Trip end karna na bhoolein.</div>}
        <div className="simulation-note"><span>🚦</span><span>Traffic signals demo simulation hain; real signals se connected nahi.</span></div>
      </div>

      <div className="driver-map-column">
        <div className="map-toolbar"><span>{activeTrip ? "Ambulance live location" : "Trip route preview"}</span><span className="map-mode-hint">{activeTrip?.mode === "simulation" ? "30 km/h simulation" : "Delhi map · OSM"}</span></div>
        <MapView
          activeTrips={activeTrip ? [{ ...displayedTrip, destination: HOSPITALS[activeTrip.hospitalId]?.location }] : []}
          routePreview={activeTrip ? [] : routePreview}
          startPoint={activeTrip ? null : startPoint}
          onMapClick={chooseStart}
          mapMode={activeTrip ? "view" : "click-start"}
          refreshKey={`${refreshKey}-${activeTrip?.id || "driver"}`}
        />
        <div className="map-bottom-info">
          <span><i className="legend-dot blue" /> Ambulance route</span>
          <span><i className="legend-dot amber" /> Traffic light simulation</span>
          <span>🟢 Green signal just ahead · simulated</span>
        </div>
      </div>
    </section>
  );
}

function VolunteerScreen({ connected, socket: liveSocket, state, volunteer, refreshKey }) {
  const [location, setLocation] = useState(volunteer?.position || null);
  const [alert, setAlert] = useState(null);
  const [clearedTripId, setClearedTripId] = useState(null);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const [message, setMessage] = useState("");
  const announcedTrip = useRef(null);
  const { request: requestLocation, error: locationError } = useLocation();
  const activeTrips = state.activeTrips || [];

  useEffect(() => {
    if (volunteer?.position) setLocation(volunteer.position);
  }, [volunteer?.position?.lat, volunteer?.position?.lng]);

  useEffect(() => {
    const handleAlert = (nextAlert) => {
      if (nextAlert.active) {
        setAlert(nextAlert);
        setClearedTripId((previous) => previous === nextAlert.tripId ? previous : null);
      } else {
        setAlert((current) => current?.tripId === nextAlert.tripId ? null : current);
        setClearedTripId((current) => current === nextAlert.tripId ? null : current);
      }
    };
    const handleCleared = ({ tripId }) => {
      setClearedTripId(tripId);
      setMessage("Shukriya! Aapka raasta clear confirmation share ho gaya.");
    };
    liveSocket.on("volunteer_alert", handleAlert);
    liveSocket.on("way_cleared", handleCleared);
    return () => {
      liveSocket.off("volunteer_alert", handleAlert);
      liveSocket.off("way_cleared", handleCleared);
    };
  }, [liveSocket]);

  useEffect(() => {
    if (!alert?.active || announcedTrip.current === alert.tripId) return;
    announcedTrip.current = alert.tripId;
    if (vibrationEnabled && "vibrate" in navigator) navigator.vibrate([250, 120, 250]);
    if (voiceEnabled && "speechSynthesis" in window) {
      const utterance = new SpeechSynthesisUtterance("Ambulance aa rahi hai. Kripya raasta dein.");
      utterance.lang = "hi-IN";
      window.speechSynthesis.speak(utterance);
    }
  }, [alert?.active, alert?.tripId, vibrationEnabled, voiceEnabled]);

  const setVolunteerLocation = (point) => {
    if (!connected) {
      setMessage("Server connect nahi hai. Connection aane par dobara location set karein.");
      return;
    }
    setLocation(point);
    setMessage("Aap volunteer network mein online hain.");
    liveSocket.emit(volunteer ? "volunteer_location" : "register_volunteer", { position: point });
  };

  const useCurrentLocation = () => requestLocation(setVolunteerLocation);
  const clearWay = () => {
    if (!alert?.tripId || clearedTripId === alert.tripId) return;
    liveSocket.emit("clear_way", { tripId: alert.tripId });
  };
  const alertTrip = activeTrips.find((trip) => trip.id === alert?.tripId);
  const alertHospital = alert?.hospital || alertTrip?.hospital || "Hospital";
  const alertPriority = alert?.priority || alertTrip?.priority || "Serious";
  const alertDistance = alert?.distanceMeters ?? (location && alertTrip?.position ? Math.round(distanceMeters(location, alertTrip.position)) : null);

  return (
    <section className="volunteer-layout">
      <div className="volunteer-panel panel">
        <div className="panel-heading"><span className="panel-icon green">✚</span><div><p className="eyebrow">COMMUNITY NETWORK</p><h2>Volunteer alert</h2></div></div>
        {!location ? (
          <div className="volunteer-join">
            <div className="join-illustration">📍</div>
            <h3>Apni location share karein</h3>
            <p>Aapke aas-paas ambulance aane par alert milega. Location sirf live session mein use hoti hai.</p>
            <button className="button button-primary" onClick={useCurrentLocation} disabled={!connected}>◎  Use my GPS</button>
            <span className="or-divider">ya map par click karein</span>
          </div>
        ) : alert ? (
          <div className={`alert-card ${alertPriority === "Critical" ? "critical-alert" : "serious-alert"}`}>
            <div className="alert-topline"><span>🚨 EMERGENCY ALERT</span><i className="pulse-dot" /></div>
            <div className="alert-main">
              <h2>Ambulance aa rahi hai!</h2>
              <p>{alertHospital}</p>
            </div>
            <div className="alert-details">
              <div><b>{alertDistance === null ? "—" : `${alertDistance} m`}</b><span>Aapse doori</span></div>
              <div><b className={alertPriority === "Critical" ? "critical-text" : "serious-text"}>{alertPriority}</b><span>Priority</span></div>
            </div>
            {clearedTripId === alert.tripId ? (
              <div className="cleared-confirmation">✓  Maine raasta de diya — shukriya!</div>
            ) : (
              <button className="button button-success clear-button" onClick={clearWay}>✓  Maine raasta de diya</button>
            )}
            <p className="alert-disclaimer">Surakshit jagah par rahein. Sadak par na utarein.</p>
          </div>
        ) : (
          <div className="volunteer-waiting">
            <span className="waiting-icon">✓</span><h3>Aap online hain</h3>
            <p>Ambulance 500 m ke andar ya agle 1 km ke route par aayegi to alert milega.</p>
            <button className="button button-outline" onClick={useCurrentLocation}>↻ Update location</button>
          </div>
        )}
        {locationError && <p className="inline-error">{locationError}</p>}
        {message && <p className="inline-message" role="status">{message}</p>}
        {location && (
          <div className="alert-preferences">
            <label><input type="checkbox" checked={voiceEnabled} onChange={(event) => setVoiceEnabled(event.target.checked)} /> 🔊 Hindi voice alert</label>
            <label><input type="checkbox" checked={vibrationEnabled} onChange={(event) => setVibrationEnabled(event.target.checked)} /> ▥ Vibration alert</label>
          </div>
        )}
        <div className="privacy-note">🔒 Location live session ke liye hai; server restart par volunteers reset ho jaate hain.</div>
      </div>
      <div className="volunteer-map-column">
        <div className="map-toolbar"><span>Volunteer & ambulance map</span><span className="map-mode-hint">{volunteer ? "● You are online" : "Set location on map"}</span></div>
        <MapView
          activeTrips={activeTrips}
          volunteers={state.volunteers || []}
          startPoint={null}
          onMapClick={setVolunteerLocation}
          mapMode={location ? "view" : "click-volunteer"}
          refreshKey={`${refreshKey}-${volunteer?.id || "volunteer"}`}
        />
        <div className="map-bottom-info"><span><i className="legend-dot blue" /> Ambulance route</span><span><i className="legend-dot green" /> Volunteers online</span></div>
      </div>
    </section>
  );
}

export default App;
