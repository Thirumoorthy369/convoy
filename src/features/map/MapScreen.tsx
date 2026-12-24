// S13 v1. No scrolling here: a scroll view would steal the map's drag gestures on Android.
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RiderList } from './RiderList';
import { TripMap } from './TripMap';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Loading } from '@/components/Loading';
import { BackButton } from '@/components/Screen';
import { useMyTrip } from '@/features/trips/TripScreen';
import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

/** A map for a trip that is still on; otherwise say why there is none. */
function Body() {
  const { trip, loading, error } = useMyTrip();
  if (trip?.status === 'planned' || trip?.status === 'active') {
    const { destination_lat: latitude, destination_lng: longitude } = trip;
    const destination = latitude === null || longitude === null ? null : { latitude, longitude };
    return (
      <>
        <TripMap destination={destination} />
        <RiderList trip={trip} />
      </>
    );
  }
  if (trip) return <Banner kind="error" message={t('trip.error.state')} />;
  if (loading) return <Loading />;
  return <Banner kind="error" message={error ?? t('trip.gone')} />;
}

export function MapScreen() {
  const { colors } = useTheme();
  const { trip } = useMyTrip();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View
        style={{ flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', padding: 16, gap: 12 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <BackButton />
          <AppText variant="h2" weight="bold" accessibilityRole="header" style={{ flex: 1 }}>
            {trip?.name ?? t('map.title')}
          </AppText>
        </View>
        <Body />
      </View>
    </SafeAreaView>
  );
}
