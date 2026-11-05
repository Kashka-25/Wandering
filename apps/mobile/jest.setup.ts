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
  return { Map: View, Camera: View, ViewAnnotation };
});
