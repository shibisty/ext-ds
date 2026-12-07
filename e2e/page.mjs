// The demo page is deliberately in Russian: it checks that selectors, text search and assertions work with non-ASCII content.
export const INDEX = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Тестовая страница</title>
<style>body{font:14px sans-serif;margin:16px;height:2400px}#overlay{position:fixed;inset:0;background:rgba(0,0,0,.3);z-index:10}.row{margin:6px 0}</style></head><body>
<h1>Вход</h1>
<form id="login" data-testid="login-form" novalidate>
  <div class="row"><label for=":r1:">Email</label> <input id=":r1:" name="email" type="email" placeholder="you@example.com"></div>
  <div class="row"><label>Пароль <input name="password" type="password"></label></div>
  <div class="row"><label><input type="checkbox" name="remember"> Запомнить меня</label></div>
  <div class="row"><select name="country"><option value="">— страна —</option><option value="us">United States</option><option value="de">Germany</option></select></div>
  <div class="row"><label><input type="radio" name="plan" value="free"> Free</label> <label><input type="radio" name="plan" value="pro"> Pro</label></div>
  <div class="row"><textarea name="bio" rows="2"></textarea></div>
  <div class="row"><button type="submit" data-testid="submit-btn">Войти</button> <button type="button" id="later" disabled>Позже</button></div>
</form>
<p><a href="/about">О нас</a></p>
<ul id="items"><li><span>Яблоко</span> <button class="del">Удалить</button></li><li><span>Груша</span> <button class="del">Удалить</button></li></ul>
<div id="status"></div>
<button id="show-late" type="button">Показать позже</button>
<button id="open-modal" type="button">Открыть модалку</button>
<button id="covered" type="button">Под модалкой</button>
<div id="hoverbox" style="width:80px;height:30px;background:#eee">hover</div>
<script>
 window.__log = { input: 0, change: 0, submit: 0, hover: 0, clicks: [] };
 const f = document.getElementById('login');
 f.addEventListener('input', () => window.__log.input++);
 f.addEventListener('change', () => window.__log.change++);
 document.addEventListener('click', (e) => window.__log.clicks.push(e.target.id || e.target.tagName));
 document.getElementById('hoverbox').addEventListener('mouseover', () => window.__log.hover++);
 f.addEventListener('submit', async (e) => {
   e.preventDefault(); window.__log.submit++;
   const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: f.email.value }) });
   if (r.ok) location.assign('/dashboard');
 });
 document.getElementById('show-late').onclick = () => setTimeout(() => { const d = document.createElement('div'); d.id = 'late'; d.textContent = 'Появился'; document.body.appendChild(d); }, 400);
 document.getElementById('open-modal').onclick = () => { const o = document.createElement('div'); o.id = 'overlay'; document.body.appendChild(o); setTimeout(() => o.remove(), 700); };
 document.getElementById('covered').onclick = () => { document.getElementById('status').textContent = 'covered clicked'; };
</script></body></html>`;
export const DASHBOARD = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Панель</title></head><body><h1>Добро пожаловать, Анна</h1></body></html>`;
export const ABOUT = `<!doctype html><html><head><meta charset="utf-8"><title>О нас</title></head><body><h1>О нас</h1></body></html>`;
