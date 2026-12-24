// The roster sheet's first form (S13): who is on the trip. Positions arrive with live sharing.
import { useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { useAvatarUrls } from '@/features/profile/queries';
import type { TripSummary } from '@/features/trips/api';
import { useMembers } from '@/features/trips/queries';
import { t } from '@/i18n';

function Riders({ trip }: { trip: TripSummary }) {
  const members = useMembers(trip.id).data ?? [];
  const photos = useAvatarUrls(members.map((x) => x.avatar_path));
  return (
    <View style={{ gap: 8 }}>
      {members.map((member) => (
        <View key={member.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar
            name={member.display_name}
            url={photos[member.avatar_path ?? '']}
            size={32}
            label={t('profile.photoOf', { name: member.display_name })}
          />
          <AppText weight="semibold" style={{ flex: 1 }}>
            {member.display_name}
          </AppText>
          <AppText variant="small" muted>
            {t(`role.${member.role}`)}
          </AppText>
        </View>
      ))}
      <AppText variant="caption" muted center>
        {t('map.ridersSoon')}
      </AppText>
    </View>
  );
}

export function RiderList({ trip }: { trip: TripSummary }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        label={open ? t('map.hideRiders') : t('trip.riders', { count: trip.member_count })}
        variant="ghost"
        onPress={() => setOpen((v) => !v)}
      />
      {open ? <Riders trip={trip} /> : null}
    </>
  );
}
