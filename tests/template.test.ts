import { describe, expect, it } from 'vitest';
import { GENERATORS, runGenerator } from '../src/shared/generators';
import { createResolver, renderTemplate, seededRng } from '../src/shared/template';

const NOW = new Date('2026-03-05T10:20:30.000Z');
const opts = (vars: Record<string, string> = {}, seed = 1) => ({ vars, rng: seededRng(seed), now: NOW });

describe('template', () => {
  it('substitutes variables, nested variables and filters', () => {
    const r = renderTemplate('{{email}} / {{fullName|upper}}', opts({
      firstName: 'john', lastName: 'smith', fullName: '{{firstName|capitalize}} {{lastName|capitalize}}', email: '{{firstName}}.{{lastName}}@x.io',
    }));
    expect(r.text).toBe('john.smith@x.io / JOHN SMITH');
    expect(r.unresolved).toEqual([]);
  });

  it('a variable is evaluated once per run, generators in the text every time', () => {
    const res = createResolver(opts({ id: '{{random.uuid}}' }));
    expect(res.render('{{id}}')).toBe(res.render('{{id}}'));
    const a = res.render('{{random.int(0,1000000)}}');
    const b = res.render('{{random.int(0,1000000)}}');
    expect(a).not.toBe(b);
  });

  it('unknown names and cycles stay in the text and are reported in unresolved', () => {
    const r = renderTemplate('{{nope}} {{a}}', opts({ a: '{{b}}', b: '{{a}}' }));
    expect(r.text).toBe('{{nope}} {{a}}');
    expect(r.unresolved).toEqual(expect.arrayContaining(['nope']));
    expect(r.unresolved.some((u) => u.includes('cycle'))).toBe(true);
  });

  it('spaces inside braces, arguments and plain text', () => {
    expect(renderTemplate('Привет, {{ today }}!', opts()).text).toBe('Привет, 2026-03-05!');
    expect(renderTemplate('{{random.pick(a|b|c)}}', opts()).text).toMatch(/^[abc]$/);
    expect(renderTemplate('без токенов', opts()).text).toBe('без токенов');
  });

  it('seededRng is deterministic', () => {
    expect(renderTemplate('{{random.email}}', opts({}, 7)).text).toBe(renderTemplate('{{random.email}}', opts({}, 7)).text);
    expect(renderTemplate('{{random.email}}', opts({}, 7)).text).not.toBe(renderTemplate('{{random.email}}', opts({}, 8)).text);
  });
});

describe('generators', () => {
  const rng = seededRng(42);
  const gen = (n: string, a?: string) => runGenerator(n, a, rng, NOW)!;
  it('value formats', () => {
    expect(gen('random.email')).toMatch(/^[a-z]+\.[a-z]+\d+@[\w.]+$/);
    expect(gen('random.uuid')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(gen('random.phone', 'ru')).toMatch(/^\+7 9\d\d \d{3}-\d\d-\d\d$/);
    expect(gen('random.zip')).toMatch(/^\d{5}$/);
    expect(gen('random.date', '1990,1991')).toMatch(/^199[01]-\d\d-\d\d$/);
    expect(gen('today')).toBe('2026-03-05');
    expect(gen('timestamp')).toBe(String(NOW.getTime()));
  });
  it('int respects the bounds, swapped ones included', () => {
    for (let i = 0; i < 50; i++) {
      const n = Number(gen('random.int', '10,5'));
      expect(n).toBeGreaterThanOrEqual(5);
      expect(n).toBeLessThanOrEqual(10);
    }
  });
  it('a password of the requested length with every character class', () => {
    const p = gen('random.password', '16');
    expect(p).toHaveLength(16);
    expect(p).toMatch(/[A-Z]/); expect(p).toMatch(/[a-z]/); expect(p).toMatch(/\d/); expect(p).toMatch(/[!@#$%^&*]/);
  });
  it('Russian full names agree in gender', () => {
    for (let i = 0; i < 30; i++) {
      const [first, last] = gen('random.fullName', 'ru').split(' ');
      const female = /[ая]$/.test(first) && !['Никита'].includes(first);
      expect(female ? /а$/.test(last) : /[^а]$/.test(last)).toBe(true);
    }
  });
  it('every generator runs without errors and returns a string', () => {
    for (const name of Object.keys(GENERATORS)) expect(typeof runGenerator(name, '', rng, NOW)).toBe('string');
    expect(runGenerator('random.nope', '', rng)).toBeNull();
  });
});
