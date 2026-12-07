/** Dependency-free test data generators. rng is a [0,1) function: tests pass a deterministic one. `doc` is an English i18n key (the UI shows t(doc)). */
export type Rng = () => number;

const EN_FIRST = ['James', 'Mary', 'John', 'Patricia', 'Robert', 'Jennifer', 'Michael', 'Linda', 'William', 'Elizabeth', 'David', 'Susan'];
const EN_LAST = ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez', 'Wilson', 'Anderson'];
const RU_MALE = ['Иван', 'Алексей', 'Дмитрий', 'Сергей', 'Андрей', 'Михаил', 'Николай', 'Павел'];
const RU_FEMALE = ['Мария', 'Анна', 'Елена', 'Ольга', 'Наталья', 'Татьяна', 'Ирина', 'Екатерина'];
const RU_LAST = ['Иванов', 'Петров', 'Сидоров', 'Смирнов', 'Кузнецов', 'Попов', 'Васильев', 'Новиков', 'Морозов', 'Волков'];
const DOMAINS = ['example.com', 'example.org', 'test.dev', 'mail.test'];
const COMPANY_A = ['Acme', 'Globex', 'Initech', 'Umbrella', 'Hooli', 'Stark', 'Wayne', 'Wonka'];
const COMPANY_B = ['Inc', 'LLC', 'Ltd', 'Group', 'Labs', 'Systems'];
const CITIES = ['New York', 'London', 'Berlin', 'Paris', 'Tokyo', 'Toronto', 'Sydney', 'Madrid'];
const CITIES_RU = ['Москва', 'Санкт-Петербург', 'Казань', 'Новосибирск', 'Одесса', 'Киев', 'Минск', 'Екатеринбург'];
const COUNTRIES = ['United States', 'United Kingdom', 'Germany', 'France', 'Japan', 'Canada', 'Australia', 'Spain'];
const COUNTRIES_RU = ['Россия', 'Украина', 'Беларусь', 'Казахстан', 'Германия', 'Польша', 'Грузия', 'Армения'];
const STREETS = ['Main', 'Oak', 'Maple', 'Cedar', 'Pine', 'Elm', 'Washington', 'Lake'];
const STREETS_RU = ['Ленина', 'Мира', 'Центральная', 'Садовая', 'Школьная', 'Пушкина', 'Советская', 'Гагарина'];
const WORDS = ['lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing', 'elit', 'sed', 'do', 'eiusmod', 'tempor', 'incididunt', 'labore', 'magna', 'aliqua', 'enim', 'minim', 'veniam', 'nostrud'];

const pick = <T,>(rng: Rng, a: readonly T[]): T => a[Math.floor(rng() * a.length)];
const int = (rng: Rng, min: number, max: number) => Math.floor(rng() * (max - min + 1)) + min;
const pad = (n: number, l = 2) => String(n).padStart(l, '0');
const isRu = (a: string[]) => a[0]?.toLowerCase() === 'ru';
const num = (s: string | undefined, d: number) => { const n = parseFloat(s ?? ''); return Number.isFinite(n) ? n : d; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function ruPerson(rng: Rng) {
  const female = rng() < 0.5;
  const first = pick(rng, female ? RU_FEMALE : RU_MALE);
  const base = pick(rng, RU_LAST);
  return { first, last: female ? `${base}а` : base };
}

const isoDate = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

interface Gen { doc: string; example: string; run: (rng: Rng, args: string[], raw: string, now: Date) => string }

export const GENERATORS: Record<string, Gen> = {
  'random.firstName': { doc: 'First name (en by default, ru for a Russian one)', example: '{{random.firstName}}', run: (r, a) => (isRu(a) ? pick(r, [...RU_MALE, ...RU_FEMALE]) : pick(r, EN_FIRST)) },
  'random.lastName': { doc: 'Last name', example: '{{random.lastName(ru)}}', run: (r, a) => (isRu(a) ? pick(r, RU_LAST) : pick(r, EN_LAST)) },
  'random.fullName': { doc: 'First and last name (for ru: matching in gender)', example: '{{random.fullName(ru)}}', run: (r, a) => { if (isRu(a)) { const p = ruPerson(r); return `${p.first} ${p.last}`; } return `${pick(r, EN_FIRST)} ${pick(r, EN_LAST)}`; } },
  'random.email': { doc: 'E-mail on a test domain', example: '{{random.email}}', run: (r) => `${pick(r, EN_FIRST).toLowerCase()}.${pick(r, EN_LAST).toLowerCase()}${int(r, 1, 99)}@${pick(r, DOMAINS)}` },
  'random.username': { doc: 'Login', example: '{{random.username}}', run: (r) => `${pick(r, EN_FIRST).toLowerCase()}_${pick(r, EN_LAST).toLowerCase()}${int(r, 1, 999)}` },
  'random.phone': { doc: 'Phone (ru: +7 9xx…)', example: '{{random.phone(ru)}}', run: (r, a) => (isRu(a) ? `+7 9${int(r, 10, 99)} ${int(r, 100, 999)}-${pad(int(r, 0, 99))}-${pad(int(r, 0, 99))}` : `+1 555 ${int(r, 100, 999)} ${int(r, 1000, 9999)}`) },
  'random.company': { doc: 'Company name', example: '{{random.company}}', run: (r) => `${pick(r, COMPANY_A)} ${pick(r, COMPANY_B)}` },
  'random.city': { doc: 'City', example: '{{random.city(ru)}}', run: (r, a) => pick(r, isRu(a) ? CITIES_RU : CITIES) },
  'random.country': { doc: 'Country', example: '{{random.country(ru)}}', run: (r, a) => pick(r, isRu(a) ? COUNTRIES_RU : COUNTRIES) },
  'random.street': { doc: 'Address (street and house)', example: '{{random.street}}', run: (r, a) => (isRu(a) ? `ул. ${pick(r, STREETS_RU)}, д. ${int(r, 1, 120)}` : `${int(r, 1, 999)} ${pick(r, STREETS)} St`) },
  'random.zip': { doc: 'Postal code (5 digits; ru: 6)', example: '{{random.zip}}', run: (r, a) => pad(int(r, 0, isRu(a) ? 999999 : 99999), isRu(a) ? 6 : 5) },
  'random.int': { doc: 'Integer: int(min,max)', example: '{{random.int(1,100)}}', run: (r, a) => { const lo = num(a[0], 0); const hi = num(a[1], 100); return String(int(r, Math.min(lo, hi), Math.max(lo, hi))); } },
  'random.float': { doc: 'Decimal: float(min,max,digits)', example: '{{random.float(0,1,2)}}', run: (r, a) => { const lo = num(a[0], 0); const hi = num(a[1], 1); return (lo + r() * (hi - lo)).toFixed(Math.max(0, num(a[2], 2))); } },
  'random.bool': { doc: 'true or false', example: '{{random.bool}}', run: (r) => String(r() < 0.5) },
  'random.pick': { doc: 'Random option: pick(a|b|c)', example: '{{random.pick(red|green|blue)}}', run: (r, _a, raw) => pick(r, raw.split('|').map((s) => s.trim()).filter(Boolean).concat(raw.trim() ? [] : [''])) },
  'random.uuid': { doc: 'UUID v4', example: '{{random.uuid}}', run: (r) => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const v = Math.floor(r() * 16); return (c === 'x' ? v : (v & 0x3) | 0x8).toString(16); }) },
  'random.date': { doc: 'Date YYYY-MM-DD: date(yearFrom,yearTo)', example: '{{random.date(1980,2000)}}', run: (r, a, _raw, now) => { const y1 = num(a[0], 1970); const y2 = num(a[1], now.getUTCFullYear() - 18); return `${int(r, Math.min(y1, y2), Math.max(y1, y2))}-${pad(int(r, 1, 12))}-${pad(int(r, 1, 28))}`; } },
  'random.word': { doc: 'Word', example: '{{random.word}}', run: (r) => pick(r, WORDS) },
  'random.words': { doc: 'N words: words(5)', example: '{{random.words(3)}}', run: (r, a) => Array.from({ length: Math.max(1, num(a[0], 3)) }, () => pick(r, WORDS)).join(' ') },
  'random.sentence': { doc: 'Sentence', example: '{{random.sentence}}', run: (r) => `${cap(Array.from({ length: int(r, 5, 10) }, () => pick(r, WORDS)).join(' '))}.` },
  'random.paragraph': { doc: 'Paragraph of 3–5 sentences', example: '{{random.paragraph}}', run: (r) => Array.from({ length: int(r, 3, 5) }, () => `${cap(Array.from({ length: int(r, 5, 10) }, () => pick(r, WORDS)).join(' '))}.`).join(' ') },
  'random.password': { doc: 'Password: password(length) with upper case, lower case, digits and symbols', example: '{{random.password(14)}}', run: (r, a) => {
    const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%^&*'];
    const len = Math.max(4, num(a[0], 12));
    const chars = sets.map((s) => pick(r, [...s]));
    const all = sets.join('');
    while (chars.length < len) chars.push(pick(r, [...all]));
    for (let i = chars.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [chars[i], chars[j]] = [chars[j], chars[i]]; }
    return chars.join('');
  } },
  'random.url': { doc: 'Website address', example: '{{random.url}}', run: (r) => `https://${pick(r, WORDS)}.${pick(r, DOMAINS)}` },
  now: { doc: 'Current date and time (ISO)', example: '{{now}}', run: (_r, _a, _raw, now) => now.toISOString() },
  today: { doc: 'Today, YYYY-MM-DD', example: '{{today}}', run: (_r, _a, _raw, now) => isoDate(now) },
  timestamp: { doc: 'Unix time in milliseconds', example: '{{timestamp}}', run: (_r, _a, _raw, now) => String(now.getTime()) },
};

/** null: there is no such generator. */
export function runGenerator(name: string, rawArgs: string | undefined, rng: Rng, now = new Date()): string | null {
  const g = GENERATORS[name];
  if (!g) return null;
  const raw = rawArgs ?? '';
  return g.run(rng, raw.split(',').map((s) => s.trim()).filter((s) => s !== ''), raw, now);
}
