// S13 (without the map) and S14: the trip, its riders and what leaders can do.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { z } from 'zod';

import {
  endTrip,
  leaveTrip,
  removeMember,
  setMemberRole,
  startTrip,
  transferOwnership,
  type TripMember,
  type TripSummary,
} from './api';
import { useMembers, useTripAction, useTrips } from './queries';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Loading } from '@/components/Loading';
import { Screen } from '@/components/Screen';
import { useAuth } from '@/features/auth/AuthProvider';
import { useAvatarUrls } from '@/features/profile/queries';
import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

type Run = ReturnType<typeof useTripAction>['run'];
type RowProps = { trip: TripSummary; member: TripMember; run: Run };

// Mirrors the database rules so buttons only appear where they work; the server still decides.
const canManage = (mine: TripSummary['role'], theirs: TripMember['role']) =>
  (mine === 'owner' && theirs !== 'owner') || (mine === 'co_leader' && theirs === 'member');

function Actions({ trip, member, run, close }: RowProps & { close: () => void }) {
  const act = (work: Parameters<Run>[0]) => {
    close();
    void run(work);
  };
  const next = member.role === 'member' ? 'co_leader' : 'member';
  return (
    <View style={{ gap: 8 }}>
      {trip.role === 'owner' ? (
        <>
          <Button
            label={t(next === 'co_leader' ? 'member.promote' : 'member.demote')}
            variant="secondary"
            onPress={() => act(() => setMemberRole(trip.id, member.user_id, next))}
          />
          <ConfirmButton
            label={t('member.makeOwner')}
            confirmLabel={t('member.confirmOwner')}
            onConfirm={() => act(() => transferOwnership(trip.id, member.user_id))}
          />
        </>
      ) : null}
      <ConfirmButton
        label={t('member.remove')}
        confirmLabel={t('member.confirmRemove')}
        onConfirm={() => act(() => removeMember(trip.id, member.user_id, false))}
      />
      <ConfirmButton
        label={t('member.ban')}
        confirmLabel={t('member.confirmBan')}
        onConfirm={() => act(() => removeMember(trip.id, member.user_id, true))}
      />
    </View>
  );
}

function MemberRow({ trip, member, run, photo }: RowProps & { photo?: string }) {
  const { colors } = useTheme();
  const { userId } = useAuth();
  const [open, setOpen] = useState(false);
  const me = member.user_id === userId;
  return (
    <View
      style={{
        gap: 8,
        padding: 14,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar
          name={member.display_name}
          url={photo}
          label={t('profile.photoOf', { name: member.display_name })}
        />
        <View style={{ flex: 1 }}>
          <AppText weight="semibold">{member.display_name}</AppText>
          <AppText variant="small" muted>
            {t(`role.${member.role}`)}
            {me ? ` · ${t('member.you')}` : ''}
            {member.vehicle_label ? ` · ${member.vehicle_label}` : ''}
          </AppText>
        </View>
      </View>
      {!me && canManage(trip.role, member.role) ? (
        <Button
          label={t(open ? 'member.close' : 'member.manage', { name: member.display_name })}
          variant="ghost"
          onPress={() => setOpen((v) => !v)}
        />
      ) : null}
      {open ? <Actions trip={trip} member={member} run={run} close={() => setOpen(false)} /> : null}
    </View>
  );
}

function LeaderLinks({ trip }: { trip: TripSummary }) {
  const router = useRouter();
  return (
    <>
      <Button label={t('trip.invite')} onPress={() => router.push(`/trip/${trip.id}/invite`)} />
      <Button
        label={t('tripSettings.title')}
        variant="secondary"
        onPress={() => router.push(`/trip/${trip.id}/settings`)}
      />
    </>
  );
}

function TripControls({ trip, run, busy }: { trip: TripSummary; run: Run; busy: boolean }) {
  const router = useRouter();
  const leader = trip.role !== 'member';
  const open = trip.status === 'planned' || trip.status === 'active';
  const leave = () =>
    void run(
      () => leaveTrip(trip.id),
      () => (router.canGoBack() ? router.back() : router.replace('/home')),
    );
  return (
    <View style={{ gap: 10 }}>
      {leader && open ? <LeaderLinks trip={trip} /> : null}
      {leader && trip.status === 'planned' ? (
        <Button
          label={t('trip.start')}
          variant="secondary"
          loading={busy}
          onPress={() => void run(() => startTrip(trip.id))}
        />
      ) : null}
      {leader && open ? (
        <ConfirmButton
          label={t('trip.end')}
          confirmLabel={t('trip.confirmEnd')}
          onConfirm={() => void run(() => endTrip(trip.id))}
        />
      ) : null}
      {trip.role === 'owner' ? (
        <AppText variant="caption" muted center>
          {t('trip.ownerLeave')}
        </AppText>
      ) : (
        <ConfirmButton
          label={t('trip.leave')}
          confirmLabel={t('trip.confirmLeave')}
          onConfirm={leave}
        />
      )}
    </View>
  );
}

function MapButton({ trip }: { trip: TripSummary }) {
  const router = useRouter();
  if (trip.status !== 'planned' && trip.status !== 'active') return null;
  return <Button label={t('map.open')} onPress={() => router.push(`/trip/${trip.id}/map`)} />;
}

function Trip({ trip }: { trip: TripSummary }) {
  const members = useMembers(trip.id);
  const photos = useAvatarUrls(members.data?.map((x) => x.avatar_path) ?? []);
  const { run, busy, error } = useTripAction();
  return (
    <>
      <View style={{ gap: 4 }}>
        <AppText variant="h1" weight="extrabold" accessibilityRole="header">
          {trip.name}
        </AppText>
        <AppText muted>{t(`status.${trip.status}`)}</AppText>
        {trip.destination_label ? <AppText muted>{trip.destination_label}</AppText> : null}
        {trip.start_at && trip.status === 'planned' ? (
          <AppText muted>
            {t('trip.startsAt', { date: new Date(trip.start_at).toLocaleString() })}
          </AppText>
        ) : null}
      </View>
      {error || members.error ? <Banner kind="error" message={error ?? members.error!} /> : null}
      <MapButton trip={trip} />
      <View style={{ gap: 10 }}>
        <AppText variant="small" weight="bold" muted accessibilityRole="header">
          {t('trip.members')}
        </AppText>
        {members.data ? (
          members.data.map((member) => (
            <MemberRow
              key={member.user_id}
              trip={trip}
              member={member}
              run={run}
              photo={photos[member.avatar_path ?? '']}
            />
          ))
        ) : (
          <Loading />
        )}
      </View>
      <TripControls trip={trip} run={run} busy={busy} />
    </>
  );
}

/** The trip named in the address, if it is one of mine; a stale or hand-typed link shows nothing. */
export function useMyTrip() {
  const { id } = useLocalSearchParams();
  const valid = z.guid().safeParse(id).success;
  const trips = useTrips();
  const trip = valid ? trips.data?.find((x) => x.id === id) : undefined;
  return { trip, loading: valid && !trips.data && !trips.error, error: trips.error };
}

export function TripScreen() {
  const { trip, loading, error } = useMyTrip();
  return (
    <Screen back>
      {trip ? <Trip trip={trip} /> : null}
      {!trip && loading ? <Loading /> : null}
      {!trip && !loading ? <Banner kind="error" message={error ?? t('trip.gone')} /> : null}
    </Screen>
  );
}
