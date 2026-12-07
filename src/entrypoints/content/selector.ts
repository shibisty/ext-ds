const TEST_ATTRS = ['data-testid', 'data-test', 'data-cy', 'data-qa'];

const esc = (s: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s.replace(/[^\w-]/g, '\\$&'));

/** Classes that do not look generated (css-modules/tailwind hashes and the like). */
const stableClasses = (el: Element) =>
  Array.from(el.classList).filter((c) => c.length <= 30 && !/\d{3,}/.test(c) && !/^[a-z]{1,3}-[A-Za-z0-9_-]{6,}$/.test(c)).slice(0, 2);

function isUnique(selector: string, el: Element): boolean {
  try {
    const found = document.querySelectorAll(selector);
    return found.length === 1 && found[0] === el;
  } catch { return false; }
}

/** A short unique CSS selector of an element: #id → data-testid → a path of tags/classes/nth-child. */
export function cssPath(el: Element): string {
  if (el === document.documentElement) return 'html';
  if (el.id) {
    const s = `#${esc(el.id)}`;
    if (isUnique(s, el)) return s;
  }
  for (const a of TEST_ATTRS) {
    const v = el.getAttribute(a);
    if (v) {
      const s = `[${a}="${v.replace(/["\\]/g, '\\$&')}"]`;
      if (isUnique(s, el)) return s;
    }
  }

  if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
    const name = el.getAttribute('name');
    if (name) {
      const s = `${el.tagName.toLowerCase()}[name="${name.replace(/["\\]/g, '\\$&')}"]`;
      if (isUnique(s, el)) return s;
    }
  }

  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur !== document.documentElement) {
    let seg = cur.tagName.toLowerCase();
    if (cur.id && isUnique(`#${esc(cur.id)}`, cur)) {
      parts.unshift(`#${esc(cur.id)}`);
      break;
    }
    seg += stableClasses(cur).map((c) => `.${esc(c)}`).join('');
    const parent: Element | null = cur.parentElement;
    if (parent) {
      const same = Array.from(parent.children).filter((c) => {
        try { return c.matches(seg); } catch { return false; }
      });
      if (same.length > 1) seg += `:nth-child(${Array.prototype.indexOf.call(parent.children, cur) + 1})`;
    }
    parts.unshift(seg);
    if (isUnique(parts.join(' > '), el)) break;
    cur = parent;
  }
  return parts.join(' > ');
}

export function describeLabel(el: Element): string {
  const id = el.id ? `#${el.id}` : '';
  const cls = Array.from(el.classList).slice(0, 2).map((c) => `.${c}`).join('');
  return `${el.tagName.toLowerCase()}${id}${cls}`;
}
