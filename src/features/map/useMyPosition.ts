// The phone's position while the map is open (foreground only). It is shown, never sent.
import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';

export type LocationState = 'checking' | 'ask' | 'denied' | 'off' | 'on';
export type Position = { latitude: number; longitude: number };

const permissionState = (p: { granted: boolean; canAskAgain: boolean }): LocationState => {
  if (p.granted) return 'on';
  return p.canAskAgain ? 'ask' : 'denied';
};

// Looking at the current permission never shows a system dialog.
const readPermission = (): Promise<LocationState> =>
  Location.getForegroundPermissionsAsync().then(permissionState, () => 'off');

export function useMyPosition() {
  const [state, setState] = useState<LocationState>('checking');
  const [position, setPosition] = useState<Position | null>(null);

  useEffect(() => {
    void readPermission().then(setState);
  }, []);
  const retry = useCallback(async () => setState(await readPermission()), []);

  /** Shows the system dialog: only after the rider has read why. */
  const request = useCallback(async () => {
    const answer = await Location.requestForegroundPermissionsAsync();
    setState(answer.granted ? 'on' : 'denied');
  }, []);

  useEffect(() => {
    if (state !== 'on') return;
    let active = true;
    let subscription: Location.LocationSubscription | undefined;
    const watch = async () => {
      if (!(await Location.hasServicesEnabledAsync())) throw new Error('location services off');
      const next = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 5 },
        ({ coords }) => {
          if (active) setPosition({ latitude: coords.latitude, longitude: coords.longitude });
        },
      );
      if (active) subscription = next;
      else next.remove();
    };
    watch().catch(() => {
      if (active) setState('off');
    });
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [state]);

  return { state, position, request, retry };
}
