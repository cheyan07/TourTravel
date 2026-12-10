import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Compass, RotateCcw, AlertTriangle, MapPin, Sparkles, Info } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import {
  sanitizeTourLocations,
  createRouteFeature,
  createSafePopupContent,
  createMarkerElement,
} from '../../utils/mapHelpers';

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

  const sanitizedLocations = useMemo(
    () => sanitizeTourLocations(startLocation, locations),
    [startLocation, locations]
  );

  const locationsKey = useMemo(() => {
    return sanitizedLocations
      .map(l => `${l.id}:${l.coordinates[0].toFixed(5)},${l.coordinates[1].toFixed(5)}`)
      .join('|');
  }, [sanitizedLocations]);

  const routeGeoJson = useMemo(() => createRouteFeature(sanitizedLocations), [sanitizedLocations]);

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
        padding: { top: 80, bottom: 70, left: 70, right: 70 },
        maxZoom: 13,
        duration,
        essential: true,
      });
    },
    [sanitizedLocations]
  );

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

    if (!map.current.getLayer('itinerary-route-casing')) {
      map.current.addLayer({
        id: 'itinerary-route-casing',
        type: 'line',
        source: 'itinerary-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': isDark ? '#171A18' : '#FFFFFF',
          'line-width': ['interpolate', ['linear'], ['zoom'], 4, 5, 12, 8],
          'line-opacity': 0.85,
        },
      });
    }

    if (!map.current.getLayer('itinerary-route-line')) {
      map.current.addLayer({
        id: 'itinerary-route-line',
        type: 'line',
        source: 'itinerary-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': isDark ? '#63F76B' : '#121212',
          'line-width': ['interpolate', ['linear'], ['zoom'], 4, 3, 12, 5],
          'line-dasharray': [2, 1.5],
          'line-opacity': 0.95,
        },
      });
    }
  }, [routeGeoJson, isDark]);

  // Toggles popup anchored above marker without altering camera center/zoom
  const toggleWaypointPopup = useCallback(
    loc => {
      if (!map.current) return;

      if (activePopupInfoRef.current && activePopupInfoRef.current.id === loc.id) {
        activePopupInfoRef.current.popup.remove();
        activePopupInfoRef.current = null;
        return;
      }

      if (activePopupInfoRef.current) {
        activePopupInfoRef.current.popup.remove();
        activePopupInfoRef.current = null;
      }

      const markerHeight = loc.isStart ? 54 : 40;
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

      popup.setDOMContent(createSafePopupContent(loc, isDark));
      popup.on('close', () => {
        if (activePopupInfoRef.current?.popup === popup) {
          activePopupInfoRef.current = null;
        }
      });

      popup.setLngLat(loc.coordinates).addTo(map.current);
      activePopupInfoRef.current = { id: loc.id, popup };
    },
    [isDark]
  );

  const syncMarkers = useCallback(() => {
    if (!map.current) return;

    markersRef.current.forEach(marker => marker.remove());
    markersRef.current = [];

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
      const markerEl = createMarkerElement(loc, isDark, () => toggleWaypointPopup(loc));
      const marker = new mapboxgl.Marker({ element: markerEl, anchor: 'bottom' })
        .setLngLat(loc.coordinates)
        .addTo(map.current);
      markersRef.current.push(marker);
    });
  }, [sanitizedLocations, isDark, toggleWaypointPopup]);

  useEffect(() => {
    if (!isTokenConfigured || !isSupported) return;
    if (!mapContainer.current) return;
    if (map.current) return;

    mapboxgl.accessToken = token.trim();

    try {
      const mapInstance = new mapboxgl.Map({
        container: mapContainer.current,
        style: 'mapbox://styles/mapbox/standard',
        config: {
          basemap: { lightPreset: isDark ? 'night' : 'day' },
        },
        cooperativeGestures: true,
        attributionControl: false,
        pitchWithRotate: true,
        maxPitch: 65,
      });

      map.current = mapInstance;

      mapInstance.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');
      mapInstance.addControl(
        new mapboxgl.NavigationControl({ showCompass: true, visualizePitch: true }),
        'top-right'
      );
      mapInstance.addControl(
        new mapboxgl.FullscreenControl({ container: mapContainer.current }),
        'top-right'
      );
      mapInstance.addControl(
        new mapboxgl.GeolocateControl({
          positionOptions: { enableHighAccuracy: true },
          trackUserLocation: false,
          showUserHeading: false,
        }),
        'top-right'
      );

      mapInstance.on('error', err => {
        if (err?.error?.status !== 404 && err?.error?.status !== 0) {
          console.warn('[Mapbox Telemetry Alert]', err?.error?.message || err);
        }
      });

      mapInstance.once('load', () => {
        setMapLoaded(true);
        syncRouteLayer();
        syncMarkers();
        lastFittedKeyRef.current = locationsKey;
        handleFitEntireRoute(0);
      });

      mapInstance.on('style.load', () => {
        syncRouteLayer();
      });

      if (window.ResizeObserver) {
        resizeObserverRef.current = new ResizeObserver(() => {
          if (map.current) map.current.resize();
        });
        resizeObserverRef.current.observe(mapContainer.current);
      }
    } catch (err) {
      console.error('[Mapbox Init Error]', err);
      setMapError('Failed to initialize Mapbox WebGL engine.');
    }

    return () => {
      if (resizeObserverRef.current) {
        resizeObserverRef.current.disconnect();
        resizeObserverRef.current = null;
      }

      markersRef.current.forEach(marker => marker.remove());
      markersRef.current = [];

      if (activePopupInfoRef.current) {
        activePopupInfoRef.current.popup.remove();
        activePopupInfoRef.current = null;
      }

      if (map.current) {
        map.current.remove();
        map.current = null;
      }
      setMapLoaded(false);
    };
  }, [isTokenConfigured, isSupported]);

  useEffect(() => {
    if (!map.current) return;
    const targetPreset = isDark ? 'night' : 'day';

    if (map.current.isStyleLoaded()) {
      map.current.setConfigProperty('basemap', 'lightPreset', targetPreset);
    } else {
      map.current.once('style.load', () => {
        map.current.setConfigProperty('basemap', 'lightPreset', targetPreset);
      });
    }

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

    syncMarkers();
  }, [isDark, syncMarkers]);

  useEffect(() => {
    if (!map.current || !mapLoaded) return;
    syncRouteLayer();
    syncMarkers();

    if (lastFittedKeyRef.current !== locationsKey) {
      lastFittedKeyRef.current = locationsKey;
      handleFitEntireRoute(1000);
    }
  }, [locationsKey, mapLoaded, syncRouteLayer, syncMarkers, handleFitEntireRoute]);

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

  return (
    <div
      className={`relative w-full border border-[#DEDED8] dark:border-[#3A413B] overflow-hidden transition-colors ${className}`}
    >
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

      {!mapLoaded && (
        <div className="absolute inset-0 z-30 bg-[#FAFAF8] dark:bg-[#171A18] flex flex-col items-center justify-center p-6 font-mono text-xs transition-colors">
          <div className="w-8 h-8 border-2 border-[#121212] dark:border-[#63F76B] border-t-transparent animate-spin mb-3" />
          <p className="text-[#6B6B67] dark:text-[#8C938D] tracking-widest uppercase">
            CALIBRATING SATELLITE & ROUTE TELEMETRY...
          </p>
        </div>
      )}

      <div ref={mapContainer} className={`w-full ${mapHeight} bg-[#E8E8E4] dark:bg-[#1B201D]`} />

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
