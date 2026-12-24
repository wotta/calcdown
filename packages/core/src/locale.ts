export interface RawToken { kind: 'space' | 'date' | 'number' | 'text' | 'name' | 'operator' | 'unknown'; text: string; start: number }

const KINDS = ['space', 'date', 'number', 'text', 'name', 'operator', 'unknown'] as const;
const EXPONENT = '(?:[eE][+-]?\\d+)?';

function detectLocale(): string {
  const { navigator } = globalThis as { navigator?: { language?: string } };
  const locale = navigator?.language ?? Intl.NumberFormat().resolvedOptions().locale;
  try {
    return Intl.getCanonicalLocales(locale)[0] ?? 'en-US';
  } catch {
    return 'en-US';
  }
}

export type Locale = ReturnType<typeof createLocale>;

export function createLocale(name = detectLocale()) {
  const latin = { numberingSystem: 'latn' } as const, utc = { ...latin, calendar: 'gregory', timeZone: 'UTC' } as const;
  const decimalComma = new Intl.NumberFormat(name, latin).formatToParts(1.5).some(p => p.type === 'decimal' && p.value === ',');

  const dateParts = new Intl.DateTimeFormat(name, { ...utc, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(0);
  const dateOrder = dateParts.filter(p => p.type !== 'literal').map(p => p.type), dateSeparator = dateParts.find(p => p.type === 'literal')?.value ?? '';
  const localDate = /^[-/.]$/.test(dateSeparator) && dateOrder[2] === 'year' ? `|\\d{1,2}[${dateSeparator}]\\d{1,2}[${dateSeparator}]\\d{4}(?!\\d)` : '';
  const datePattern = `\\d{4}-\\d\\d-\\d\\d(?!\\d)${localDate}`;
  const numberPattern = decimalComma
    ? `\\d{1,3}(?:\\.\\d{3})+(?![.\\d])(?:,\\d+)?${EXPONENT}|\\d+(?:,\\d+)?${EXPONENT}`
    : `\\d+(?:\\.\\d+)?${EXPONENT}|\\.\\d+`;
  // €189,- is a common way to write a whole amount.
  const wholeAmount = '(?:[,.][-–](?![\\d(\\p{L}]|\\s+[\\d(]))?';
  const token = new RegExp(`(\\s+)|(${datePattern})|((?:${numberPattern})${wholeAmount})|("[^"]*")|([\\p{L}_][\\p{L}\\d_]*(?:\\.[\\p{L}_][\\p{L}\\d_]*)?(?::[A-Za-z]{1,2}\\d+)?)|(==|!=|<>|<=|>=|[-+*/^%&=<>()[\\],;€$£×÷−@])|([^])`, 'gu');
  const isDate = new RegExp(`^(?:${datePattern})$`);

  const formats = new Map<string, Intl.NumberFormat>();
  // Decimal strings keep all digits, where a JavaScript number would lose some.
  function format(key: string, decimal: string, options: Intl.NumberFormatOptions): string {
    let formatter = formats.get(key);
    if (!formatter) formats.set(key, formatter = new Intl.NumberFormat(name, { ...latin, ...options }));
    return formatter.format(decimal as Intl.StringNumericLiteral).replace(/[\u00a0\u202f]/g, ' ');
  }
  const digits = new Map<string, number>();
  // Made when first used, because each one takes about a millisecond.
  const later = <T>(make: () => T) => {
    let made: T | undefined;
    return () => (made ??= make());
  };
  const day = later(() => new Intl.DateTimeFormat(name, { ...utc, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }));
  const dayAndTime = later(() => new Intl.DateTimeFormat(name, { ...utc, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }));
  const weekday = later(() => new Intl.DateTimeFormat(name, { ...utc, weekday: 'long' }));

  return {
    name,
    decimalName: decimalComma ? 'comma' : 'point',
    /** The sign people use for decimals in the other notation, and that is an error here. */
    wrongDecimal: decimalComma ? '.' : ',',
    listSeparator: decimalComma ? '; ' : ', ',
    scan(source: string): RawToken[] {
      const tokens: RawToken[] = [];
      for (const m of source.matchAll(token)) {
        let group = 1;
        while (m[group] === undefined) group++;
        tokens.push({ kind: KINDS[group - 1]!, text: m[0], start: m.index });
      }
      return tokens;
    },
    /** Removes the commas from 1,200. Between brackets a comma can also separate arguments, so there it stays. */
    ungroup: (source: string) => (decimalComma || /[(["]/.test(source) ? source : source.replace(/(?<=\d),(?=\d{3}(?!\d))/g, '')),
    /** "1.200,50" becomes "1200.50". */
    toDecimal(source: string): string {
      const digits = source.replace(/[,.][-–]$/, '');
      return decimalComma ? digits.replaceAll('.', '').replace(',', '.') : digits;
    },
    isDate: (source: string) => isDate.test(source),
    toIsoDate(source: string): string {
      if (/^\d{4}-/.test(source)) return source;
      const parts = source.split(dateSeparator), part = (type: string) => parts[dateOrder.indexOf(type as 'day')]!.padStart(2, '0');
      return `${part('year')}-${part('month')}-${part('day')}`;
    },
    number: (decimal: string) => format('number', decimal, { maximumFractionDigits: 6 }),
    scientific: (x: number) => String(+x.toPrecision(6)).replace('.', decimalComma ? ',' : '.'),
    percent: (fraction: string) => format('percent', fraction, { style: 'percent', maximumFractionDigits: 2 }),
    money: (decimal: string, currency: string) => format(currency, decimal, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }),
    moneyDigits(currency: string): number {
      let count = digits.get(currency);
      if (count === undefined) digits.set(currency, count = new Intl.NumberFormat(name, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2);
      return count;
    },
    date: (seconds: number) => (seconds % 86400 ? dayAndTime() : day()).format(seconds * 1000).replace(/[\u00a0\u202f]/g, ' '),
    weekday: (seconds: number) => weekday().format(seconds * 1000),
  };
}
