// NetInfo ships an official Jest mock. It reports an online, connected device.
// jest.mock factories cannot use ES imports, hence require().
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

// MapLibre is a native view. In Jest it renders as plain Views so screens can be tested around it.
jest.mock('@maplibre/maplibre-react-native', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, View } = require('react-native');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createElement } = require('react');
  // A marker is pressable in the app, so the stand-in passes presses through.
  const ViewAnnotation = ({ children, onPress }: { children: unknown; onPress?: () => void }) =>
    createElement(Pressable, { onPress }, children);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { forwardRef, useImperativeHandle } = require('react');
  // The camera is controlled through a ref; the stand-in accepts the same calls and does nothing.
  const Camera = forwardRef((_props: unknown, ref: unknown) => {
    useImperativeHandle(ref, () => ({
      flyTo: jest.fn(),
      easeTo: jest.fn(),
      jumpTo: jest.fn(),
      fitBounds: jest.fn(),
    }));
    return null;
  });
  // Lines are drawn natively; in tests a source is a plain View (findable as "geojson-<id>", with
  // its data) and layers draw nothing.
  const GeoJSONSource = ({ id, ...rest }: { id: string }) =>
    createElement(View, { testID: `geojson-${id}`, ...rest });
  const Layer = () => null;
  return { Map: View, Camera, ViewAnnotation, GeoJSONSource, Layer };
});
