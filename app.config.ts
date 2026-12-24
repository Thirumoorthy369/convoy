import type { ConfigContext, ExpoConfig } from 'expo/config';

// Placeholders until the owner supplies real values (DECISIONS D-010, ENV-SETUP.md §11).

// Native splash / adaptive-icon colors must be literals here: Expo's config loader cannot import src/.
// __tests__/app.config.test.ts asserts it equals dark.bg so it cannot drift from the tokens.
const NATIVE_BG = '#0B0F14';

// Only public values may reach the client. EXPO_PUBLIC_* are inlined by Metro; nothing secret belongs here.
export default ({ config }: ConfigContext): ExpoConfig => {
  const androidPackage = process.env.APP_ANDROID_PACKAGE ?? 'com.yourname.convoy';
  const linkHost = process.env.APP_LINK_HOST ?? 'convoy.example';
  return {
    ...config,
    name: 'Convoy',
    slug: 'convoy',
    scheme: 'convoy',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/images/icon.png',
    userInterfaceStyle: 'automatic',
    android: {
      package: androidPackage,
      // docs/02 §7 - no contacts / SMS / call permissions.
      permissions: [
        'ACCESS_FINE_LOCATION',
        'ACCESS_COARSE_LOCATION',
        'ACCESS_BACKGROUND_LOCATION',
        'FOREGROUND_SERVICE',
        'FOREGROUND_SERVICE_LOCATION',
        'POST_NOTIFICATIONS',
        'INTERNET',
        'VIBRATE',
        'USE_BIOMETRIC',
      ],
      blockedPermissions: [
        'android.permission.RECORD_AUDIO',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.SYSTEM_ALERT_WINDOW',
      ],
      allowBackup: false,
      predictiveBackGestureEnabled: false,
      adaptiveIcon: {
        backgroundColor: NATIVE_BG,
        foregroundImage: './assets/images/android-icon-foreground.png',
        backgroundImage: './assets/images/android-icon-background.png',
        monochromeImage: './assets/images/android-icon-monochrome.png',
      },
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [{ scheme: 'https', host: linkHost, pathPrefix: '/join' }],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
    plugins: [
      'expo-router',
      'expo-dev-client',
      'expo-secure-store',
      'expo-sqlite',
      [
        'expo-location',
        { isAndroidBackgroundLocationEnabled: true, isAndroidForegroundServiceEnabled: true },
      ],
      'expo-notifications',
      '@react-native-community/datetimepicker',
      // only the system photo picker is used: no camera or microphone
      [
        'expo-image-picker',
        {
          photosPermission: 'Convoy uses the photo you pick as your profile picture.',
          cameraPermission: false,
          microphonePermission: false,
        },
      ],
      [
        'expo-build-properties',
        {
          android: {
            minSdkVersion: 26, // Android 8+ (docs/01 §6)
            usesCleartextTraffic: false, // M-06
            enableMinifyInReleaseBuilds: true, // R8, M-03
          },
        },
      ],
      [
        'expo-splash-screen',
        { backgroundColor: NATIVE_BG, image: './assets/images/splash-icon.png', imageWidth: 76 },
      ],
    ],
    experiments: { typedRoutes: true },
  };
};
