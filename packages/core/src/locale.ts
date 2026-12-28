export interface RawToken { kind: 'space' | 'date' | 'number' | 'text' | 'name' | 'operator' | 'unknown'; text: string; start: number }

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
  const formats = new Map([['number', new Intl.NumberFormat(name, { ...latin, maximumFractionDigits: 6 })]]);
  const decimalComma = formats.get('number')!.formatToParts(1.5).some(p => p.type === 'decimal' && p.value === ',');

  // Made when first used, because each one takes about a millisecond, and the first one for dates much more.
  const later = <T>(make: () => T) => {
    let made: T | undefined;
    return () => (made ??= make());
  };
  /** How this language writes a date in numbers: the order of its parts, and the sign between them. */
  const dateNotation = later(() => {
    const parts = new Intl.DateTimeFormat(name, { ...utc, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(0);
    return { order: parts.filter(p => p.type !== 'literal').map(p => p.type), separator: parts.find(p => p.type === 'literal')?.value ?? '' };
  });
  const numberPattern = decimalComma
    ? `\\d{1,3}(?:\\.\\d{3})+(?![.\\d])(?:,\\d+)?${EXPONENT}|\\d+(?:,\\d+)?${EXPONENT}`
    : `\\d+(?:\\.\\d+)?${EXPONENT}|\\.\\d+`;
  // €189,- is a common way to write a whole amount.
  const wholeAmount = '(?:[,.][-–](?![\\d(\\p{L}]|\\s+[\\d(]))?';
  // One pattern per kind of token. They only look at `lastIndex`, and give no arrays that have to be cleaned up again.
  const sticky = (pattern: string) => new RegExp(pattern, 'uy');
  const space = sticky('\\s+'), isoDate = sticky('\\d{4}-\\d\\d-\\d\\d(?!\\d)'), otherDate = sticky('\\d{1,2}([-/.])\\d{1,2}\\1\\d{4}(?!\\d)'), number = sticky(`(?:${numberPattern})${wholeAmount}`), quoted = sticky('"[^"]*"');
  const word = sticky('[\\p{L}_][\\p{L}\\d_]*(?:\\.[\\p{L}_][\\p{L}\\d_]*)?(?::[A-Za-z]{1,2}\\d+)?'), operator = sticky('==|!=|<>|<=|>=|[-+*/^%&=<>()[\\],;€$£×÷−@]');
  let end = 0;
  const matches = (pattern: RegExp, source: string, at: number) => {
    pattern.lastIndex = at;
    if (!pattern.test(source)) return false;
    end = pattern.lastIndex;
    return true;
  };
  function isDateAt(source: string, at: number): boolean {
    if (matches(isoDate, source, at)) return true;
    if (!matches(otherDate, source, at)) return false;
    const { order, separator } = dateNotation();
    return order[2] === 'year' && /[-/.]/.exec(source.slice(at, end))![0] === separator;
  }
  /** The kind of the token on this place, and sets `end`. The first character rules out most kinds. */
  function kindAt(source: string, at: number): RawToken['kind'] {
    const c = source.charCodeAt(at), isAscii = c < 128;
    if (c >= 48 && c <= 57) {
      if (isDateAt(source, at)) return 'date';
      if (matches(number, source, at)) return 'number';
    } else if (c === 46 && matches(number, source, at)) return 'number';
    else if (c === 34 && matches(quoted, source, at)) return 'text';
    else if ((c <= 32 || !isAscii) && matches(space, source, at)) return 'space';
    else if (((c | 32) >= 97 && (c | 32) <= 122 || c === 95 || !isAscii) && matches(word, source, at)) return 'name';
    else if (matches(operator, source, at)) return 'operator';
    end = at + (source.codePointAt(at)! > 0xffff ? 2 : 1);
    return 'unknown';
  }
  // Decimal strings keep all digits, where a JavaScript number would lose some.
  function format(key: string, decimal: string, options: Intl.NumberFormatOptions): string {
    let formatter = formats.get(key);
    if (!formatter) formats.set(key, formatter = new Intl.NumberFormat(name, { ...latin, ...options }));
    return formatter.format(decimal as Intl.StringNumericLiteral).replace(/[\u00a0\u202f]/g, ' ');
  }
  const digits = new Map<string, number>();
  const day = later(() => new Intl.DateTimeFormat(name, { ...utc, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }));
  const dayAndTime = later(() => new Intl.DateTimeFormat(name, { ...utc, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }));
  const weekday = later(() => new Intl.DateTimeFormat(name, { ...utc, weekday: 'long' }));

  return {
    name,
    decimalName: decimalComma ? 'comma' : 'point',
    /** The sign people use for decimals in the other notation, and that is an error here. */
    wrongDecimal: decimalComma ? '.' : ',',
    listSeparator: decimalComma ? '; ' : ', ',
    scan(source: string, withSpaces = true): RawToken[] {
      const tokens: RawToken[] = [];
      for (let start = 0; start < source.length; start = end) {
        const kind = kindAt(source, start);
        if (withSpaces || kind !== 'space') tokens.push({ kind, text: source.slice(start, end), start });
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
    isDate: (source: string) => isDateAt(source, 0) && end === source.length,
    toIsoDate(source: string): string {
      if (/^\d{4}-/.test(source)) return source;
      const { order, separator } = dateNotation(), parts = source.split(separator), part = (type: string) => parts[order.indexOf(type as 'day')]!.padStart(2, '0');
      return `${part('year')}-${part('month')}-${part('day')}`;
    },
    number: (decimal: string) => format('number', decimal, {}),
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
