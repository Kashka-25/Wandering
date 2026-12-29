import type { ColorValue } from 'react-native';
import { Circle, Path } from 'react-native-svg';
import { DecorativeSvg } from './DecorativeSvg';

/** Wandering line icons: 24 px grid, 1.75 px stroke, rounded joins (DESIGN_SYSTEM §4). */
export interface IconProps {
  color: ColorValue;
  size?: number;
}

const stroke = {
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  fill: 'none',
} as const;

/** Folded atlas sheet with a route. */
export function AtlasIcon({ color, size = 24 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path
        d="M3 6.5l5.5-2.5 7 2.5 5.5-2.5v13.5l-5.5 2.5-7-2.5-5.5 2.5z"
        stroke={color}
        {...stroke}
      />
      <Path d="M8.5 4v13.5M15.5 6.5V20" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** Two map pins, side by side: friends on the map. */
export function SocialIcon({ color, size = 24 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M8 20s-5-4.6-5-8.5a5 5 0 0 1 10 0C13 15.4 8 20 8 20z" stroke={color} {...stroke} />
      <Circle cx={8} cy={11.5} r={1.8} stroke={color} {...stroke} />
      <Path d="M15.5 17.5c1.9-1.9 5.5-5.5 5.5-8a4 4 0 0 0-6.6-3" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** Pennant at the end of a dotted route. */
export function PlanIcon({ color, size = 24 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M14 21V4l6 3-6 3" stroke={color} {...stroke} />
      <Path
        d="M3 20c2-1 3.5-3 5.5-3s2.5 2 5.5 2"
        stroke={color}
        {...stroke}
        strokeDasharray="1.5 2.5"
      />
    </DecorativeSvg>
  );
}

/** Field notebook with a ribbon. */
export function JournalIcon({ color, size = 24 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path
        d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v16H6.5A1.5 1.5 0 0 0 5 20.5z"
        stroke={color}
        {...stroke}
      />
      <Path d="M5 20.5A1.5 1.5 0 0 0 6.5 22H19v-3" stroke={color} {...stroke} />
      <Path d="M14 3v6l2-1.5L18 9V3" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** Compass rose used for the central capture action. */
export function CompassIcon({ color, size = 28 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Circle cx={12} cy={12} r={9.5} stroke={color} {...stroke} />
      <Path
        d="M12 4.5l2 7.5-2 7.5-2-7.5z"
        stroke={color}
        {...stroke}
        fill={color}
        fillOpacity={0.25}
      />
      <Path d="M4.5 12l7.5-2 7.5 2-7.5 2z" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

export function LockIcon({ color, size = 18 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M6 10.5h12v9.5H6z" stroke={color} {...stroke} />
      <Path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

export function PeopleIcon({ color, size = 18 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Circle cx={9} cy={8} r={3.5} stroke={color} {...stroke} />
      <Path d="M2.5 20a6.5 6.5 0 0 1 13 0" stroke={color} {...stroke} />
      <Path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 6" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** Arrow up: move earlier. */
export function ArrowUpIcon({ color, size = 20 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M12 19V5M6 11l6-6 6 6" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** Arrow down: move later. */
export function ArrowDownIcon({ color, size = 20 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M12 5v14M6 13l6 6 6-6" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** A cross: remove from a list. */
export function RemoveIcon({ color, size = 20 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M6 6l12 12M18 6L6 18" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** A magnifier: search. */
export function SearchIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Circle cx={10.5} cy={10.5} r={6} stroke={color} {...stroke} />
      <Path d="M15 15l5 5" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** Stacked sheets: what the map shows. */
export function LayersIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M12 4l9 4.5-9 4.5-9-4.5z" stroke={color} {...stroke} />
      <Path d="M3 12.5l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** A sighting ring: centre the map on me. */
export function LocateIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Circle cx={12} cy={12} r={6.5} stroke={color} {...stroke} />
      <Circle cx={12} cy={12} r={2} stroke={color} {...stroke} />
      <Path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** A four-pointed star: the Celestial Atlas lines. */
export function StarIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path
        d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"
        stroke={color}
        {...stroke}
      />
    </DecorativeSvg>
  );
}

/** A globe: see the whole world. */
export function GlobeIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Circle cx={12} cy={12} r={8.5} stroke={color} {...stroke} />
      <Path
        d="M3.5 12h17M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5s1.3-6.1 3.9-8.5z"
        stroke={color}
        {...stroke}
      />
    </DecorativeSvg>
  );
}

/** A plus: add. */
export function PlusIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M12 5v14M5 12h14" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** An arrow left: go back. */
export function BackIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M19 12H5M11 6l-6 6 6 6" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** A ring with a plus: a new Story. */
export function StoryIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Circle cx={12} cy={12} r={8.5} stroke={color} {...stroke} strokeDasharray="3 2.4" />
      <Path d="M12 8.5v7M8.5 12h7" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** A bell: activity from friends. */
export function BellIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" stroke={color} {...stroke} />
      <Path d="M10 20.5a2 2 0 0 0 4 0" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** A pin sending out rings: share my location. */
export function ShareLocationIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path d="M12 21s-5-4.6-5-8.5a5 5 0 0 1 10 0c0 3.9-5 8.5-5 8.5z" stroke={color} {...stroke} />
      <Circle cx={12} cy={12.5} r={1.8} stroke={color} {...stroke} />
      <Path d="M5 5.5a9.5 9.5 0 0 1 14 0" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** A chevron: a drop-down section, pointing down when closed and up when open. */
export function ChevronIcon({ color, size = 20, open = false }: IconProps & { open?: boolean }) {
  return (
    <DecorativeSvg size={size}>
      <Path d={open ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** An eye: show the map's menus. */
export function EyeIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path
        d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"
        stroke={color}
        {...stroke}
      />
      <Circle cx={12} cy={12} r={3} stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}

/** An eye crossed out: hide the map's menus. */
export function EyeOffIcon({ color, size = 22 }: IconProps) {
  return (
    <DecorativeSvg size={size}>
      <Path
        d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"
        stroke={color}
        {...stroke}
      />
      <Path d="M4 4l16 16" stroke={color} {...stroke} />
    </DecorativeSvg>
  );
}
