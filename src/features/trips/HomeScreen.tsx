// S10: your trips, grouped by state, with create and join.
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';

import type { TripSummary } from './api';
import { useTrips } from './queries';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { BrandMark, Icon } from '@/components/Icon';
import { Loading } from '@/components/Loading';
import { Screen } from '@/components/Screen';
import { onboarding } from '@/features/auth/common';
import { useAvatarUrls, useProfile } from '@/features/profile/queries';
import { t, type StringKey } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const GROUPS: [StringKey, (trip: TripSummary) => boolean][] = [
  ['home.active', (trip) => trip.status === 'active'],
  ['home.upcoming', (trip) => trip.status === 'planned'],
  ['home.past', (trip) => trip.status === 'ended' || trip.status === 'archived'],
];

function TripCard({ trip }: { trip: TripSummary }) {
  const { colors } = useTheme();
  const router = useRouter();
  const detail = [t(`role.${trip.role}`), t('trip.riders', { count: trip.member_count })];
  if (trip.destination_label) detail.push(trip.destination_label);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[trip.name, ...detail].join(', ')}
      onPress={() => router.push(`/trip/${trip.id}`)}
      style={{
        minHeight: 64,
        gap: 4,
        padding: 16,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <AppText variant="h2" weight="semibold">
        {trip.name}
      </AppText>
      <AppText variant="small" muted>
        {detail.join(' · ')}
      </AppText>
    </Pressable>
  );
}

function Empty() {
  const { colors } = useTheme();
  return (
    <View
      style={{
        alignItems: 'center',
        gap: 12,
        padding: 28,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <BrandMark background={colors.primary} foreground={colors.onPrimary} />
      <AppText variant="h2" weight="semibold" center>
        {t('home.empty')}
      </AppText>
      <AppText variant="small" muted center>
        {t('home.emptyText')}
      </AppText>
    </View>
  );
}

function Groups({ trips }: { trips: TripSummary[] }) {
  if (trips.length === 0) return <Empty />;
  return (
    <>
      {GROUPS.map(([title, belongs]) => {
        const group = trips.filter(belongs);
        return group.length === 0 ? null : (
          <View key={title} style={{ gap: 10 }}>
            <AppText variant="small" weight="bold" muted accessibilityRole="header">
              {t(title)}
            </AppText>
            {group.map((trip) => (
              <TripCard key={trip.id} trip={trip} />
            ))}
          </View>
        );
      })}
    </>
  );
}

/** A failed refresh keeps the trips already loaded: riders lose signal all the time. */
function TripList() {
  const trips = useTrips();
  return (
    <>
      {trips.error ? (
        <View style={{ gap: 10 }}>
          <Banner kind="error" message={trips.error} />
          <Button label={t('common.retry')} variant="secondary" onPress={trips.retry} />
        </View>
      ) : null}
      {trips.data ? <Groups trips={trips.data} /> : null}
      {!trips.data && !trips.error ? <Loading /> : null}
    </>
  );
}

/** The rider's own picture or initial; opens the profile. */
function ProfileButton() {
  const router = useRouter();
  const profile = useProfile().data;
  const path = profile?.avatar_path ?? null;
  const urls = useAvatarUrls([path]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('profile.open')}
      onPress={() => router.push('/profile')}
      style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
    >
      <Avatar
        name={profile?.display_name ?? ''}
        url={urls[path ?? '']}
        size={44}
        label={t('profile.yourPhoto')}
      />
    </Pressable>
  );
}

export function HomeScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  useEffect(() => {
    if (onboarding.take()) router.push('/onboarding');
  }, [router]);
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <AppText variant="h1" weight="extrabold" accessibilityRole="header" style={{ flex: 1 }}>
          {t('home.title')}
        </AppText>
        <ProfileButton />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('home.settings')}
          onPress={() => router.push('/settings')}
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: colors.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="settings" color={colors.text} />
        </Pressable>
      </View>
      <TripList />
      <View style={{ marginTop: 'auto', gap: 10 }}>
        <Button label={t('home.create')} onPress={() => router.push('/trips/new')} />
        <Button
          label={t('home.join')}
          variant="secondary"
          onPress={() => router.push('/trips/join')}
        />
      </View>
    </Screen>
  );
}
