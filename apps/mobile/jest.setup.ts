// NetInfo ships an official Jest mock. It reports an online, connected device.
// jest.mock factories cannot use ES imports, hence require().
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
