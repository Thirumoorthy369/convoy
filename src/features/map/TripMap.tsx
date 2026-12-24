// The map on a phone: react-native-maps, which Expo Go includes (D-035). See TripMap.web.tsx.
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { useMyPosition, type LocationState, type Position } from './useMyPosition';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Loading } from '@/components/Loading';
import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

type Position_ = ReturnType<typeof useMyPosition>;

function Card({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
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
      <AppText variant="h2" weight="semibold">
        {title}
      </AppText>
      <AppText variant="small" muted>
        {text}
      </AppText>
      {children}
    </View>
  );
}

/** What to show while there is no position to draw. */
function NoLocation({ state, request, retry }: Position_) {
  if (state === 'checking') return <Loading />;
  if (state === 'ask') {
    return (
      <Card title={t('map.askTitle')} text={t('map.askText')}>
        <Button label={t('map.ask')} onPress={() => void request()} />
      </Card>
    );
  }
  const off = state === 'off';
  return (
    <Card
      title={t(off ? 'map.offTitle' : 'map.deniedTitle')}
      text={t(off ? 'map.offText' : 'map.deniedText')}
    >
      {off ? null : (
        <Button label={t('map.settings')} onPress={() => void Linking.openSettings()} />
      )}
      <Button label={t('common.retry')} variant="secondary" onPress={() => void retry()} />
    </Card>
  );
}

/** Keeps the camera on the rider until they drag the map. */
function useFollow(position: Position | null, state: LocationState) {
  const map = useRef<MapView>(null);
  const zoomed = useRef(false);
  const [following, setFollowing] = useState(true);
  useEffect(() => {
    if (state !== 'on' || !following || !position) return;
    if (zoomed.current) {
      map.current?.animateCamera({ center: position }, { duration: 500 });
      return;
    }
    zoomed.current = true;
    map.current?.animateToRegion({ ...position, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 500);
  }, [state, following, position]);
  return { map, following, setFollowing };
}

export function TripMap({ destination }: { destination: Position | null }) {
  const { scheme } = useTheme();
  const location = useMyPosition();
  const { map, following, setFollowing } = useFollow(location.position, location.state);
  if (location.state !== 'on') return <NoLocation {...location} />;

  let status = t('map.finding');
  if (location.position) status = t(following ? 'map.following' : 'map.moved');
  return (
    <View style={{ flex: 1, gap: 10 }}>
      <View style={{ flex: 1, minHeight: 240, borderRadius: radius.card, overflow: 'hidden' }}>
        <MapView
          ref={map}
          style={{ flex: 1 }}
          accessibilityLabel={t('map.label')}
          showsUserLocation
          showsMyLocationButton={false}
          userInterfaceStyle={scheme}
          onPanDrag={() => setFollowing(false)}
        >
          {destination ? <Marker coordinate={destination} title={t('map.destination')} /> : null}
        </MapView>
      </View>
      <AppText variant="small" weight="semibold" center accessibilityLiveRegion="polite">
        {status}
      </AppText>
      {following ? null : <Button label={t('map.follow')} onPress={() => setFollowing(true)} />}
      {destination && location.position ? (
        <Button
          label={t('map.showAll')}
          variant="secondary"
          onPress={() => {
            setFollowing(false);
            map.current?.fitToCoordinates([location.position!, destination], {
              edgePadding: { top: 60, right: 60, bottom: 60, left: 60 },
              animated: true,
            });
          }}
        />
      ) : null}
      <AppText variant="caption" muted center>
        {t('map.private')}
      </AppText>
    </View>
  );
}
