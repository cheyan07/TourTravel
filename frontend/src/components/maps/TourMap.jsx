import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Compass, RotateCcw, AlertTriangle, MapPin, Sparkles, Info } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';

/**
 * Validates a GeoJSON coordinate pair [longitude, latitude].
 * Standard GeoJSON rule: index 0 is Longitude (-180 to 180), index 1 is Latitude (-90 to 90).
 */
function isValidCoordinatePair(coords) {
  if (!Array.isArray(coords) || coords.length !== 2) return false;
  const [lng, lat] = coords;
  return (
    typeof lng === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

/**
 * Sanitizes and orders starting location and intermediate itinerary waypoints.
 * Guaranteed schema:
 * - Start location is always Day 0 (isStart: true)
 * - Intermediate waypoints are sorted stably by day number ascending
 * - Invalid, null, NaN or out-of-bounds coordinates are discarded gracefully
 */
function sanitizeTourLocations(startLocation, locations) {
  const result = [];

  // 1) Validate starting location
  if (
    startLocation &&
    (!startLocation.type || startLocation.type === 'Point') &&
    isValidCoordinatePair(startLocation.coordinates)
  ) {
    result.push({
      coordinates: [Number(startLocation.coordinates[0]), Number(startLocation.coordinates[1])],
      description:
        typeof startLocation.description === 'string' && startLocation.description.trim()
          ? startLocation.description.trim()
          : 'Expedition Trailhead & Basecamp',
      address: typeof startLocation.address === 'string' ? startLocation.address.trim() : '',
      day: 0,
      isStart: true,
      id: 'start-0',
    });
  }

  // 2) Validate intermediate waypoints
  if (Array.isArray(locations) && locations.length > 0) {
    const validWaypoints = [];

    locations.forEach((loc, index) => {
      if (!loc) return;
      if (loc.type && loc.type !== 'Point') return;
      if (!isValidCoordinatePair(loc.coordinates)) return;

      const dayNumber =
        typeof loc.day === 'number' && Number.isFinite(loc.day) && loc.day >= 0
          ? loc.day
          : index + 1;

      validWaypoints.push({
        coordinates: [Number(loc.coordinates[0]), Number(loc.coordinates[1])],
        description:
          typeof loc.description === 'string' && loc.description.trim()
            ? loc.description.trim()
            : `Waypoint #${index + 1}`,
        day: dayNumber,
        isStart: false,
        id: loc._id || loc.id || `loc-${index}`,
      });
    });

    // Stable sort by day ascending
    validWaypoints.sort((a, b) => a.day - b.day);
    result.push(...validWaypoints);
  }

  return result;
}

/**
 * Creates a GeoJSON LineString Feature connecting itinerary waypoints sequentially.
 */
function createRouteFeature(locationsList) {
  const coordinates = locationsList.map(loc => loc.coordinates);
  if (coordinates.length < 2) {
    return {
      type: 'FeatureCollection',
      features: [],
    };
  }

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          title: 'Expedition Itinerary Track',
        },
        geometry: {
          type: 'LineString',
          coordinates,
        },
      },
    ],
  };
}

/**
 * Creates an XSS-safe DOM node for the Mapbox Popup.
 * Follows TourTravel high-contrast technical UI styling.
 * NEVER uses raw string interpolation in innerHTML to prevent XSS.
 */
function createSafePopupContent(loc, isDark) {
  const card = document.createElement('div');
  card.className = 'tourtravel-popup-card';
  card.style.cssText = `
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 3px 2px 2px 2px;
    min-width: 210px;
    max-width: 290px;
    box-sizing: border-box;
    font-family: 'Inter', system-ui, -apple-system, sans-serif;
  `;

  // --- 1. Day / Status Header Badge ---
  const headerRow = document.createElement('div');
  headerRow.style.cssText = `
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 1px;
  `;

  const dayBadge = document.createElement('span');
  dayBadge.style.cssText = `
    display: inline-flex;
    align-items: center;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    padding: 2px 7px;
    border-radius: 1px;
    background-color: ${loc.isStart ? '#63F76B' : isDark ? '#272C28' : '#121212'};
    color: ${loc.isStart ? '#121212' : isDark ? '#63F76B' : '#FFFFFF'};
    border: 1px solid ${loc.isStart ? '#63F76B' : isDark ? '#3A413B' : '#121212'};
  `;
  dayBadge.textContent = loc.isStart ? 'DAY 0 · STARTING POINT' : `DAY ${loc.day}`;
  headerRow.appendChild(dayBadge);

  const telemetryTag = document.createElement('span');
  telemetryTag.style.cssText = `
    font-family: ui-monospace, monospace;
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: ${isDark ? '#8C938D' : '#6B6B67'};
    text-transform: uppercase;
  `;
  telemetryTag.textContent = loc.isStart ? 'BASECAMP' : `WAYPOINT #${loc.day}`;
  headerRow.appendChild(telemetryTag);

  card.appendChild(headerRow);

  // --- 2. Location Heading (uppercase) ---
  const title = document.createElement('h4');
  title.style.cssText = `
    margin: 2px 0 0 0;
    font-family: 'Inter', system-ui, -apple-system, sans-serif;
    font-size: 14px;
    font-weight: 800;
    line-height: 1.3;
    letter-spacing: -0.01em;
    text-transform: uppercase;
    color: ${isDark ? '#F3F4F0' : '#121212'};
    word-break: break-word;
  `;
  title.textContent = loc.description || (loc.isStart ? 'Expedition Base' : `Day ${loc.day}`);
  card.appendChild(title);

  // --- 3. Subtle Divider ---
  const divider = document.createElement('div');
  divider.style.cssText = `
    height: 1px;
    width: 100%;
    background-color: ${isDark ? '#2D332E' : '#ECECE6'};
    margin: 2px 0;
  `;
  card.appendChild(divider);

  // --- 4. Structured Itinerary Metadata List ---
  const detailsList = document.createElement('div');
  detailsList.style.cssText = `
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 11px;
    line-height: 1.4;
  `;

  // Row: Location: [loc.description]
  const locRow = document.createElement('div');
  locRow.style.cssText = 'display: flex; align-items: baseline; gap: 6px;';

  const locLabel = document.createElement('span');
  locLabel.style.cssText = `
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
    font-size: 10px;
    font-weight: 700;
    color: ${isDark ? '#8C938D' : '#6B6B67'};
    text-transform: uppercase;
    letter-spacing: 0.05em;
    min-width: 86px;
    flex-shrink: 0;
  `;
  locLabel.textContent = 'Location:';
  locRow.appendChild(locLabel);

  const locVal = document.createElement('span');
  locVal.style.cssText = `
    font-weight: 600;
    color: ${isDark ? '#F3F4F0' : '#141414'};
    word-break: break-word;
  `;
  locVal.textContent = loc.description;
  locRow.appendChild(locVal);
  detailsList.appendChild(locRow);

  // Row: Itinerary Stop: [loc.day / Start / Departure Basecamp]
  const stopRow = document.createElement('div');
  stopRow.style.cssText = 'display: flex; align-items: baseline; gap: 6px;';

  const stopLabel = document.createElement('span');
  stopLabel.style.cssText = `
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
    font-size: 10px;
    font-weight: 700;
    color: ${isDark ? '#8C938D' : '#6B6B67'};
    text-transform: uppercase;
    letter-spacing: 0.05em;
    min-width: 86px;
    flex-shrink: 0;
  `;
  stopLabel.textContent = 'Itinerary Stop:';
  stopRow.appendChild(stopLabel);

  const stopVal = document.createElement('span');
  stopVal.style.cssText = `
    font-weight: 600;
    color: ${loc.isStart ? '#63F76B' : isDark ? '#F3F4F0' : '#141414'};
  `;
  stopVal.textContent = loc.isStart ? 'Start / Departure Basecamp' : `${loc.day}`;
  stopRow.appendChild(stopVal);
  detailsList.appendChild(stopRow);

  // Row: Address (if provided)
  if (loc.address) {
    const addrRow = document.createElement('div');
    addrRow.style.cssText = 'display: flex; align-items: baseline; gap: 6px;';

    const addrLabel = document.createElement('span');
    addrLabel.style.cssText = `
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
      font-size: 10px;
      font-weight: 700;
      color: ${isDark ? '#8C938D' : '#6B6B67'};
      text-transform: uppercase;
      letter-spacing: 0.05em;
      min-width: 86px;
      flex-shrink: 0;
    `;
    addrLabel.textContent = 'Address:';
    addrRow.appendChild(addrLabel);

    const addrVal = document.createElement('span');
    addrVal.style.cssText = `
      font-size: 10px;
      color: ${isDark ? '#B3B8B2' : '#6B6B67'};
      word-break: break-word;
    `;
    addrVal.textContent = loc.address;
    addrRow.appendChild(addrVal);
    detailsList.appendChild(addrRow);
  }

  // Row: GPS Telemetry
  if (Array.isArray(loc.coordinates) && loc.coordinates.length === 2) {
    const coordsRow = document.createElement('div');
    coordsRow.style.cssText = 'display: flex; align-items: baseline; gap: 6px; margin-top: 1px;';

    const coordsLabel = document.createElement('span');
    coordsLabel.style.cssText = `
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
      font-size: 9px;
      font-weight: 700;
      color: ${isDark ? '#6B736C' : '#8C938D'};
      text-transform: uppercase;
      letter-spacing: 0.05em;
      min-width: 86px;
      flex-shrink: 0;
    `;
    coordsLabel.textContent = 'GPS Coord:';
    coordsRow.appendChild(coordsLabel);

    const coordsVal = document.createElement('span');
    coordsVal.style.cssText = `
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
      font-size: 9px;
      color: ${isDark ? '#8C938D' : '#8C938D'};
    `;
    const [lng, lat] = loc.coordinates;
    coordsVal.textContent = `${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`;
    coordsRow.appendChild(coordsVal);
    detailsList.appendChild(coordsRow);
  }

  card.appendChild(detailsList);
  return card;
}

/**
 * Creates accessible, theme-reactive custom SVG markers for the Mapbox canvas.
 * IMPORTANT: Does NOT apply CSS transform to root element to ensure Mapbox's internal
 * translation matrix remains intact without jumping/glitching.
 */
function createMarkerElement(loc, isDark, onMarkerClick) {
  // 1. Root element for mapboxgl.Marker
  const root = document.createElement('div');
  root.className = 'tourtravel-waypoint-marker-root';
  root.setAttribute('role', 'button');
  root.setAttribute('tabindex', '0');
  root.setAttribute(
    'aria-label',
    loc.isStart
      ? `Starting Basecamp: ${loc.description}`
      : `Day ${loc.day} Waypoint: ${loc.description}`
  );
  root.style.cssText =
    'cursor: pointer; display: block; outline: none; pointer-events: auto; user-select: none;';

  // 2. Inner container for scaling, hover animations, and SVG pin rendering
  const inner = document.createElement('div');
  inner.className = 'tourtravel-waypoint-marker-inner';
  inner.style.cssText =
    'display: flex; flex-direction: column; align-items: center; justify-content: center; transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), filter 0.2s ease; transform-origin: bottom center;';

  inner.onmouseenter = () => {
    inner.style.transform = 'scale(1.15) translateY(-2px)';
    root.style.zIndex = '50';
  };
  inner.onmouseleave = () => {
    inner.style.transform = 'scale(1) translateY(0)';
    root.style.zIndex = '10';
  };

  const primaryColor = isDark ? '#63F76B' : '#121212';
  const textColor = isDark ? '#121212' : '#FFFFFF';
  const badgeBg = isDark ? '#171A18' : '#FFFFFF';
  const strokeColor = isDark ? '#2D332E' : '#DEDED8';

  if (loc.isStart) {
    // STARTING POINT MARKER (Day 0 Compass / Star Badge)
    inner.innerHTML = `
      <div style="position: relative; display: flex; flex-direction: column; align-items: center;">
        <div style="background-color: ${primaryColor}; color: ${textColor}; font-family: ui-monospace, monospace; font-size: 9px; font-weight: 800; padding: 2px 6px; letter-spacing: 0.1em; border: 1px solid ${strokeColor}; box-shadow: 0 4px 10px rgba(0,0,0,0.35); text-transform: uppercase; margin-bottom: 2px; white-space: nowrap; border-radius: 1px;">
          START · DAY 0
        </div>
        <svg width="34" height="42" viewBox="0 0 34 42" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 4px 8px rgba(0,0,0,0.45));">
          <path d="M17 0C7.61 0 0 7.61 0 17C0 29.75 17 42 17 42C17 42 34 29.75 34 17C34 7.61 26.39 0 17 0Z" fill="${primaryColor}"/>
          <circle cx="17" cy="17" r="10" fill="${badgeBg}"/>
          <path d="M17 10L18.8 14.8L23.8 15.2L20 18.6L21.2 23.5L17 20.9L12.8 23.5L14 18.6L10.2 15.2L15.2 14.8L17 10Z" fill="${primaryColor}"/>
        </svg>
      </div>
    `;
  } else {
    // INTERMEDIATE WAYPOINT MARKER (Numbered Pin)
    inner.innerHTML = `
      <div style="position: relative; display: flex; flex-direction: column; align-items: center;">
        <svg width="30" height="38" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 4px 8px rgba(0,0,0,0.35));">
          <path d="M15 0C6.716 0 0 6.716 0 15C0 26.25 15 38 15 38C15 38 30 26.25 30 15C30 6.716 23.284 0 15 0Z" fill="${isDark ? '#202421' : '#FFFFFF'}" stroke="${primaryColor}" stroke-width="2"/>
          <circle cx="15" cy="14" r="8" fill="${primaryColor}"/>
          <text x="15" y="17.5" text-anchor="middle" fill="${textColor}" font-family="ui-monospace, monospace" font-size="10" font-weight="800">${loc.day}</text>
        </svg>
      </div>
    `;
  }

  root.appendChild(inner);

  // Prevent map drag-pan and canvas interactions from capturing clicks on markers
  const preventMapDrag = e => {
    e.stopPropagation();
  };

  root.addEventListener('pointerdown', preventMapDrag);
  root.addEventListener('mousedown', preventMapDrag);
  root.addEventListener('touchstart', preventMapDrag);
  root.addEventListener('dblclick', preventMapDrag);

  // Click & keyboard handlers to trigger popup toggle
  root.addEventListener('click', e => {
    e.stopPropagation();
    if (typeof onMarkerClick === 'function') {
      onMarkerClick(loc);
    }
  });

  root.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      if (typeof onMarkerClick === 'function') {
        onMarkerClick(loc);
      }
    }
  });

  return root;
}

export default function TourMap({
  locations,
  startLocation,
  mapHeight = 'h-[400px] sm:h-[480px] lg:h-[540px]',
  compact = false,
  className = '',
}) {
  const mapContainer = useRef(null);
  const map = useRef(null);
  const markersRef = useRef([]);
  const activePopupInfoRef = useRef(null);
  const resizeObserverRef = useRef(null);
  const lastFittedKeyRef = useRef(null);

  const { isDark } = useTheme();

  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapError, setMapError] = useState(null);
  const [isSupported] = useState(() => mapboxgl.supported());

  const token = import.meta.env.VITE_MAPBOX_TOKEN;
  const isTokenConfigured = Boolean(
    token && token.trim() !== '' && token.trim() !== 'your_mapbox_public_token_here'
  );

  // Sanitize and organize waypoints
  const sanitizedLocations = useMemo(
    () => sanitizeTourLocations(startLocation, locations),
    [startLocation, locations]
  );

  // Stable string signature of waypoints to avoid re-fitting camera when re-rendering
  const locationsKey = useMemo(() => {
    return sanitizedLocations
      .map(l => `${l.id}:${l.coordinates[0].toFixed(5)},${l.coordinates[1].toFixed(5)}`)
      .join('|');
  }, [sanitizedLocations]);

  // Cached route LineString feature
  const routeGeoJson = useMemo(() => createRouteFeature(sanitizedLocations), [sanitizedLocations]);

  /**
   * Fits camera viewport to encompass all valid tour stops with responsive padding.
   * Only called on initial load or explicit user button clicks.
   */
  const handleFitEntireRoute = useCallback(
    (duration = 1000) => {
      if (!map.current || sanitizedLocations.length === 0) return;

      if (sanitizedLocations.length === 1) {
        map.current.flyTo({
          center: sanitizedLocations[0].coordinates,
          zoom: 11,
          essential: true,
          duration,
        });
        return;
      }

      const bounds = new mapboxgl.LngLatBounds();
      sanitizedLocations.forEach(loc => {
        bounds.extend(loc.coordinates);
      });

      map.current.fitBounds(bounds, {
        padding: {
          top: 80,
          bottom: 70,
          left: 70,
          right: 70,
        },
        maxZoom: 13,
        duration,
        essential: true,
      });
    },
    [sanitizedLocations]
  );

  /**
   * Initializes or updates route line GeoJSON layers.
   */
  const syncRouteLayer = useCallback(() => {
    if (!map.current) return;

    const source = map.current.getSource('itinerary-route');
    if (source) {
      source.setData(routeGeoJson);
    } else {
      map.current.addSource('itinerary-route', {
        type: 'geojson',
        data: routeGeoJson,
      });
    }

    // Outer Casing Layer (High-contrast route boundary)
    if (!map.current.getLayer('itinerary-route-casing')) {
      map.current.addLayer({
        id: 'itinerary-route-casing',
        type: 'line',
        source: 'itinerary-route',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': isDark ? '#171A18' : '#FFFFFF',
          'line-width': ['interpolate', ['linear'], ['zoom'], 4, 5, 12, 8],
          'line-opacity': 0.85,
        },
      });
    }

    // Primary Track Layer (Neon Green in dark mode, Deep Charcoal in light mode)
    if (!map.current.getLayer('itinerary-route-line')) {
      map.current.addLayer({
        id: 'itinerary-route-line',
        type: 'line',
        source: 'itinerary-route',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': isDark ? '#63F76B' : '#121212',
          'line-width': ['interpolate', ['linear'], ['zoom'], 4, 3, 12, 5],
          'line-dasharray': [2, 1.5],
          'line-opacity': 0.95,
        },
      });
    }
  }, [routeGeoJson, isDark]);

  /**
   * Toggles the popup anchored directly above the selected waypoint marker.
   * STRICT GUARANTEES:
   * 1. Does NOT call flyTo, panTo, easeTo, or fitBounds (camera center and zoom are 100% preserved).
   * 2. Clicking the currently open marker toggles its popup closed.
   * 3. Clicking any other marker closes the previously opened popup and opens the new one.
   */
  const toggleWaypointPopup = useCallback(
    loc => {
      if (!map.current) return;

      // Toggle close if clicking the currently active marker
      if (activePopupInfoRef.current && activePopupInfoRef.current.id === loc.id) {
        activePopupInfoRef.current.popup.remove();
        activePopupInfoRef.current = null;
        return;
      }

      // Close previous popup if a different marker was clicked
      if (activePopupInfoRef.current) {
        activePopupInfoRef.current.popup.remove();
        activePopupInfoRef.current = null;
      }

      const markerHeight = loc.isStart ? 54 : 40;

      // Mapbox auto-anchor offsets so popup positions cleanly above marker tip
      // and safely flips if near container edges without overlapping
      const popup = new mapboxgl.Popup({
        offset: {
          bottom: [0, -markerHeight],
          'bottom-left': [0, -markerHeight],
          'bottom-right': [0, -markerHeight],
          top: [0, 10],
          'top-left': [0, 10],
          'top-right': [0, 10],
          left: [16, -markerHeight / 2],
          right: [-16, -markerHeight / 2],
        },
        closeButton: true,
        closeOnClick: true,
        focusAfterOpen: false,
        maxWidth: '320px',
        className: 'tourtravel-mapbox-popup',
      });

      const contentNode = createSafePopupContent(loc, isDark);
      popup.setDOMContent(contentNode);

      // Keep activePopupInfoRef synced if popup is closed via 'x' button or canvas click
      popup.on('close', () => {
        if (activePopupInfoRef.current?.popup === popup) {
          activePopupInfoRef.current = null;
        }
      });

      // Add to map at exact marker coordinates WITHOUT any camera pan/zoom
      popup.setLngLat(loc.coordinates).addTo(map.current);
      activePopupInfoRef.current = { id: loc.id, popup };
    },
    [isDark]
  );

  /**
   * Renders markers and hooks toggleWaypointPopup.
   */
  const syncMarkers = useCallback(() => {
    if (!map.current) return;

    // Clean up existing markers
    markersRef.current.forEach(marker => marker.remove());
    markersRef.current = [];

    // If a popup is active, update its DOM content to match current theme
    if (activePopupInfoRef.current) {
      const activeId = activePopupInfoRef.current.id;
      const targetLoc = sanitizedLocations.find(l => l.id === activeId);
      if (targetLoc) {
        activePopupInfoRef.current.popup.setDOMContent(createSafePopupContent(targetLoc, isDark));
      } else {
        activePopupInfoRef.current.popup.remove();
        activePopupInfoRef.current = null;
      }
    }

    sanitizedLocations.forEach(loc => {
      const markerEl = createMarkerElement(loc, isDark, () => {
        toggleWaypointPopup(loc);
      });

      const marker = new mapboxgl.Marker({
        element: markerEl,
        anchor: 'bottom',
      })
        .setLngLat(loc.coordinates)
        .addTo(map.current);

      markersRef.current.push(marker);
    });
  }, [sanitizedLocations, isDark, toggleWaypointPopup]);

  // =========================================================================
  // 1. Map Initialization Lifecycle
  // =========================================================================
  useEffect(() => {
    if (!isTokenConfigured || !isSupported) return;
    if (!mapContainer.current) return;
    if (map.current) return; // Prevent duplicate instantiation

    mapboxgl.accessToken = token.trim();

    try {
      // Mapbox Standard Style with native lightPreset configuration
      const mapInstance = new mapboxgl.Map({
        container: mapContainer.current,
        style: 'mapbox://styles/mapbox/standard',
        config: {
          basemap: {
            lightPreset: isDark ? 'night' : 'day',
          },
        },
        cooperativeGestures: true, // Prevents scroll hijacking on desktop & mobile
        attributionControl: false,
        pitchWithRotate: true,
        maxPitch: 65,
      });

      map.current = mapInstance;

      // 1) Compact attribution control (bottom-right)
      mapInstance.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');

      // 2) Navigation controls (zoom +/- & 3D compass orientation)
      mapInstance.addControl(
        new mapboxgl.NavigationControl({
          showCompass: true,
          visualizePitch: true,
        }),
        'top-right'
      );

      // 3) Fullscreen expansion control
      mapInstance.addControl(
        new mapboxgl.FullscreenControl({
          container: mapContainer.current,
        }),
        'top-right'
      );

      // 4) User geolocation control (only requests permission on explicit user click)
      const geolocate = new mapboxgl.GeolocateControl({
        positionOptions: {
          enableHighAccuracy: true,
        },
        trackUserLocation: false,
        showUserHeading: false,
      });
      mapInstance.addControl(geolocate, 'top-right');

      // Map error safety handler
      mapInstance.on('error', err => {
        // Suppress non-critical tile cancellation or 404s
        if (err?.error?.status !== 404 && err?.error?.status !== 0) {
          console.warn('[Mapbox Telemetry Alert]', err?.error?.message || err);
        }
      });

      // Handle style readiness and add itinerary data
      mapInstance.once('load', () => {
        setMapLoaded(true);
        syncRouteLayer();
        syncMarkers();
        lastFittedKeyRef.current = locationsKey;
        handleFitEntireRoute(0);
      });

      // Handle standard style reloads if triggered
      mapInstance.on('style.load', () => {
        syncRouteLayer();
      });

      // Resize observer to handle dynamic responsive container sizing
      if (window.ResizeObserver) {
        resizeObserverRef.current = new ResizeObserver(() => {
          if (map.current) {
            map.current.resize();
          }
        });
        resizeObserverRef.current.observe(mapContainer.current);
      }
    } catch (err) {
      console.error('[Mapbox Init Error]', err);
      setMapError('Failed to initialize Mapbox WebGL engine.');
    }

    return () => {
      // Clean up ResizeObserver
      if (resizeObserverRef.current) {
        resizeObserverRef.current.disconnect();
        resizeObserverRef.current = null;
      }

      // Clean up markers and popups
      markersRef.current.forEach(marker => marker.remove());
      markersRef.current = [];

      if (activePopupInfoRef.current) {
        activePopupInfoRef.current.popup.remove();
        activePopupInfoRef.current = null;
      }

      // Clean up Mapbox instance
      if (map.current) {
        map.current.remove();
        map.current = null;
      }
      setMapLoaded(false);
    };
  }, [isTokenConfigured, isSupported]); // Only run on mount / token change

  // =========================================================================
  // 2. Dynamic Theme Switching (Mapbox Standard setConfigProperty)
  // =========================================================================
  useEffect(() => {
    if (!map.current) return;

    const targetPreset = isDark ? 'night' : 'day';

    // Official Mapbox Standard API: setConfigProperty avoids full style reload
    if (map.current.isStyleLoaded()) {
      map.current.setConfigProperty('basemap', 'lightPreset', targetPreset);
    } else {
      map.current.once('style.load', () => {
        map.current.setConfigProperty('basemap', 'lightPreset', targetPreset);
      });
    }

    // Update custom route line paint colors without rebuilding layers
    if (map.current.getLayer('itinerary-route-line')) {
      map.current.setPaintProperty(
        'itinerary-route-line',
        'line-color',
        isDark ? '#63F76B' : '#121212'
      );
    }
    if (map.current.getLayer('itinerary-route-casing')) {
      map.current.setPaintProperty(
        'itinerary-route-casing',
        'line-color',
        isDark ? '#171A18' : '#FFFFFF'
      );
    }

    // Re-render markers and update open popup with proper theme contrast
    syncMarkers();
  }, [isDark, syncMarkers]);

  // =========================================================================
  // 3. Dynamic Data Updates (Props changed while component mounted)
  // =========================================================================
  useEffect(() => {
    if (!map.current || !mapLoaded) return;
    syncRouteLayer();
    syncMarkers();

    // Only fit route camera if locations actually changed (never on marker click or re-renders)
    if (lastFittedKeyRef.current !== locationsKey) {
      lastFittedKeyRef.current = locationsKey;
      handleFitEntireRoute(1000);
    }
  }, [locationsKey, mapLoaded, syncRouteLayer, syncMarkers, handleFitEntireRoute]);

  // =========================================================================
  // RENDER: Fallback & Empty States
  // =========================================================================

  // 1) WebGL unsupported
  if (!isSupported) {
    return (
      <div className="w-full h-80 bg-[#FAFAF8] dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] flex flex-col items-center justify-center p-8 text-center font-mono">
        <AlertTriangle className="w-7 h-7 text-[#121212] dark:text-[#63F76B] mb-2" />
        <h4 className="text-xs uppercase font-bold text-[#121212] dark:text-[#F3F4F0] tracking-wider mb-1">
          WEBGL ENGINE NOT ACCESSIBLE
        </h4>
        <p className="text-[11px] text-[#6B6B67] dark:text-[#8C938D] max-w-md">
          Hardware-accelerated WebGL is disabled or unsupported in this browser environment. Please
          enable hardware acceleration in your browser settings to view geospatial route waypoints.
        </p>
      </div>
    );
  }

  // 2) Missing or placeholder token
  if (!isTokenConfigured) {
    return (
      <div className="w-full bg-[#FAFAF8] dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-8 transition-colors">
        <div className="max-w-2xl mx-auto space-y-4 font-mono">
          <div className="flex items-center gap-2.5 pb-3 border-b border-[#DEDED8] dark:border-[#3A413B]">
            <Compass className="w-5 h-5 text-[#121212] dark:text-[#63F76B]" />
            <span className="text-xs font-bold uppercase tracking-wider text-[#121212] dark:text-[#F3F4F0]">
              GEOSPATIAL TELEMETRY READY — TOKEN CONFIGURATION REQUIRED
            </span>
          </div>

          <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] font-sans leading-relaxed">
            The Mapbox vector rendering pipeline and itinerary waypoint coordinate matrix are fully
            wired. To stream live vector satellite/terrain maps, add your free public Mapbox token
            to{' '}
            <code className="px-1.5 py-0.5 bg-[#ECECE6] dark:bg-[#272C28] text-[#121212] dark:text-[#63F76B] text-[11px]">
              frontend/.env
            </code>
            :
          </p>

          <div className="p-3 bg-[#121212] dark:bg-[#171A18] text-[#63F76B] text-xs overflow-x-auto border border-[#333333]">
            <code>VITE_MAPBOX_TOKEN=pk.eyJ1Ijoi...</code>
          </div>

          {sanitizedLocations.length > 0 && (
            <div className="pt-2">
              <span className="text-[10px] uppercase text-[#6B6B67] dark:text-[#8C938D] tracking-widest block mb-2 font-bold">
                LOGGED EXPEDITION WAYPOINTS ({sanitizedLocations.length})
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {sanitizedLocations.map(loc => (
                  <div
                    key={loc.id}
                    className="p-2.5 bg-white dark:bg-[#272C28] border border-[#DEDED8] dark:border-[#3A413B] flex items-center justify-between"
                  >
                    <div>
                      <span className="font-bold text-[#121212] dark:text-[#F3F4F0] block">
                        {loc.isStart ? '★ START' : `DAY ${loc.day}`} · {loc.description}
                      </span>
                      <span className="text-[10px] text-[#6B6B67] dark:text-[#8C938D]">
                        {loc.coordinates[1].toFixed(4)}° N, {loc.coordinates[0].toFixed(4)}° E
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 3) Map loading error
  if (mapError) {
    return (
      <div className="w-full h-80 bg-[#FAFAF8] dark:bg-[#202421] border border-red-500/40 p-6 flex flex-col items-center justify-center text-center font-mono">
        <AlertTriangle className="w-7 h-7 text-red-500 mb-2" />
        <h4 className="text-xs uppercase font-bold text-red-600 dark:text-red-400 tracking-wider mb-1">
          GEOSPATIAL ENGINE ENCOUNTERED AN ISSUE
        </h4>
        <p className="text-[11px] text-[#6B6B67] dark:text-[#8C938D] max-w-md">{mapError}</p>
      </div>
    );
  }

  // 4) No valid coordinates in tour
  if (sanitizedLocations.length === 0) {
    return (
      <div
        className={`w-full ${compact ? 'h-36' : 'h-80'} bg-[#FAFAF8] dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] flex flex-col items-center justify-center p-4 text-center font-mono transition-colors ${className}`}
      >
        <MapPin className="w-5 h-5 text-[#6B6B67] dark:text-[#8C938D] mb-1.5" />
        <p className="text-[10px] text-[#6B6B67] dark:text-[#8C938D] uppercase tracking-wider">
          NO GEOLOCATION WAYPOINTS LOGGED FOR THIS EXPEDITION
        </p>
      </div>
    );
  }

  // =========================================================================
  // RENDER: Active Modern Map Canvas
  // =========================================================================
  return (
    <div
      className={`relative w-full border border-[#DEDED8] dark:border-[#3A413B] overflow-hidden transition-colors ${className}`}
    >
      {/* Visual Header Overlay Toolbar */}
      <div
        className={`absolute ${compact ? 'top-2.5 left-2.5 gap-1.5' : 'top-3 left-3 gap-2'} z-20 flex items-center pointer-events-auto`}
      >
        <button
          type="button"
          onClick={() => handleFitEntireRoute(1000)}
          className={`inline-flex items-center ${compact ? 'gap-1 px-2.5 py-1 text-[10px]' : 'gap-1.5 px-3 py-1.5 text-[11px]'} bg-white/95 dark:bg-[#202421]/95 backdrop-blur-xs text-[#121212] dark:text-[#F3F4F0] border border-[#DEDED8] dark:border-[#3A413B] font-mono font-bold uppercase tracking-wider hover:bg-white dark:hover:bg-[#272C28] shadow-xs transition-colors cursor-pointer`}
          title="Reset camera to fit complete expedition route"
        >
          <RotateCcw
            className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-[#121212] dark:text-[#63F76B]`}
          />
          <span>FIT ROUTE ({sanitizedLocations.length})</span>
        </button>

        <div
          className={`inline-flex items-center ${compact ? 'gap-1 px-2 py-1 text-[9px]' : 'gap-1.5 px-2.5 py-1.5 text-[10px]'} bg-[#121212]/90 backdrop-blur-xs text-white border border-white/10 font-mono tracking-wider uppercase`}
        >
          <Sparkles className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-[#63F76B]`} />
          <span>{compact ? '3D MAP' : 'MAPBOX STANDARD 3D'}</span>
        </div>
      </div>

      {/* Loading Skeleton / Telemetry Shimmer */}
      {!mapLoaded && (
        <div className="absolute inset-0 z-30 bg-[#FAFAF8] dark:bg-[#171A18] flex flex-col items-center justify-center p-6 font-mono text-xs transition-colors">
          <div className="w-8 h-8 border-2 border-[#121212] dark:border-[#63F76B] border-t-transparent animate-spin mb-3" />
          <p className="text-[#6B6B67] dark:text-[#8C938D] tracking-widest uppercase">
            CALIBRATING SATELLITE & ROUTE TELEMETRY...
          </p>
        </div>
      )}

      {/* Main Map Container */}
      <div ref={mapContainer} className={`w-full ${mapHeight} bg-[#E8E8E4] dark:bg-[#1B201D]`} />

      {/* Bottom Telemetry Legend */}
      <div
        className={`${compact ? 'px-3 py-1.5 text-[10px]' : 'px-4 py-2 text-[11px]'} bg-[#FAFAF8] dark:bg-[#202421] border-t border-[#DEDED8] dark:border-[#3A413B] flex flex-wrap items-center justify-between font-mono text-[#6B6B67] dark:text-[#8C938D] gap-2`}
      >
        <div className={`flex items-center ${compact ? 'gap-2.5' : 'gap-3'}`}>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-[#63F76B] inline-block border border-[#121212] dark:border-transparent" />
            <span>Itinerary Track</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="text-[#121212] dark:text-[#63F76B] font-bold">★</span>
            <span>Day 0 Base</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full border border-current inline-flex items-center justify-center text-[8px] font-bold">
              1
            </span>
            <span>Waypoints</span>
          </span>
        </div>

        <div className={`flex items-center gap-1 ${compact ? 'text-[9px]' : 'text-[10px]'}`}>
          <Info className="w-3 h-3 text-[#8C938D]" />
          <span>
            {compact
              ? 'Click pins for details'
              : 'Use Ctrl + scroll or 2 fingers to zoom · Click markers for details'}
          </span>
        </div>
      </div>
    </div>
  );
}
