import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { theme } from '@/ui/theme';

/**
 * A small ink sketch of a trip for the expedition's header: its stops as brass dots joined by a
 * dashed pen line, fitted to the box. Decorative; the map itself is one tap away.
 */
export function TripSketch({
  points,
  width,
  height,
}: {
  points: readonly { lat: number; lng: number }[];
  width: number;
  height: number;
}) {
  if (points.length === 0 || width <= 0) return null;
  const pad = 24;
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const span = Math.max(maxLat - minLat, maxLng - minLng, 1e-6);
  const scale = Math.min((width - pad * 2) / span, (height - pad * 2) / span);
  const cx = width / 2 - ((minLng + maxLng) / 2) * scale;
  const cy = height / 2 + ((minLat + maxLat) / 2) * scale;
  const xy = points.map((p) => [cx + p.lng * scale, cy - p.lat * scale] as const);
  // A gentle curve through the stops, like a pen line on an atlas plate.
  const d = xy
    .map(([x, y], i) => {
      const prev = xy[i - 1];
      if (!prev) return `M${x} ${y}`;
      const [px, py] = prev;
      return `Q${(px + x) / 2} ${(py + y) / 2 - Math.abs(x - px) * 0.18} ${x} ${y}`;
    })
    .join(' ');
  return (
    <View aria-hidden pointerEvents="none">
      <Svg width={width} height={height}>
        {xy.length > 1 ? (
          <Path
            d={d}
            fill="none"
            stroke={theme.route.ink}
            strokeWidth={2}
            strokeDasharray="6 5"
            strokeLinecap="round"
          />
        ) : null}
        {xy.map(([x, y], i) => (
          <Circle
            key={i}
            cx={x}
            cy={y}
            r={6}
            fill={theme.palette.gold[500]}
            stroke={theme.route.ink}
            strokeWidth={1.5}
          />
        ))}
      </Svg>
    </View>
  );
}
