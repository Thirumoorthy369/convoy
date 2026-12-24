import buildConfig from '../app.config';

import { dark } from '@/theme/tokens';

// Sources: docs/02-TRD.md §7 (permissions), §3.5 (deep links); docs/09 §16; docs/07 §10 (hardening).
const cfg = () =>
  buildConfig({ projectRoot: '.', staticConfigPath: null, packageJsonPath: null, config: {} });

describe('app.config.ts', () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
  });

  it('identifies the app as Convoy with the convoy:// scheme and portrait, automatic theme', () => {
    const c = cfg();
    expect(c.name).toBe('Convoy');
    expect(c.slug).toBe('convoy');
    expect(c.scheme).toBe('convoy');
    expect(c.orientation).toBe('portrait');
    expect(c.userInterfaceStyle).toBe('automatic');
  });

  it('requests exactly the documented Android permissions (no contacts/SMS/call)', () => {
    const perms = [...(cfg().android?.permissions ?? [])].sort();
    expect(perms).toEqual(
      [
        'ACCESS_BACKGROUND_LOCATION',
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'FOREGROUND_SERVICE',
        'FOREGROUND_SERVICE_LOCATION',
        'INTERNET',
        'POST_NOTIFICATIONS',
        'USE_BIOMETRIC',
        'VIBRATE',
      ].sort(),
    );
  });

  it('blocks permissions libraries might add but the app never needs', () => {
    expect(cfg().android?.blockedPermissions).toEqual(
      expect.arrayContaining([
        'android.permission.RECORD_AUDIO',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.SYSTEM_ALERT_WINDOW',
      ]),
    );
  });

  it('disables backups (M-02)', () => {
    expect((cfg().android as Record<string, unknown>).allowBackup).toBe(false);
  });

  it('configures native build: minSdk 26, cleartext off, R8 minify on (M-03, M-06)', () => {
    expect(cfg().plugins).toContainEqual([
      'expo-build-properties',
      {
        android: {
          minSdkVersion: 26,
          usesCleartextTraffic: false,
          enableMinifyInReleaseBuilds: true,
        },
      },
    ]);
  });

  it('declares a verified HTTPS App Link for /join plus the custom scheme', () => {
    const filters = cfg().android?.intentFilters ?? [];
    expect(filters).toContainEqual({
      action: 'VIEW',
      autoVerify: true,
      data: [{ scheme: 'https', host: 'convoy.example', pathPrefix: '/join' }],
      category: ['BROWSABLE', 'DEFAULT'],
    });
  });

  it('takes package id and link host from env so the owner can swap the placeholders (D-010)', () => {
    process.env = {
      ...OLD_ENV,
      APP_ANDROID_PACKAGE: 'com.acme.convoy',
      APP_LINK_HOST: 'go.acme.test',
    };
    const c = cfg();
    expect(c.android?.package).toBe('com.acme.convoy');
    expect(JSON.stringify(c.android?.intentFilters)).toContain('go.acme.test');
  });

  it('enables background location + foreground service in the location plugin', () => {
    expect(cfg().plugins).toContainEqual([
      'expo-location',
      { isAndroidBackgroundLocationEnabled: true, isAndroidForegroundServiceEnabled: true },
    ]);
  });

  it('includes the native-module plugins of the stack', () => {
    const names = (cfg().plugins ?? []).map((p) => (Array.isArray(p) ? p[0] : p));
    expect(names).toEqual(
      expect.arrayContaining([
        'expo-router',
        'expo-secure-store',
        'expo-sqlite',
        'expo-notifications',
        'expo-dev-client',
        'expo-splash-screen',
      ]),
    );
  });

  it('native splash and adaptive-icon background equal the dark bg token', () => {
    const c = cfg();
    expect(c.android?.adaptiveIcon?.backgroundColor).toBe(dark.bg);
    expect(JSON.stringify(c.plugins)).toContain(dark.bg);
  });

  it('contains no secrets or service-role references', () => {
    const json = JSON.stringify(cfg()).toLowerCase();
    expect(json).not.toContain('service_role');
    expect(json).not.toContain('secret');
    expect(json).not.toContain('password');
  });
});
