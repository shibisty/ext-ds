import type { FieldInfo } from './types';

export type GuessKey =
  | 'email' | 'firstName' | 'lastName' | 'fullName' | 'username' | 'password' | 'phone' | 'company' | 'address'
  | 'city' | 'state' | 'zip' | 'country' | 'website' | 'birthdate' | 'date' | 'message' | 'age';

/** What to substitute when the profile has no variable with this name. */
export const DEFAULT_TEMPLATES: Record<GuessKey, string> = {
  email: '{{random.email}}', firstName: '{{random.firstName}}', lastName: '{{random.lastName}}', fullName: '{{random.fullName}}',
  username: '{{random.username}}', password: '{{random.password}}', phone: '{{random.phone}}', company: '{{random.company}}',
  address: '{{random.street}}', city: '{{random.city}}', state: 'CA', zip: '{{random.zip}}', country: '{{random.country}}',
  website: '{{random.url}}', birthdate: '{{random.date(1970,2005)}}', date: '{{today}}', message: '{{random.sentence}}', age: '{{random.int(18,65)}}',
};

const AUTOCOMPLETE: Record<string, GuessKey> = {
  'given-name': 'firstName', 'family-name': 'lastName', name: 'fullName', email: 'email', tel: 'phone', 'tel-national': 'phone',
  username: 'username', 'new-password': 'password', 'current-password': 'password', organization: 'company',
  'street-address': 'address', 'address-line1': 'address', 'address-level2': 'city', 'address-level1': 'state',
  'postal-code': 'zip', country: 'country', 'country-name': 'country', bday: 'birthdate', url: 'website',
};

/**
 * Important: `\b` in JavaScript does not understand Cyrillic (a word boundary is [A-Za-z0-9_] only),
 * so Russian words use explicit lookaround boundaries with the `u` flag.
 * Order matters: more specific rules go first (email before name, company before name, lastName before firstName). */
const RULES: Array<[RegExp, GuessKey]> = [
  [/e-?mail|почт|имейл|емейл/, 'email'],
  [/pass(?!port)|парол/, 'password'],
  [/user.?name|login|логин|nick|имя\s+пользовател|(?<![\p{L}\p{N}_])ник(?![\p{L}\p{N}_])/u, 'username'],
  [/company|organi[sz]ation|employer|компан|организац|фирма/, 'company'],
  [/last.?name|surname|family|lname|фамил/, 'lastName'],
  [/first.?name|given.?name|fname|(?<![\p{L}\p{N}_])имя(?![\p{L}\p{N}_])/u, 'firstName'],
  [/full.?name|your.?name|\bfio\b|фио|полное.?имя|^name$|\bname\b/, 'fullName'],
  [/phone|\btel\b|mobile|телефон|мобильн/, 'phone'],
  [/zip|postal|post.?code|индекс/, 'zip'],
  [/city|town|город/, 'city'],
  [/state|province|region|област|регион/, 'state'],
  [/country|стран/, 'country'],
  [/address|street|адрес|улиц/, 'address'],
  [/website|homepage|\burl\b|сайт/, 'website'],
  [/birth|bday|\bdob\b|рожд/, 'birthdate'],
  [/message|comment|описан|сообщ|комментар|about|обо мне/, 'message'],
  [/\bage\b|возраст/, 'age'],
];

type GuessInput = Pick<FieldInfo, 'tag' | 'type' | 'name' | 'id' | 'label' | 'placeholder' | 'autocomplete'>;

/** Detects what data a field expects (null: not sure, leave it alone). */
export function guessVariable(f: GuessInput): GuessKey | null {
  const ac = f.autocomplete.trim().toLowerCase().split(/\s+/).pop() ?? '';
  if (ac.startsWith('cc-')) return null; // payment data is never filled
  if (AUTOCOMPLETE[ac]) return AUTOCOMPLETE[ac];

  const hint = [f.name, f.id, f.placeholder, f.label].join(' ').toLowerCase();
  if (/card|cvv|cvc|iban|\bssn\b|карт/.test(hint)) return null;

  if (f.type === 'email') return 'email';
  if (f.type === 'tel') return 'phone';
  if (f.type === 'password') return 'password';
  if (f.type === 'url') return 'website';
  if (f.type === 'date') return /birth|bday|\bdob\b|рожд/.test(hint) ? 'birthdate' : 'date';

  for (const [re, key] of RULES) if (re.test(hint)) return key;
  if (f.tag === 'textarea') return 'message';
  return null;
}
