import { Camera, Map } from '@maplibre/maplibre-react-native';
import type { MapExperience } from '@wandering/geo';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { theme } from '@/ui/theme';
import { mapConfig, mapStyleFor, WORLD_VIEW } from './mapConfig';
import { MapUnavailable } from './MapStatus';

export interface WanderingMapProps {
  experience: MapExperience;
  accessibilityLabel: string;
}

/**
 * Native map (MapLibre). Tiles the user has viewed are kept in MapLibre's on-device cache,
 * so places already opened still draw offline. Attribution stays visible, as the tile
 * licences require.
 */
export function WanderingMap({ experience, accessibilityLabel }: WanderingMapProps) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const style = mapStyleFor(experience);

  if (!mapConfig.ok || !style) {
    return (
      <MapUnavailable message={mapConfig.ok ? 'The map style is missing.' : mapConfig.message} />
    );
  }
  if (failed) {
    return (
      <MapUnavailable
        message="The map tiles couldn’t be reached. Check your connection."
        onRetry={() => {
          setFailed(false);
          setAttempt((a) => a + 1);
        }}
      />
    );
  }
  return (
    <View style={styles.fill} accessibilityLabel={accessibilityLabel} accessibilityRole="image">
      <Map
        key={attempt}
        style={styles.fill}
        mapStyle={style as never}
        attribution
        attributionPosition={{ bottom: 8, right: 8 }}
        logo={false}
        compass
        tintColor={experience === 'atlas' ? theme.color.brand : theme.social.accent}
        onDidFailLoadingMap={() => setFailed(true)}
      >
        <Camera initialViewState={WORLD_VIEW} />
      </Map>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
