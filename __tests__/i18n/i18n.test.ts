import { en } from '@/i18n/en';
import { t } from '@/i18n';

describe('t()', () => {
  it('returns the English string for a key', () => {
    expect(t('app.name')).toBe('Convoy');
  });

  it('interpolates {params}', () => {
    expect(t('otp.attemptsLeft', { count: 3 })).toBe("That code isn't right. 3 attempts left.");
  });

  it('leaves unknown placeholders visible instead of throwing', () => {
    expect(t('otp.attemptsLeft', {})).toBe("That code isn't right. {count} attempts left.");
  });

  it('keeps the documented microcopy (docs/04 §9)', () => {
    expect(t('sos.disclaimer')).toBe(
      'This alerts your convoy. It does not call emergency services.',
    );
  });

  it('has no empty strings', () => {
    expect(Object.values(en).filter((v) => v.trim() === '')).toEqual([]);
  });
});
