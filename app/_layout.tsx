import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack, useGlobalSearchParams, useRouter, useSegments, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { View } from 'react-native';

import { BrandMark } from '@/components/Icon';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { redirectFor } from '@/features/auth/guard';
import { parseCode } from '@/features/trips/inviteCode';
import { pendingJoin } from '@/features/trips/pendingJoin';
import { TripsProvider } from '@/features/trips/queries';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

/** Applies the route guard (docs/03 §1) and covers the app with the splash mark while loading. */
function GuardedStack() {
  const { colors, scheme } = useTheme();
  const auth = useAuth();
  const router = useRouter();
  const segments = useSegments();
  const target = redirectFor(auth, segments);
  const { code } = useGlobalSearchParams();
  // an invite link opened too early is kept until sign-in is done (docs/03 §5)
  const route: readonly string[] = segments;
  const linked = route.includes('join') && route.includes('[code]') ? parseCode(code) : null;

  const through = auth.signedIn && auth.twofa && auth.consentOk === true;
  useEffect(() => {
    if (!linked) return;
    // once signed in all the way the link has arrived and must not pull the rider back again
    if (through) pendingJoin.clear();
    else pendingJoin.remember(linked);
  }, [linked, through]);

  useEffect(() => {
    // Android navigation bar / window background follow the theme (docs/04 §3).
    void SystemUI.setBackgroundColorAsync(colors.bg);
  }, [colors.bg]);

  useEffect(() => {
    if (!target) return;
    // Crossing a guard drops the history, so Back never returns to the sign-up or code screens.
    if (router.canDismiss()) router.dismissAll();
    const invited = target === '/home' ? pendingJoin.peek() : null;
    router.replace(invited ? (`/join/${invited}` as Href) : target);
  }, [target, router]);

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
      {auth.ready ? null : (
        <View
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: colors.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <BrandMark background={colors.primary} foreground={colors.onPrimary} size={96} />
        </View>
      )}
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });
  // If a font fails to load the system font is used; never leave the app blank.
  if (!fontsLoaded && !fontError) return null;
  return (
    <ThemeProvider>
      <AuthProvider>
        <TripsProvider>
          <GuardedStack />
        </TripsProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
