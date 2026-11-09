// Bundled images (Metro turns each into an asset reference that <Image source> accepts).
declare module '*.png' {
  import type { ImageSourcePropType } from 'react-native';
  const source: ImageSourcePropType;
  export default source;
}
