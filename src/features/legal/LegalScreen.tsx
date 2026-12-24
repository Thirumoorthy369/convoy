// S25: legal document viewer. Bundled text, so it works offline and before login.
import { View } from 'react-native';

import { privacy, terms } from './content';
import { parseMarkdown, splitBold, type Block } from './markdown';

import { AppText, type AppTextProps } from '@/components/AppText';
import { Screen } from '@/components/Screen';

const STYLE: Record<Block['type'], Pick<AppTextProps, 'variant' | 'muted' | 'weight'>> = {
  h1: { variant: 'h1' },
  h2: { variant: 'h2' },
  p: { variant: 'small' },
  li: { variant: 'small' },
  quote: { variant: 'small', muted: true },
  row: { variant: 'small', muted: true },
};

export function LegalScreen({ doc }: { doc: 'privacy' | 'terms' }) {
  const blocks = parseMarkdown(doc === 'privacy' ? privacy : terms);
  return (
    <Screen back>
      <View style={{ gap: 10 }}>
        {blocks.map((block, i) => (
          <AppText
            key={i}
            {...STYLE[block.type]}
            accessibilityRole={block.type.startsWith('h') ? 'header' : 'text'}
          >
            {block.type === 'li' ? '•  ' : ''}
            {splitBold(block.text).map((part, j) =>
              part.bold ? (
                <AppText key={j} variant={STYLE[block.type].variant} weight="bold">
                  {part.text}
                </AppText>
              ) : (
                part.text
              ),
            )}
          </AppText>
        ))}
      </View>
    </Screen>
  );
}
