/**
 * The map's hand cursor as a light brown explorer's glove (Cassidy's feedback, 29 Nov 2026): an
 * open glove to show the map can be moved, a closed one while it is being dragged. Web only.
 *
 * Each glove is drawn twice: first thickly in the outline colour, then in the leather colour on top,
 * so overlapping fingers read as one clean silhouette.
 */
const LEATHER = '#D2A679';
const SEAM = '#A9764A';
const OUTLINE = '#5B4332';

function glove(shapes: string, cuff: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">` +
    `<g fill="${OUTLINE}" stroke="${OUTLINE}" stroke-width="2.2" stroke-linejoin="round">${shapes}${cuff}</g>` +
    `<g fill="${LEATHER}">${shapes}</g>` +
    `<g fill="${SEAM}">${cuff}</g>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Four raised fingers, a thumb out to the side, a palm and a stitched cuff. */
const OPEN = glove(
  '<rect x="9.2" y="7" width="3.4" height="11" rx="1.7"/>' +
    '<rect x="12.8" y="4" width="3.4" height="13" rx="1.7"/>' +
    '<rect x="16.4" y="4.6" width="3.4" height="12.4" rx="1.7"/>' +
    '<rect x="20" y="7.6" width="3.2" height="10" rx="1.6"/>' +
    '<rect x="4" y="15" width="9" height="3.6" rx="1.8" transform="rotate(35 8 17)"/>' +
    '<rect x="9.2" y="14" width="14" height="10" rx="4"/>',
  '<rect x="10" y="23.5" width="12.4" height="5" rx="1.2"/>',
);

/** The same glove closed into a fist, holding the map. */
const CLOSED = glove(
  '<rect x="9.4" y="11" width="3.4" height="6" rx="1.7"/>' +
    '<rect x="12.9" y="10" width="3.4" height="7" rx="1.7"/>' +
    '<rect x="16.4" y="10.2" width="3.4" height="7" rx="1.7"/>' +
    '<rect x="19.9" y="11" width="3.2" height="6" rx="1.6"/>' +
    '<rect x="6.5" y="15.5" width="7.5" height="3.6" rx="1.8" transform="rotate(20 10 17)"/>' +
    '<rect x="9.2" y="14" width="14" height="10" rx="4"/>',
  '<rect x="10" y="23.5" width="12.4" height="5" rx="1.2"/>',
);

let installed = false;

/** Adds the glove cursors to the page once. MapLibre's own grab cursors are the fallback. */
export function installGloveCursor(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const style = document.createElement('style');
  style.setAttribute('data-wandering', 'glove-cursor');
  style.textContent = `
.maplibregl-canvas-container.maplibregl-interactive { cursor: url("${OPEN}") 16 10, grab; }
.maplibregl-canvas-container.maplibregl-interactive:active,
.maplibregl-canvas-container.maplibregl-interactive.maplibregl-track-pointer:active { cursor: url("${CLOSED}") 16 14, grabbing; }
.wandering-line-label .maplibregl-popup-content { padding: 4px 10px; border-radius: 999px; font: 600 12px Inter, system-ui, sans-serif; color: #1F3A2C; background: #FBF7EE; box-shadow: 0 2px 6px rgba(0,0,0,0.18); }
.wandering-line-label .maplibregl-popup-tip { display: none; }
`;
  document.head.appendChild(style);
}
