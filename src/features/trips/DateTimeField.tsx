// An optional start time, chosen with the phone's own picker. See DateTimeField.web.tsx.
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { t } from '@/i18n';

type Props = { value: Date | null; onChange: (value: Date | null) => void };

/** Seven tomorrow morning: a sensible first guess for a ride. */
function firstGuess() {
  const at = new Date();
  at.setDate(at.getDate() + 1);
  at.setHours(7, 0, 0, 0);
  return at;
}

/** Android has no combined picker: the date dialog, then the time dialog. */
function askAndroid(from: Date, onChange: Props['onChange']) {
  DateTimePickerAndroid.open({
    value: from,
    mode: 'date',
    minimumDate: new Date(),
    onValueChange: (_event, day) =>
      DateTimePickerAndroid.open({
        value: day,
        mode: 'time',
        onValueChange: (_timeEvent, at) => onChange(at),
      }),
  });
}

export function DateTimeField({ value, onChange }: Props) {
  const android = Platform.OS === 'android';
  const set = () => {
    if (android) askAndroid(value ?? firstGuess(), onChange);
    else onChange(firstGuess());
  };
  return (
    <View style={{ gap: 8 }}>
      <AppText variant="small" weight="semibold">
        {t('trip.startTime')}
      </AppText>
      {value ? <AppText>{value.toLocaleString()}</AppText> : null}
      {value && !android ? (
        <DateTimePicker
          mode="datetime"
          value={value}
          minimumDate={new Date()}
          onValueChange={(_event, at) => onChange(at)}
        />
      ) : null}
      {!value || android ? (
        <Button
          label={t(value ? 'trip.changeStart' : 'trip.setStart')}
          variant="secondary"
          onPress={set}
        />
      ) : null}
      {value ? (
        <Button label={t('trip.removeStart')} variant="ghost" onPress={() => onChange(null)} />
      ) : null}
    </View>
  );
}
