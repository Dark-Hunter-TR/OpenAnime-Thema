/**
 * Open-Meteo coğrafi kodlama aramasında kullanılan ülke listesi.
 *
 * Kodlar ISO 3166-1 alpha-2; adlar `Intl.DisplayNames` ile Türkçe üretiliyor.
 * `XK` Kosova için kullanılan kullanıcı tanımlı koddur ve GeoNames verisinde
 * karşılığı olduğu için listede tutuluyor.
 */

const ISO_COUNTRY_CODES = `
AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ
BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR
CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU
ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ
LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ
MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF
PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI
SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR
TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW XK
`.split(/\s+/).filter(Boolean);

export interface CountryOption {
	code: string;
	name: string;
}

let regionNames: Intl.DisplayNames | null = null;

export function countryNameForCode(code: string): string {
	const normalized = code.trim().toUpperCase();
	if (!normalized) return "";
	try {
		regionNames ??= new Intl.DisplayNames(["tr"], { type: "region", fallback: "code" });
		return regionNames.of(normalized) ?? normalized;
	} catch {
		return normalized;
	}
}

export const COUNTRIES: CountryOption[] = ISO_COUNTRY_CODES.map((code) => ({
	code,
	name: countryNameForCode(code)
})).sort((a, b) => a.name.localeCompare(b.name, "tr"));
