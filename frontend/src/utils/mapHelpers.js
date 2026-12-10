export function isValidCoordinatePair(coords) {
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
 * Normalizes starting basecamp (Day 0) and intermediate waypoints sorted stably by day.
 */
export function sanitizeTourLocations(startLocation, locations) {
  const result = [];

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

    validWaypoints.sort((a, b) => a.day - b.day);
    result.push(...validWaypoints);
  }

  return result;
}

export function createRouteFeature(locationsList) {
  const coordinates = locationsList.map(loc => loc.coordinates);
  if (coordinates.length < 2) {
    return { type: 'FeatureCollection', features: [] };
  }

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { title: 'Expedition Itinerary Track' },
        geometry: { type: 'LineString', coordinates },
      },
    ],
  };
}

function createPopupDetailRow(
  labelText,
  valueText,
  { isDark, valueColor, fontSize = '11px', labelSize = '10px' }
) {
  const row = document.createElement('div');
  row.style.cssText = 'display: flex; align-items: baseline; gap: 6px;';

  const label = document.createElement('span');
  label.style.cssText = `
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: ${labelSize};
    font-weight: 700;
    color: ${isDark ? '#8C938D' : '#6B6B67'};
    text-transform: uppercase;
    letter-spacing: 0.05em;
    min-width: 86px;
    flex-shrink: 0;
  `;
  label.textContent = labelText;

  const val = document.createElement('span');
  val.style.cssText = `
    font-size: ${fontSize};
    font-weight: 600;
    color: ${valueColor || (isDark ? '#F3F4F0' : '#141414')};
    word-break: break-word;
  `;
  val.textContent = valueText;

  row.appendChild(label);
  row.appendChild(val);
  return row;
}

/**
 * Builds an XSS-safe DOM node for Mapbox popups using textContent (never raw HTML interpolation).
 */
export function createSafePopupContent(loc, isDark) {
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

  const headerRow = document.createElement('div');
  headerRow.style.cssText =
    'display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 1px;';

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

  const divider = document.createElement('div');
  divider.style.cssText = `height: 1px; width: 100%; background-color: ${isDark ? '#2D332E' : '#ECECE6'}; margin: 2px 0;`;
  card.appendChild(divider);

  const detailsList = document.createElement('div');
  detailsList.style.cssText =
    'display: flex; flex-direction: column; gap: 4px; font-size: 11px; line-height: 1.4;';
  detailsList.appendChild(createPopupDetailRow('Location:', loc.description, { isDark }));
  detailsList.appendChild(
    createPopupDetailRow(
      'Itinerary Stop:',
      loc.isStart ? 'Start / Departure Basecamp' : `${loc.day}`,
      {
        isDark,
        valueColor: loc.isStart ? '#63F76B' : isDark ? '#F3F4F0' : '#141414',
      }
    )
  );

  if (loc.address) {
    detailsList.appendChild(
      createPopupDetailRow('Address:', loc.address, {
        isDark,
        valueColor: isDark ? '#B3B8B2' : '#6B6B67',
        fontSize: '10px',
      })
    );
  }

  if (Array.isArray(loc.coordinates) && loc.coordinates.length === 2) {
    const [lng, lat] = loc.coordinates;
    detailsList.appendChild(
      createPopupDetailRow('GPS Coord:', `${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`, {
        isDark,
        valueColor: '#8C938D',
        fontSize: '9px',
        labelSize: '9px',
      })
    );
  }

  card.appendChild(detailsList);
  return card;
}

/**
 * Creates a custom SVG marker node without applying transforms to the root element
 * so Mapbox GL JS's internal positioning matrix stays stable.
 */
export function createMarkerElement(loc, isDark, onMarkerClick) {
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
    const safeDay = Number.isFinite(Number(loc.day)) ? Number(loc.day) : 1;
    inner.innerHTML = `
      <div style="position: relative; display: flex; flex-direction: column; align-items: center;">
        <svg width="30" height="38" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 4px 8px rgba(0,0,0,0.35));">
          <path d="M15 0C6.716 0 0 6.716 0 15C0 26.25 15 38 15 38C15 38 30 26.25 30 15C30 6.716 23.284 0 15 0Z" fill="${isDark ? '#202421' : '#FFFFFF'}" stroke="${primaryColor}" stroke-width="2"/>
          <circle cx="15" cy="14" r="8" fill="${primaryColor}"/>
          <text x="15" y="17.5" text-anchor="middle" fill="${textColor}" font-family="ui-monospace, monospace" font-size="10" font-weight="800">${safeDay}</text>
        </svg>
      </div>
    `;
  }

  root.appendChild(inner);

  const preventMapDrag = e => e.stopPropagation();
  root.addEventListener('pointerdown', preventMapDrag);
  root.addEventListener('mousedown', preventMapDrag);
  root.addEventListener('touchstart', preventMapDrag);
  root.addEventListener('dblclick', preventMapDrag);

  root.addEventListener('click', e => {
    e.stopPropagation();
    if (typeof onMarkerClick === 'function') onMarkerClick(loc);
  });

  root.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      if (typeof onMarkerClick === 'function') onMarkerClick(loc);
    }
  });

  return root;
}
