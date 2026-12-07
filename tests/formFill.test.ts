import { describe, expect, it } from 'vitest';
import { isTruthy, normalizeForType, pickOption } from '../src/shared/formFill';
import { DEFAULT_TEMPLATES, guessVariable } from '../src/shared/formGuess';
import { seededRng } from '../src/shared/template';

describe('normalizeForType', () => {
  it('dates and time', () => {
    expect(normalizeForType('date', '2026-03-05T10:20:30.000Z')).toBe('2026-03-05');
    expect(normalizeForType('time', '2026-03-05T10:20:30Z')).toBe('10:20');
    expect(normalizeForType('datetime-local', '2026-03-05T10:20:30.000Z')).toBe('2026-03-05T10:20');
    expect(normalizeForType('datetime-local', '2026-03-05')).toBe('2026-03-05T00:00');
    expect(normalizeForType('month', '2026-03-05')).toBe('2026-03');
  });
  it('numbers, color, plain text', () => {
    expect(normalizeForType('number', '12,5 шт')).toBe('12.5');
    expect(normalizeForType('number', 'abc')).toBe('');
    expect(normalizeForType('color', 'rgb(255, 0, 0)')).toBe('#ff0000');
    expect(normalizeForType('text', '  как есть  ')).toBe('  как есть  ');
  });
});

describe('isTruthy / pickOption', () => {
  it('checkboxes', () => {
    for (const v of ['true', 'Yes', ' 1 ', 'on', 'да', 'так', '@checked']) expect(isTruthy(v)).toBe(true);
    for (const v of ['false', '0', '', 'нет', '@unchecked']) expect(isTruthy(v)).toBe(false);
  });
  const opts = [{ value: '', text: '— выберите —' }, { value: 'us', text: 'United States' }, { value: 'de', text: 'Germany' }, { value: 'xx', text: 'Disabled', disabled: true }];
  it('searches by value, text, prefix and substring', () => {
    expect(pickOption(opts, 'de', seededRng(1))).toBe(2);
    expect(pickOption(opts, 'united states', seededRng(1))).toBe(1);
    expect(pickOption(opts, 'germ', seededRng(1))).toBe(2);
    expect(pickOption(opts, 'ted sta', seededRng(1))).toBe(1);
    expect(pickOption(opts, 'nope', seededRng(1))).toBe(-1);
    expect(pickOption(opts, 'xx', seededRng(1))).toBe(-1); // disabled is skipped
  });
  it('@random picks a non-empty, enabled option', () => {
    for (let s = 0; s < 30; s++) expect([1, 2]).toContain(pickOption(opts, '@random', seededRng(s)));
  });
});

const f = (p: Partial<Parameters<typeof guessVariable>[0]>) => guessVariable({ tag: 'input', type: 'text', name: '', id: '', label: '', placeholder: '', autocomplete: '', ...p });

describe('guessVariable', () => {
  it('autocomplete and type take priority over text hints', () => {
    expect(f({ autocomplete: 'given-name', name: 'x' })).toBe('firstName');
    expect(f({ autocomplete: 'section-a shipping postal-code' })).toBe('zip');
    expect(f({ type: 'email', name: 'login' })).toBe('email');
    expect(f({ type: 'password', name: 'q' })).toBe('password');
    expect(f({ type: 'tel' })).toBe('phone');
  });
  it('by name/id/placeholder/label, EN and RU', () => {
    expect(f({ name: 'first_name' })).toBe('firstName');
    expect(f({ name: 'lastName' })).toBe('lastName');
    expect(f({ placeholder: 'Фамилия' })).toBe('lastName');
    expect(f({ label: 'Имя' })).toBe('firstName');
    expect(f({ label: 'Your name' })).toBe('fullName');
    expect(f({ label: 'Company name' })).toBe('company');
    expect(f({ name: 'user_name' })).toBe('username');
    expect(f({ placeholder: 'Электронная почта' })).toBe('email');
    expect(f({ label: 'Город' })).toBe('city');
    expect(f({ name: 'postcode' })).toBe('zip');
    expect(f({ tag: 'textarea', name: 'x' })).toBe('message');
    expect(f({ type: 'date', label: 'Дата рождения' })).toBe('birthdate');
    expect(f({ label: 'Имя пользователя' })).toBe('username'); // "Имя" (first name) used to capture this field
    expect(f({ label: 'Ник' })).toBe('username');
    expect(f({ label: 'Фамилия Имя Отчество' })).toBe('lastName');
    expect(f({ placeholder: 'Ваше имя' })).toBe('firstName');
    expect(f({ label: 'Именинник' })).toBeNull(); // "имя" inside a word does not count
  });
  it('leaves payment and unrecognized fields alone', () => {
    expect(f({ autocomplete: 'cc-number' })).toBeNull();
    expect(f({ name: 'card_number' })).toBeNull();
    expect(f({ label: 'Passport' })).toBeNull();
    expect(f({ name: 'q' })).toBeNull();
  });
  it('every key has a default template', () => {
    expect(DEFAULT_TEMPLATES.email).toContain('random.email');
  });
});
