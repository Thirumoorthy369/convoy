import createQr from 'qrcode-generator';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { light } from '@/theme/tokens';

/** A QR code, always dark on light so that cameras can read it in either theme. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const qr = createQr(0, 'M');
  qr.addData(value);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4; // the empty border scanners need
  const size = count + quiet * 2;
  let squares = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) squares += `M${col + quiet} ${row + quiet}h1v1h-1z`;
    }
  }
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ alignSelf: 'center' }}
    >
      <Svg width={220} height={220} viewBox={`0 0 ${size} ${size}`}>
        <Rect width={size} height={size} fill={light.surface} />
        <Path d={squares} fill={light.text} />
      </Svg>
    </View>
  );
}
