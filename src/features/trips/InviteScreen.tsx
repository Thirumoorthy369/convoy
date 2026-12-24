// S17: make, share and revoke invite codes. A code is shown once; only its hash is kept.
import { useState } from 'react';
import { Share, View } from 'react-native';

import { createInvite, revokeInvite, type TripInvite, type TripSummary } from './api';
import { inviteLink, spacedCode } from './inviteCode';
import { useInvites, useTripAction } from './queries';
import { useMyTrip } from './TripScreen';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Choices } from '@/components/Choices';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Loading } from '@/components/Loading';
import { QrCode } from '@/components/QrCode';
import { Screen } from '@/components/Screen';
import { t, type StringKey } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const usable = (i: TripInvite) =>
  !i.revoked_at && i.uses < i.max_uses && Date.parse(i.expires_at) > Date.now();

const HOURS: { value: number; key: StringKey }[] = [
  { value: 24, key: 'invite.day' },
  { value: 48, key: 'invite.twoDays' },
  { value: 168, key: 'invite.week' },
];
const USES = [1, 10, 30];

type Fresh = { id: string; code: string; hours: number };

const lasts = (hours: number) => t(HOURS.find((x) => x.value === hours)!.key);

function NewCode({ fresh, trip }: { fresh: Fresh; trip: TripSummary }) {
  const { colors } = useTheme();
  const code = spacedCode(fresh.code);
  const link = inviteLink(fresh.code);
  const duration = lasts(fresh.hours);
  return (
    <View
      style={{
        gap: 10,
        padding: 18,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <AppText variant="h1" weight="extrabold" center selectable>
        {code}
      </AppText>
      <QrCode value={link} label={t('invite.qr')} />
      <AppText variant="small" muted center selectable>
        {link}
      </AppText>
      <AppText variant="caption" muted center>
        {t('invite.once', { duration })}
      </AppText>
      <Button
        label={t('invite.share')}
        onPress={() =>
          // a closed or unsupported share sheet is fine: the code stays on screen
          void Share.share({
            message: t('invite.message', { code, link, duration, name: trip.name }),
          }).catch(() => undefined)
        }
      />
    </View>
  );
}

function LiveList({
  invites,
  onRevoke,
}: {
  invites: TripInvite[] | undefined;
  onRevoke: (id: string) => void;
}) {
  if (!invites) return <Loading />;
  if (invites.length === 0) return <AppText muted>{t('invite.none')}</AppText>;
  return invites.map((invite) => (
    <View key={invite.id} style={{ gap: 6 }}>
      <AppText variant="small">
        {t('invite.detail', {
          date: new Date(invite.expires_at).toLocaleString(),
          used: invite.uses,
          max: invite.max_uses,
        })}
      </AppText>
      <ConfirmButton
        label={t('invite.revoke')}
        confirmLabel={t('invite.confirmRevoke')}
        onConfirm={() => onRevoke(invite.id)}
      />
    </View>
  ));
}

function Invites({ trip }: { trip: TripSummary }) {
  const invites = useInvites(trip.id);
  const { run, busy, error } = useTripAction();
  const [fresh, setFresh] = useState<Fresh | null>(null);
  const [hours, setHours] = useState(48);
  const [uses, setUses] = useState(30);
  const problem = error ?? invites.error;

  const make = () =>
    void run(
      () => createInvite(trip.id, hours, uses),
      ([made]) => setFresh({ id: made!.invite_id, code: made!.code, hours }),
    );
  const revoke = (id: string) =>
    void run(
      () => revokeInvite(id),
      () => setFresh((f) => (f?.id === id ? null : f)),
    );

  return (
    <>
      {problem ? <Banner kind="error" message={problem} /> : null}
      {fresh ? <NewCode fresh={fresh} trip={trip} /> : null}
      <View style={{ gap: 8 }}>
        <AppText variant="small" weight="semibold">
          {t('invite.lasts')}
        </AppText>
        <Choices
          options={HOURS.map((x) => ({ value: x.value, label: t(x.key) }))}
          value={hours}
          onChange={setHours}
        />
        <AppText variant="small" weight="semibold">
          {t('invite.forHowMany')}
        </AppText>
        <Choices
          options={USES.map((value) => ({
            value,
            label: t(value === 1 ? 'invite.oneRider' : 'invite.riders', { count: value }),
          }))}
          value={uses}
          onChange={setUses}
        />
      </View>
      <Button
        label={t('invite.new')}
        variant={fresh ? 'secondary' : 'primary'}
        loading={busy}
        onPress={make}
      />
      <View style={{ gap: 10 }}>
        <AppText variant="small" weight="bold" muted accessibilityRole="header">
          {t('invite.active')}
        </AppText>
        <LiveList invites={invites.data?.filter(usable)} onRevoke={revoke} />
      </View>
    </>
  );
}

/** Codes are for leaders of a trip that is still on, however the address was reached. */
function Gate({ trip }: { trip: TripSummary }) {
  if (trip.status !== 'planned' && trip.status !== 'active') {
    return <Banner kind="error" message={t('trip.error.state')} />;
  }
  if (trip.role === 'member') return <Banner kind="error" message={t('trip.error.forbidden')} />;
  return <Invites trip={trip} />;
}

export function InviteScreen() {
  const { trip, loading, error } = useMyTrip();
  return (
    <Screen back>
      <AppText variant="h1" weight="extrabold" accessibilityRole="header">
        {t('trip.invite')}
      </AppText>
      {trip ? <Gate trip={trip} /> : null}
      {!trip && loading ? <Loading /> : null}
      {!trip && !loading ? <Banner kind="error" message={error ?? t('trip.gone')} /> : null}
    </Screen>
  );
}
