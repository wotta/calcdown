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
define('time', 'ms=.001 s,sec,second,seconds=1 min,minute,minutes=60 h,hour,hours=3600 day,days=86400 week,weeks=604800');
// Months have no fixed length in days, so only dates can absorb them.
define('month', 'month,months=1 year,years=12');
define('data', 'B=1 KB=1000 MB=1000000 GB=1000000000 TB=1000000000000');

export const CURRENCIES = new Map([['EUR', '€'], ['USD', '$'], ['GBP', '£'], ['CHF', 'CHF '], ['JPY', 'JPY '], ['SEK', 'SEK '], ['DKK', 'DKK '], ['NOK', 'NOK '], ['PLN', 'PLN ']]);
for (const code of CURRENCIES.keys()) define(code, `${code}=1`);

export const CURRENCY_SYMBOLS = new Map([['€', 'EUR'], ['$', 'USD'], ['£', 'GBP']]);
