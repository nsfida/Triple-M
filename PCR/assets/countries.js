/* =====================================================================
   PRS · Customers Base — countries (customers/countries.js)
   Every country / territory: ISO 3166-1 alpha-2 code, English name and
   international calling code. Used by the searchable country pickers,
   the phone-number country codes and the Excel import (names written in
   many ways are matched through ALIASES).
   ===================================================================== */
(function (global) {
'use strict';
// [ISO2, name, calling code]
const LIST = [
  ['AF', 'Afghanistan', '93'], ['AX', 'Åland Islands', '358'], ['AL', 'Albania', '355'], ['DZ', 'Algeria', '213'],
  ['AS', 'American Samoa', '1684'], ['AD', 'Andorra', '376'], ['AO', 'Angola', '244'], ['AI', 'Anguilla', '1264'],
  ['AQ', 'Antarctica', '672'], ['AG', 'Antigua and Barbuda', '1268'], ['AR', 'Argentina', '54'], ['AM', 'Armenia', '374'],
  ['AW', 'Aruba', '297'], ['AU', 'Australia', '61'], ['AT', 'Austria', '43'], ['AZ', 'Azerbaijan', '994'],
  ['BS', 'Bahamas', '1242'], ['BH', 'Bahrain', '973'], ['BD', 'Bangladesh', '880'], ['BB', 'Barbados', '1246'],
  ['BY', 'Belarus', '375'], ['BE', 'Belgium', '32'], ['BZ', 'Belize', '501'], ['BJ', 'Benin', '229'],
  ['BM', 'Bermuda', '1441'], ['BT', 'Bhutan', '975'], ['BO', 'Bolivia', '591'], ['BQ', 'Caribbean Netherlands', '599'],
  ['BA', 'Bosnia and Herzegovina', '387'], ['BW', 'Botswana', '267'], ['BV', 'Bouvet Island', '47'], ['BR', 'Brazil', '55'],
  ['IO', 'British Indian Ocean Territory', '246'], ['VG', 'British Virgin Islands', '1284'], ['BN', 'Brunei', '673'], ['BG', 'Bulgaria', '359'],
  ['BF', 'Burkina Faso', '226'], ['BI', 'Burundi', '257'], ['CV', 'Cabo Verde', '238'], ['KH', 'Cambodia', '855'],
  ['CM', 'Cameroon', '237'], ['CA', 'Canada', '1'], ['KY', 'Cayman Islands', '1345'], ['CF', 'Central African Republic', '236'],
  ['TD', 'Chad', '235'], ['CL', 'Chile', '56'], ['CN', 'China', '86'], ['CX', 'Christmas Island', '61'],
  ['CC', 'Cocos (Keeling) Islands', '61'], ['CO', 'Colombia', '57'], ['KM', 'Comoros', '269'], ['CG', 'Congo', '242'],
  ['CD', 'Congo (DR)', '243'], ['CK', 'Cook Islands', '682'], ['CR', 'Costa Rica', '506'], ['CI', "Côte d'Ivoire", '225'],
  ['HR', 'Croatia', '385'], ['CU', 'Cuba', '53'], ['CW', 'Curaçao', '599'], ['CY', 'Cyprus', '357'],
  ['CZ', 'Czechia', '420'], ['DK', 'Denmark', '45'], ['DJ', 'Djibouti', '253'], ['DM', 'Dominica', '1767'],
  ['DO', 'Dominican Republic', '1809'], ['EC', 'Ecuador', '593'], ['EG', 'Egypt', '20'], ['SV', 'El Salvador', '503'],
  ['GQ', 'Equatorial Guinea', '240'], ['ER', 'Eritrea', '291'], ['EE', 'Estonia', '372'], ['SZ', 'Eswatini', '268'],
  ['ET', 'Ethiopia', '251'], ['FK', 'Falkland Islands', '500'], ['FO', 'Faroe Islands', '298'], ['FJ', 'Fiji', '679'],
  ['FI', 'Finland', '358'], ['FR', 'France', '33'], ['GF', 'French Guiana', '594'], ['PF', 'French Polynesia', '689'],
  ['TF', 'French Southern Territories', '262'], ['GA', 'Gabon', '241'], ['GM', 'Gambia', '220'], ['GE', 'Georgia', '995'],
  ['DE', 'Germany', '49'], ['GH', 'Ghana', '233'], ['GI', 'Gibraltar', '350'], ['GR', 'Greece', '30'],
  ['GL', 'Greenland', '299'], ['GD', 'Grenada', '1473'], ['GP', 'Guadeloupe', '590'], ['GU', 'Guam', '1671'],
  ['GT', 'Guatemala', '502'], ['GG', 'Guernsey', '44'], ['GN', 'Guinea', '224'], ['GW', 'Guinea-Bissau', '245'],
  ['GY', 'Guyana', '592'], ['HT', 'Haiti', '509'], ['HM', 'Heard and McDonald Islands', '672'], ['VA', 'Vatican City', '379'],
  ['HN', 'Honduras', '504'], ['HK', 'Hong Kong', '852'], ['HU', 'Hungary', '36'], ['IS', 'Iceland', '354'],
  ['IN', 'India', '91'], ['ID', 'Indonesia', '62'], ['IR', 'Iran', '98'], ['IQ', 'Iraq', '964'],
  ['IE', 'Ireland', '353'], ['IM', 'Isle of Man', '44'], ['IL', 'Israel', '972'], ['IT', 'Italy', '39'],
  ['JM', 'Jamaica', '1876'], ['JP', 'Japan', '81'], ['JE', 'Jersey', '44'], ['JO', 'Jordan', '962'],
  ['KZ', 'Kazakhstan', '7'], ['KE', 'Kenya', '254'], ['KI', 'Kiribati', '686'], ['KP', 'North Korea', '850'],
  ['KR', 'South Korea', '82'], ['XK', 'Kosovo', '383'], ['KW', 'Kuwait', '965'], ['KG', 'Kyrgyzstan', '996'],
  ['LA', 'Laos', '856'], ['LV', 'Latvia', '371'], ['LB', 'Lebanon', '961'], ['LS', 'Lesotho', '266'],
  ['LR', 'Liberia', '231'], ['LY', 'Libya', '218'], ['LI', 'Liechtenstein', '423'], ['LT', 'Lithuania', '370'],
  ['LU', 'Luxembourg', '352'], ['MO', 'Macao', '853'], ['MG', 'Madagascar', '261'], ['MW', 'Malawi', '265'],
  ['MY', 'Malaysia', '60'], ['MV', 'Maldives', '960'], ['ML', 'Mali', '223'], ['MT', 'Malta', '356'],
  ['MH', 'Marshall Islands', '692'], ['MQ', 'Martinique', '596'], ['MR', 'Mauritania', '222'], ['MU', 'Mauritius', '230'],
  ['YT', 'Mayotte', '262'], ['MX', 'Mexico', '52'], ['FM', 'Micronesia', '691'], ['MD', 'Moldova', '373'],
  ['MC', 'Monaco', '377'], ['MN', 'Mongolia', '976'], ['ME', 'Montenegro', '382'], ['MS', 'Montserrat', '1664'],
  ['MA', 'Morocco', '212'], ['MZ', 'Mozambique', '258'], ['MM', 'Myanmar', '95'], ['NA', 'Namibia', '264'],
  ['NR', 'Nauru', '674'], ['NP', 'Nepal', '977'], ['NL', 'Netherlands', '31'], ['NC', 'New Caledonia', '687'],
  ['NZ', 'New Zealand', '64'], ['NI', 'Nicaragua', '505'], ['NE', 'Niger', '227'], ['NG', 'Nigeria', '234'],
  ['NU', 'Niue', '683'], ['NF', 'Norfolk Island', '672'], ['MK', 'North Macedonia', '389'], ['MP', 'Northern Mariana Islands', '1670'],
  ['NO', 'Norway', '47'], ['OM', 'Oman', '968'], ['PK', 'Pakistan', '92'], ['PW', 'Palau', '680'],
  ['PS', 'Palestine', '970'], ['PA', 'Panama', '507'], ['PG', 'Papua New Guinea', '675'], ['PY', 'Paraguay', '595'],
  ['PE', 'Peru', '51'], ['PH', 'Philippines', '63'], ['PN', 'Pitcairn Islands', '64'], ['PL', 'Poland', '48'],
  ['PT', 'Portugal', '351'], ['PR', 'Puerto Rico', '1787'], ['QA', 'Qatar', '974'], ['RE', 'Réunion', '262'],
  ['RO', 'Romania', '40'], ['RU', 'Russia', '7'], ['RW', 'Rwanda', '250'], ['BL', 'Saint Barthélemy', '590'],
  ['SH', 'Saint Helena', '290'], ['KN', 'Saint Kitts and Nevis', '1869'], ['LC', 'Saint Lucia', '1758'], ['MF', 'Saint Martin', '590'],
  ['PM', 'Saint Pierre and Miquelon', '508'], ['VC', 'Saint Vincent and the Grenadines', '1784'], ['WS', 'Samoa', '685'], ['SM', 'San Marino', '378'],
  ['ST', 'São Tomé and Príncipe', '239'], ['SA', 'Saudi Arabia', '966'], ['SN', 'Senegal', '221'], ['RS', 'Serbia', '381'],
  ['SC', 'Seychelles', '248'], ['SL', 'Sierra Leone', '232'], ['SG', 'Singapore', '65'], ['SX', 'Sint Maarten', '1721'],
  ['SK', 'Slovakia', '421'], ['SI', 'Slovenia', '386'], ['SB', 'Solomon Islands', '677'], ['SO', 'Somalia', '252'],
  ['ZA', 'South Africa', '27'], ['GS', 'South Georgia', '500'], ['SS', 'South Sudan', '211'], ['ES', 'Spain', '34'],
  ['LK', 'Sri Lanka', '94'], ['SD', 'Sudan', '249'], ['SR', 'Suriname', '597'], ['SJ', 'Svalbard and Jan Mayen', '47'],
  ['SE', 'Sweden', '46'], ['CH', 'Switzerland', '41'], ['SY', 'Syria', '963'], ['TW', 'Taiwan', '886'],
  ['TJ', 'Tajikistan', '992'], ['TZ', 'Tanzania', '255'], ['TH', 'Thailand', '66'], ['TL', 'Timor-Leste', '670'],
  ['TG', 'Togo', '228'], ['TK', 'Tokelau', '690'], ['TO', 'Tonga', '676'], ['TT', 'Trinidad and Tobago', '1868'],
  ['TN', 'Tunisia', '216'], ['TR', 'Türkiye', '90'], ['TM', 'Turkmenistan', '993'], ['TC', 'Turks and Caicos Islands', '1649'],
  ['TV', 'Tuvalu', '688'], ['UG', 'Uganda', '256'], ['UA', 'Ukraine', '380'], ['AE', 'United Arab Emirates', '971'],
  ['GB', 'United Kingdom', '44'], ['US', 'United States', '1'], ['UM', 'U.S. Outlying Islands', '1'], ['VI', 'U.S. Virgin Islands', '1340'],
  ['UY', 'Uruguay', '598'], ['UZ', 'Uzbekistan', '998'], ['VU', 'Vanuatu', '678'], ['VE', 'Venezuela', '58'],
  ['VN', 'Vietnam', '84'], ['WF', 'Wallis and Futuna', '681'], ['EH', 'Western Sahara', '212'], ['YE', 'Yemen', '967'],
  ['ZM', 'Zambia', '260'], ['ZW', 'Zimbabwe', '263']
];
// Other ways a country is written (lower case, letters only) → ISO2
const ALIASES = {
  uae: 'AE', emirates: 'AE', unitedarabemirate: 'AE', unitedarabemirates: 'AE', dubai: 'AE', dubia: 'AE', abudhabi: 'AE', sharjah: 'AE', ajman: 'AE', rak: 'AE', rasalkhaimah: 'AE', fujairah: 'AE', ummalquwain: 'AE', alain: 'AE', emarati: 'AE', emirati: 'AE',
  uk: 'GB', gb: 'GB', greatbritain: 'GB', britain: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', northernireland: 'GB', british: 'GB', unitedkingdomofgreatbritainandnorthernireland: 'GB',
  usa: 'US', us: 'US', unitedstatesofamerica: 'US', america: 'US', american: 'US',
  russianfederation: 'RU', russian: 'RU', ksa: 'SA', saudi: 'SA', kingdomofsaudiarabia: 'SA', saudiarabian: 'SA',
  phillipines: 'PH', phillippines: 'PH', philipines: 'PH', filipino: 'PH', philippine: 'PH',
  korea: 'KR', southkorea: 'KR', republicofkorea: 'KR', korearepublicof: 'KR', northkorea: 'KP',
  turkey: 'TR', turkiye: 'TR', turkish: 'TR', czechrepublic: 'CZ', czech: 'CZ', holland: 'NL', thenetherlands: 'NL', dutch: 'NL',
  iranislamicrepublicof: 'IR', syrianarabrepublic: 'SY', vietnamese: 'VN', vietnam: 'VN', laopdr: 'LA', burma: 'MM',
  ivorycoast: 'CI', cotedivoire: 'CI', capeverde: 'CV', swaziland: 'SZ', macedonia: 'MK', drc: 'CD', democraticrepublicofthecongo: 'CD', congodr: 'CD', republicofthecongo: 'CG',
  palestinianterritory: 'PS', palestinian: 'PS', hongkongsar: 'HK', macau: 'MO', taiwanprovinceofchina: 'TW', vaticancity: 'VA', holysee: 'VA',
  indian: 'IN', pakistani: 'PK', egyptian: 'EG', lebanese: 'LB', jordanian: 'JO', french: 'FR', german: 'DE', italian: 'IT', spanish: 'ES', chinese: 'CN',
  canadian: 'CA', australian: 'AU', irish: 'IE', swiss: 'CH', belgian: 'BE', swedish: 'SE', norwegian: 'NO', danish: 'DK', finnish: 'FI', polish: 'PL',
  ukrainian: 'UA', kazakh: 'KZ', uzbek: 'UZ', nigerian: 'NG', kenyan: 'KE', southafrican: 'ZA', moroccan: 'MA', tunisian: 'TN', algerian: 'DZ', sudanese: 'SD',
  syrian: 'SY', iraqi: 'IQ', iranian: 'IR', afghan: 'AF', bangladeshi: 'BD', srilankan: 'LK', nepali: 'NP', nepalese: 'NP', omani: 'OM', qatari: 'QA', kuwaiti: 'KW', bahraini: 'BH', yemeni: 'YE',
  japanese: 'JP', brazilian: 'BR', mexican: 'MX', argentinian: 'AR', argentine: 'AR', greek: 'GR', portuguese: 'PT', romanian: 'RO', bulgarian: 'BG', hungarian: 'HU', austrian: 'AT',
  newzealander: 'NZ', singaporean: 'SG', malaysian: 'MY', indonesian: 'ID', thai: 'TH', israeli: 'IL', armenian: 'AM', georgian: 'GE', azerbaijani: 'AZ', belarusian: 'BY', serbian: 'RS', croatian: 'HR',
  myanmarburma: 'MM', yugoslavia: 'RS', dxb: 'AE', auh: 'AE', aus: 'AU', rsa: 'ZA', riyadh: 'SA', jeddah: 'SA', doha: 'QA', muscat: 'OM', cairo: 'EG', beirut: 'LB', amman: 'JO', karachi: 'PK', lahore: 'PK', islamabad: 'PK', mumbai: 'IN', delhi: 'IN', newdelhi: 'IN', london: 'GB', paris: 'FR', moscow: 'RU', bucuresti: 'RO', bucharest: 'RO', vilnius: 'LT', libanaise: 'LB', brasil: 'BR', nederland: 'NL', nederlands: 'NL', pilipinas: 'PH', unitedstatesminoroutlyingislands: 'UM',
  bosnia: 'BA', trinidad: 'TT', stkitts: 'KN', stlucia: 'LC', stvincent: 'VC', saintkitts: 'KN', bahamasthe: 'BS', gambiathe: 'GM', bolivia: 'BO', venezuela: 'VE', tanzania: 'TZ', moldova: 'MD'
};
const key = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const BY = new Map(LIST.map(([c, n, d]) => [c, { code: c, name: n, dial: d }]));
const NAME = new Map(LIST.map(([c, n]) => [key(n), c]));
// calling codes, longest first (for reading a phone number that starts with its country code)
const CANDIDATES = [...NAME.entries(), ...Object.entries(ALIASES).filter(([a]) => a.length >= 4)];
const FUZZY = new Map();
// Damerau–Levenshtein distance (stops early above max)
function dist(a, b, max) {
  const m = a.length, n = b.length; const d = [];
  for (let i = 0; i <= m; i++) { d[i] = [i]; }
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    let rowMin = 99;
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return 99;
  }
  return d[m][n];
}
const DIALS = [...new Set(LIST.map(x => x[2]))].sort((a, b) => b.length - a.length);
const DIAL_MAIN = { 1: 'US', 7: 'RU', 44: 'GB', 61: 'AU', 39: 'IT', 47: 'NO', 262: 'RE', 590: 'GP', 599: 'CW', 358: 'FI', 212: 'MA', 672: 'NF', 500: 'FK', 64: 'NZ' };

const Countries = {
  list: LIST.map(([code, name, dial]) => ({ code, name, dial })).sort((a, b) => a.name.localeCompare(b.name)),
  get: code => BY.get(String(code || '').toUpperCase()) || null,
  name: code => { const c = BY.get(String(code || '').toUpperCase()); return c ? c.name : (code || ''); },
  /** "United Kingdom", "UK", "uae", "Phillipines", "DUBIA " → ISO2 (or null) */
  find(text) {
    const raw = String(text || '').trim();
    if (!raw) return null;
    if (/^[A-Za-z]{2}$/.test(raw) && BY.has(raw.toUpperCase())) return raw.toUpperCase() === 'UK' ? 'GB' : raw.toUpperCase();
    const k = key(raw);
    if (!k) return null;
    const direct = NAME.get(k) || ALIASES[k] || NAME.get(k.replace(/^the/, ''));
    if (direct) return direct;
    const k2 = k.replace(/^(the|republicof|kingdomof|stateof|federalrepublicof|islamicrepublicof|sultanateof)/, '');
    if (NAME.get(k2) || ALIASES[k2]) return NAME.get(k2) || ALIASES[k2];
    return Countries.fuzzy(k2);
  },
  /** spelling mistakes ("PAKISTHAN", "SWITZERALND", "EYGPT") → closest country, only when clearly the closest */
  fuzzy(k) {
    if (!k || k.length < 4) return null;
    if (FUZZY.has(k)) return FUZZY.get(k);
    const max = k.length <= 5 ? 1 : k.length <= 9 ? 2 : 3;
    let best = null, bestD = 99, second = 99;
    for (const [name, code] of CANDIDATES) {
      if (Math.abs(name.length - k.length) > max) continue;
      const d = dist(k, name, max);
      if (d < bestD) { second = bestD; bestD = d; best = code; } else if (d < second && code !== best) second = d;
    }
    const r = bestD <= max && second > bestD ? best : null;
    FUZZY.set(k, r);
    return r;
  },
  /** country of a calling code ("971" → AE) */
  byDial(dial) {
    const d = String(dial || '').replace(/\D/g, '');
    if (!d) return null;
    if (DIAL_MAIN[d]) return BY.get(DIAL_MAIN[d]);
    const c = LIST.find(x => x[2] === d);
    return c ? BY.get(c[0]) : null;
  },
  /** split "971501234567" into { cc: '971', no: '501234567' } using the known calling codes */
  splitDial(digits) {
    const d = String(digits || '').replace(/\D/g, '');
    for (const cc of DIALS) if (d.startsWith(cc) && d.length - cc.length >= 5) return { cc, no: d.slice(cc.length) };
    return null;
  }
};
global.PCRCountries = Countries;
})(window);
