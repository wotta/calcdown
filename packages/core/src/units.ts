export interface UnitDefinition { dimension: string; factor: string; name: string }

export const UNIT_DEFINITIONS = new Map<string, UnitDefinition>();

function define(dimension: string, table: string): void {
  for (const entry of table.split(' ')) {
    const [names = '', factor = '1'] = entry.split('=');
    const all = names.split(',');
    for (const alias of all) UNIT_DEFINITIONS.set(alias, { dimension, factor, name: all[0]! });
  }
}
define('length', 'mm=.001 cm=.01 m,meter,meters=1 km=1000 inch,inches=.0254 ft,feet=.3048 mi,mile,miles=1609.344');
define('mass', 'mg=.001 g,gram,grams=1 kg=1000 lb,lbs=453.59237 oz=28.349523125');
define('volume', 'ml=.001 L,l,liter,liters=1');
define('time', 'ms=.001 s,sec,second,seconds,seconde,seconden=1 min,minute,minutes,minuut,minuten=60 h,hour,hours,uur,uren=3600 day,days,dag,dagen=86400 night,nights,nacht,nachten=86400 week,weeks,weken=604800');
// Months have their own dimension, because a date plus a month follows the calendar.
define('month', 'month,months,maand,maanden=1 quarter,quarters,kwartaal,kwartalen=3 year,years,jaar,jaren=12');
define('energy', 'Wh=.001 kWh=1 MWh=1000');
define('data', 'B=1 kB,KB=1000 MB=1000000 GB=1000000000 TB=1000000000000');

/** Prices are often per one of these, so €90 * 2 nights is an amount of money too. */
export const PERIODS = new Set(['night', 'day', 'week', 'month', 'quarter', 'year']);

/** For amounts such as €50/week * 2 months, a month is a twelfth of 365 days. */
export const SECONDS_PER_MONTH = (365 * 86400) / 12;

export const CURRENCIES = new Set(['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'SEK', 'DKK', 'NOK', 'PLN']);
const CURRENCY_WORDS: Record<string, string[]> = { EUR: ['euro', 'euros'], USD: ['dollar', 'dollars'] };
for (const code of CURRENCIES) define(code, `${[code, code.toLowerCase(), ...CURRENCY_WORDS[code] ?? []].join()}=1`);

export const CURRENCY_SYMBOLS = new Map([['€', 'EUR'], ['$', 'USD'], ['£', 'GBP']]);
