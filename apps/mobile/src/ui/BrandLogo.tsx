import { Image, StyleSheet, View } from 'react-native';
// The Wandering mark: the brass compass rose with the guiding star above and the globe below.
import logo from '../../assets/logo.png';

/** The Wandering logo, centred, for the welcome screens. */
export function BrandLogo({ size = 112 }: { size?: number }) {
  return (
    <View style={styles.wrap}>
      <Image
        source={logo}
        style={{ width: size, height: size }}
        accessibilityRole="image"
        accessibilityLabel="Wandering logo"
      />
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { alignItems: 'center' } });
