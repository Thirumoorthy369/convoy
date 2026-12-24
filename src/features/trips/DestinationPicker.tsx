// Placing the destination pin by tapping the map. See DestinationPicker.web.tsx.
import { useState } from 'react';
import { View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { t, type StringKey } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export type Pin = { latitude: number; longitude: number };
type Props = { value: Pin | null; onChange: (value: Pin | null) => void };

function toggleLabel(open: boolean, placed: boolean): StringKey {
  if (open) return 'pin.hide';
  return placed ? 'pin.move' : 'pin.pick';
}

export function DestinationPicker({ value, onChange }: Props) {
  const { scheme } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      {open ? (
        <>
          <View style={{ height: 260, borderRadius: radius.card, overflow: 'hidden' }}>
            <MapView
              style={{ flex: 1 }}
              accessibilityLabel={t('pin.map')}
              userInterfaceStyle={scheme}
              initialRegion={
                value ? { ...value, latitudeDelta: 0.05, longitudeDelta: 0.05 } : undefined
              }
              onPress={(event) => onChange(event.nativeEvent.coordinate)}
            >
              {value ? <Marker coordinate={value} title={t('map.destination')} /> : null}
            </MapView>
          </View>
          <AppText variant="caption" muted center>
            {t('pin.hint')}
          </AppText>
        </>
      ) : null}
      {value ? (
        <AppText variant="small" muted center>
          {t('pin.set')}
        </AppText>
      ) : null}
      <Button
        label={t(toggleLabel(open, value !== null))}
        variant="secondary"
        onPress={() => setOpen((v) => !v)}
      />
      {value ? (
        <Button label={t('pin.remove')} variant="ghost" onPress={() => onChange(null)} />
      ) : null}
    </View>
  );
}
