/** A short notification on the page. DOM + CSSOM, no style="…": not blocked by a strict CSP. */
export function toast(text: string, ms = 2200) {
  const host = document.createElement('div');
  Object.assign(host.style, { all: 'initial', position: 'fixed', right: '16px', bottom: '16px', zIndex: '2147483647', pointerEvents: 'none' });
  host.setAttribute('data-dev-studio-overlay', '');
  const root = host.attachShadow({ mode: 'closed' });
  const box = document.createElement('div');
  Object.assign(box.style, {
    padding: '8px 12px', font: '13px/1.3 system-ui,sans-serif', color: '#fff', background: '#1c1e21',
    borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,.35)', maxWidth: '320px',
  });
  box.textContent = text;
  root.appendChild(box);
  document.documentElement.appendChild(host);
  setTimeout(() => host.remove(), ms);
}
