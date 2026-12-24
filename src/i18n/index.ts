import { en, type StringKey } from './en';

export type { StringKey };

type Params = Record<string, string | number>;

const STRINGS = new Map<string, string>(Object.entries(en));
const PLACEHOLDER = /\{(\w+)\}/g;

/** Looks up a string and fills {name} placeholders; unknown placeholders stay visible. */
export function t(key: StringKey, params: Params = {}): string {
  const values = new Map(Object.entries(params));
  const template = STRINGS.get(key) ?? key;
  return template.replace(PLACEHOLDER, (whole, name: string) => {
    const value = values.get(name);
    return value === undefined ? whole : String(value);
  });
}
