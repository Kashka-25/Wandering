import type { DestinationStatus } from '@wandering/domain';
import { StyleSheet, View } from 'react-native';
import { Circle, Path, Polygon } from 'react-native-svg';
import { DecorativeSvg } from './DecorativeSvg';
import { Text } from './Text';
import { theme } from './theme';
import { t } from '@/i18n';

/** Status marker: colour + shape. Paired with a text label, so colour is never the only cue (DESIGN_SYSTEM §1). */
export function StatusMarker({ status, size = 20 }: { status: DestinationStatus; size?: number }) {
  const { color } = theme.status[status];
  const stroke = theme.palette.charcoal[900];
  const glyph = theme.palette.charcoal[900];
  return (
    <DecorativeSvg size={size}>
      {status === 'visited' && (
        <>
          <Circle cx={12} cy={12} r={10} fill={color} stroke={stroke} strokeWidth={1.5} />
          <Path
            d="M7.5 12.5l3 3 6-6.5"
            fill="none"
            stroke={glyph}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {status === 'wishlist' && (
        <Polygon
          points="12,2.5 14.8,8.6 21.5,9.3 16.4,13.8 17.9,20.4 12,17 6.1,20.4 7.6,13.8 2.5,9.3 9.2,8.6"
          fill={color}
          stroke={stroke}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      )}
      {status === 'planned' && (
        <>
          <Path d="M6 3v18" stroke={stroke} strokeWidth={2} strokeLinecap="round" />
          <Path
            d="M6.5 4h12l-3.5 4.5 3.5 4.5h-12z"
            fill={color}
            stroke={stroke}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
        </>
      )}
      {status === 'in_progress' && (
        <>
          <Circle
            cx={12}
            cy={12}
            r={10.5}
            fill="none"
            stroke={color}
            strokeWidth={1.5}
            strokeDasharray="2 2"
          />
          <Circle cx={12} cy={12} r={7.5} fill={color} stroke={stroke} strokeWidth={1.5} />
          <Path d="M12 7l2 5-2 5-2-5z" fill={glyph} />
        </>
      )}
      {status === 'saved' && (
        <Path
          d="M12 3l7 9-7 9-7-9z"
          fill={color}
          stroke={stroke}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      )}
    </DecorativeSvg>
  );
}

export function StatusBadge({ status }: { status: DestinationStatus }) {
  const { label } = theme.status[status];
  return (
    <View style={styles.badge} accessible accessibilityLabel={t('Status: {label}', { label })}>
      <StatusMarker status={status} size={16} />
      <Text variant="caption" color={theme.color.textPrimary}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
    paddingHorizontal: theme.space.sm,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.hairline,
    backgroundColor: theme.palette.parchment[50],
    alignSelf: 'flex-start',
  },
});
