import { runGenerator, type Rng } from './generators';

const TOKEN = /\{\{\s*([A-Za-z_][\w.-]*)\s*(?:\(([^)]*)\))?((?:\s*\|\s*[a-z]+)*)\s*\}\}/g;

const FILTERS: Record<string, (s: string) => string> = {
  lower: (s) => s.toLowerCase(),
  upper: (s) => s.toUpperCase(),
  capitalize: (s) => s.charAt(0).toUpperCase() + s.slice(1),
  trim: (s) => s.trim(),
  digits: (s) => s.replace(/\D/g, ''),
  slug: (s) => s.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-').replace(/^-+|-+$/g, ''),
  /** Escaping for insertion inside a JSON string: "{{req.body.name|json}}". */
  json: (s) => JSON.stringify(s).slice(1, -1),
};

export interface ResolverOptions {
  vars: Record<string, string>;
  rng: Rng;
  now?: Date;
  /** An extra value source (after vars, before generators); undefined means "unknown name". */
  lookup?: (name: string) => string | undefined;
}

/**
 * One substitution "run". Each variable is evaluated once per run
 * (so {{email}} is the same in every field), while generators in the text run anew every time.
 * Variables may refer to each other; cycles are detected.
 */
export function createResolver({ vars, rng, now, lookup }: ResolverOptions) {
  const memo = new Map<string, string>();
  const stack: string[] = [];
  const unresolved = new Set<string>();

  const own = (k: string) => Object.prototype.hasOwnProperty.call(vars, k);

  function evalToken(name: string, args: string | undefined): string | null {
    if (own(name)) {
      const cached = memo.get(name);
      if (cached !== undefined) return cached;
      if (stack.includes(name)) { unresolved.add(`${name} (cycle)`); return null; }
      stack.push(name);
      const v = renderInner(vars[name]);
      stack.pop();
      memo.set(name, v);
      return v;
    }
    const found = lookup?.(name);
    if (found !== undefined) return found;
    return runGenerator(name, args, rng, now);
  }

  function renderInner(tpl: string): string {
    return tpl.replace(TOKEN, (whole, name: string, args: string | undefined, filters: string) => {
      const v = evalToken(name, args);
      if (v === null) { if (!unresolved.has(`${name} (cycle)`)) unresolved.add(name); return whole; }
      const list = (filters.match(/[a-z]+/g) ?? []);
      return list.reduce((acc, f) => (FILTERS[f] ? FILTERS[f](acc) : acc), v);
    });
  }

  return {
    render: (tpl: string) => renderInner(tpl),
    unresolved: () => [...unresolved],
  };
}

/** A convenience wrapper for a one-off render. */
export function renderTemplate(tpl: string, opts: ResolverOptions) {
  const r = createResolver(opts);
  const text = r.render(tpl);
  return { text, unresolved: r.unresolved() };
}

/** A deterministic generator for tests and reproducible previews. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
