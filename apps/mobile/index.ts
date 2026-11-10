// The app's entry point. The journey-recording task must be defined before anything else: when
// Android wakes Wandering in the background to deliver a location (screen off, or the app closed
// mid-journey), it runs this file but may never render a screen (ADR 0016).
import './src/location/backgroundTracker';
import './src/location/automaticMode';
import './src/location/liveShare';
import 'expo-router/entry';
