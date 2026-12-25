import { server } from './src/test/server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Native modules with no JavaScript fallback. Tests set permissions and positions per case.
jest.mock('react-native-webview', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { WebView: (props: object) => React.createElement(View, { testID: 'webview', ...props }) };
});
jest.mock('react-native-maps', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const camera = {
    animateCamera: jest.fn(),
    animateToRegion: jest.fn(),
    fitToCoordinates: jest.fn(),
  };
  const MapView = React.forwardRef(function MapViewStub(
    props: object,
    ref: React.Ref<typeof camera>,
  ) {
    React.useImperativeHandle(ref, () => camera);
    return React.createElement(View, { testID: 'map', ...props });
  });
  const Marker = (props: object) => React.createElement(View, { testID: 'marker', ...props });
  return { __esModule: true, default: MapView, Marker, camera };
});
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  getForegroundPermissionsAsync: jest.fn(() =>
    Promise.resolve({ granted: false, canAskAgain: true }),
  ),
  requestForegroundPermissionsAsync: jest.fn(() =>
    Promise.resolve({ granted: false, canAskAgain: false }),
  ),
  hasServicesEnabledAsync: jest.fn(() => Promise.resolve(true)),
  watchPositionAsync: jest.fn(() => Promise.resolve({ remove: jest.fn() })),
}));
