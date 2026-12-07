// Some browsers still report old IANA names (for example "Asia/Calcutta"). They work the same, but
// creators look for today's name, so the coaching editor shows the current one instead.

const LEGACY_TIME_ZONES: Record<string, string> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Godthab": "America/Nuuk",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Mendoza": "America/Argentina/Mendoza",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};

/** Today's name for a time zone ("Asia/Calcutta" becomes "Asia/Kolkata"); other names unchanged. */
export function canonicalTimeZone(zone: string): string {
  return LEGACY_TIME_ZONES[zone] ?? zone;
}

/** Today's names only, without duplicates, in the order given. */
export function canonicalTimeZones(zones: readonly string[]): string[] {
  return [...new Set(zones.map(canonicalTimeZone))];
}
