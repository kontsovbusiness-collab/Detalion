/* Демо-панель «Агент снабжения» ООО «Деталион». Всё работает в браузере, без сервера. */
(() => {
const D = window.DATA, CATS = window.CATALOGS || [];
const $ = (s, r = document) => r.querySelector(s);
const fmt = (n, d = 2) => n == null ? '' : Number(n).toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmt0 = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- Состояние ---------- */
const fresh = () => ({
  view: 'queue', tab: 'zayavka',
  stage: -1,            // -1 — новая; 0..9 — текущий шаг
  waiting: null,        // 'mail' | 'kp' — ход администратора
  shown: 0,             // сколько позиций уже разобрано
  checked: 0,           // сколько артикулов проверено
  srcDone: 0,           // сколько источников проверено
  letters: {},          // поставщик → draft | sent | reminder | answered | silent
  recipients: Object.fromEntries(D.suppliers.map(s => [s.key, true])),
  answers: {},          // поставщик → true
  chosen: {},           // строка → поставщик (ручной выбор)
  coef: 1.3, origCoef: 1.285, rate: D.eurRate,
  delivery: { 'Крамп': 0, 'Ойл': 0, 'Армада': 0 },
  checks: 0,            // сколько правил проверки пройдено
  kpVersion: 0, kpDone: false,
  log: [], clock: new Date(2026, 9, 27, 10, 42),
  stopped: false, paused: false,
  primary: 'ygpt', reserve: 'qwen', active: 'ygpt', failover: false,
  spend: 0, limit: 15000, tokens: 0,
  role: 'admin', speed: 1,
  geq: null,
  ...(window.EXTRA_STATE ? window.EXTRA_STATE() : {}),
});
let S = fresh();

/* ---------- Планировщик с учётом скорости и стопа ---------- */
let tasks = [];
const later = (ms, fn, mailOnly = false) => tasks.push({ left: ms, fn, mailOnly });
setInterval(() => {
  if (S.stopped) return;
  const dt = 100 * S.speed;
  const due = [];
  tasks.forEach(t => { if (S.paused && t.mailOnly) return; t.left -= dt; if (t.left <= 0) due.push(t); });
  tasks = tasks.filter(t => t.left > 0);
  due.forEach(t => t.fn());
}, 100);

const tick = min => { S.clock = new Date(S.clock.getTime() + min * 60000); };
const tstr = d => d.toLocaleDateString('ru-RU') + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const log = (who, text, basis, cls = '') => { S.log.unshift({ t: tstr(S.clock), who, text, basis, cls }); };
const spend = (rub, tok) => { S.spend += rub; S.tokens += tok; };
const model = () => D.models.find(m => m.id === S.active);

function toast(msg, cls = '') {
  const el = document.createElement('div'); el.className = 'toast ' + cls; el.textContent = msg;
  $('#toasts').append(el); setTimeout(() => el.remove(), 3800);
}

/* ---------- Расчёты свода (детерминированно, без LLM) ---------- */
function rowOffers(i) {
  const o = {}, src = D.offers[i];
  for (const s of D.suppliers) {
    if (!S.answers[s.key] || src[s.key] == null) continue;
    const v = src[s.key];
    o[s.key] = typeof v === 'number' ? { p: v } : v;
  }
  return o;
}
const origPrice = i => Math.round(D.eurPrice[i] * S.origCoef * S.rate * 100) / 100;
function calcRow(i) {
  const pos = D.positions[i], offers = rowOffers(i), alt = D.altOffers && D.altOffers[i];
  const keys = Object.keys(offers);
  let minKey = null;
  keys.forEach(k => { if (minKey == null || offers[k].p < offers[minKey].p) minKey = k; });
  let pick = S.chosen[i] || minKey || (i !== 2 ? 'orig' : null);
  let buy = null, sale = null, coef = null, src = '—', kind = 'нет предложений', term = '—', date = '—', vat = '—';
  if (pick === 'orig') {
    sale = origPrice(i); src = 'Прайс Geringhoff'; kind = 'Оригинал'; term = '4-6 недель'; date = '28.10.2026'; vat = 'с НДС';
  } else if (pick === 'alt' && alt) {
    buy = alt.p; coef = alt.coef; sale = Math.round(buy * coef * 100) / 100;
    src = alt.src; kind = alt.kind; term = alt.term; date = alt.date; vat = 'с НДС';
  } else if (pick && offers[pick]) {
    const off = offers[pick], def = D.supplierDefaults[pick];
    buy = off.p; coef = S.coef; sale = Math.round(buy * coef * 100) / 100;
    src = pick; kind = off.kind || def.kind; term = off.term || def.term; date = def.date;
    vat = off.net ? 'без НДС' : 'с НДС';
  }
  return { pos, offers, alt, minKey, pick, buy, sale, coef, src, kind, term, date, vat, sum: sale != null ? Math.round(sale * pos.qty * 100) / 100 : null };
}
function totals() {
  const rows = D.positions.map((_, i) => calcRow(i));
  const deliv = Object.values(S.delivery).reduce((a, b) => a + (+b || 0), 0);
  let buy = deliv, sale = 0;
  rows.forEach(r => { if (r.sum != null) sale += r.sum; if (r.buy != null) buy += r.buy * r.pos.qty; else if (r.pick === 'orig') buy += D.eurPrice[D.positions.indexOf(r.pos)] * S.rate * r.pos.qty; });
  const vatS = sale * 22 / 120, vatB = buy * 22 / 120, vatD = vatS - vatB;
  const tax = (sale - buy) * 25 / 120, gross = sale - buy - vatD - tax;
  return { rows, deliv, buy, sale, vatS, vatB, vatD, tax, gross };
}
function checkList() {
  const T = totals();
  const low = T.rows.filter(r => r.buy != null && r.sale < r.buy);
  const noprice = T.rows.filter(r => r.sale == null);
  const asm = D.positions.filter(p => p.assembly);
  const texted = [];
  T.rows.forEach(r => Object.entries(r.offers).forEach(([k, o]) => o.text && texted.push(`${k}, ${r.pos.art}, «${o.text}»`)));
  return [
    { ok: noprice.length ? 'err' : 'ok', t: 'Позиция из заявки потерялась или без цены', d: noprice.length ? `Нет цены по ${noprice.map(r => r.pos.art).join(', ')} — КП заблокировано` : `Все ${D.positions.length} позиций заявки есть в своде и расценены, порядок сохранён` },
    { ok: 'ok', t: 'Артикул не найден в каталоге', d: 'Все артикулы найдены в прайсе Geringhoff 2026 или каталоге Rota Disc 2008' },
    { ok: asm.length ? 'warn' : 'ok', t: 'Узел в сборе вместо детали', d: asm.length ? `501059: в каталоге это узел 51/061 (поз. 9–14). В КП идёт как отдельная деталь по прайсу; узел не подставлен` : 'Нет' },
    { ok: texted.length ? 'warn' : 'ok', t: 'Цена введена текстом или не числом', d: texted.length ? `Найдено ${texted.length}: ${texted.join('; ')}. Приведены к числу и помечены «т», КП не блокируют` : 'Нет' },
    { ok: low.length ? 'err' : 'ok', t: 'Продажа ниже закупки', d: low.length ? `${low.length} строк: ${low.map(r => r.pos.art).join(', ')}. КП заблокировано до исправления` : 'Во всех строках продажа выше закупки' },
    { ok: 'warn', t: 'Наличие не подтверждено', d: 'Склад Деталиона: выгрузка 1С за 27.10 без этих позиций. В своде так и указано' },
    { ok: 'ok', t: 'Неподтверждённые аналоги в КП', d: 'Все аналоги подтверждены ответами поставщиков, в КП 0 неподтверждённых' },
    { ok: 'ok', t: 'Дубли строк', d: '041227 (35×2) и 041196 (20×2) — разные кольца, не дубль' },
    { ok: 'ok', t: 'Ошибки НДС и итогов', d: `НДС, налог и итоги пересчитаны вторым способом, расхождение 0,00 ₽` },
    { ok: 'warn', t: 'Методика НДС и налога', d: 'В прототипе остался знаменатель 120 от ставки 20% («× 22/120» и «× 25/120»). Для ставки НДС 22% выделение — «× 22/122» (разница по НДС ' + fmt(T.sale * (22 / 120 - 22 / 122)) + ' ₽). Методику подтверждает бухгалтер' },
    { ok: 'ok', t: 'Повторная независимая проверка моделью', d: `${D.models.find(m => m.id === S.reserve).name} прогнала свод заново и подтвердила результат правил` },
  ];
}
const kpBlocked = () => checkList().some(c => c.ok === 'err');

/* ---------- Сценарий работы агента ---------- */
function start() {
  if (S.stage >= 0) return;
  S.stage = 0; S.view = 'deal'; S.tab = 'zayavka';
  log('Агент', 'Забрал сделку 16414 со стадии «Отправлено в снабжение» и перевёл в «В работе у снабжения»', 'Стадия сделки в Битрикс24, опрос раз в 1 минуту');
  render();
  later(1500, () => { tick(1); S.stage = 1; S.tab = 'pos';
    log('Агент', 'Открыл вложение заявка.xlsx: 8 строк, лист «Заявка»', 'Вложение сделки Б24 · комментарий «Прошу расценить…»'); render(); parseNext(); });
}
function parseNext() {
  if (S.shown < D.positions.length) {
    later(450, () => { S.shown++; spend(1.6, 900); render(); parseNext(); });
  } else {
    tick(1); log('Агент', `Разобрал заявку: 8 позиций, 8 из 8 строк учтены. Срочность — обычно, дедлайн 29.10.2026 17:00`, 'Поле «Срочно / обычно». Дедлайн без времени считается до 17:00');
    S.stage = 2; render(); later(600, checkNext);
  }
}
function checkNext() {
  if (S.checked < D.positions.length) {
    S.checked++; spend(2.4, 1400); render(); later(550, checkNext);
  } else {
    tick(4); log('Агент', 'Проверил артикулы: 8 найдены в каталоге Rota Disc 2008 (узлы 51/045, 51/061). 501059 — узел в сборе, отмечен', 'Прайс Geringhoff 2026 · каталог «Rota Disc 2008 і старше», стр. 53 и 55');
    S.stage = 3; S.tab = 'src'; render(); later(700, srcNext);
  }
}
function srcNext() {
  if (S.srcDone < 5) { S.srcDone++; render(); later(650, srcNext); }
  else {
    tick(5); log('Агент', 'Проверил пять источников: склад — нет в выгрузке 1С, восстановление — 2 позиции не восстанавливаются, производство — может изготовить 501251 и 501060, ИП Герцев — текст для MAX готов, внешних поставщиков 5', 'Выгрузка 1С 27.10.2026 07:00 · прайс восстановления · список продукции · реестр поставщиков');
    tick(6); log('Агент', 'Подготовил 5 писем поставщикам и ждёт подтверждения администратора', 'Реестр поставщиков, бренд Geringhoff');
    S.stage = 4; S.waiting = 'mail'; S.tab = 'mail';
    D.suppliers.forEach(s => S.letters[s.key] = 'draft');
    render(); toast('Агент ждёт вашего подтверждения рассылки');
  }
}
function confirmMail() {
  if (S.paused || S.stopped) { toast('Рассылка на паузе — снимите паузу, чтобы отправить', 'r'); return; }
  const list = D.suppliers.filter(s => S.recipients[s.key]);
  if (!list.length) { toast('Выберите хотя бы одного поставщика', 'r'); return; }
  openModal(`<div class="modal-h"><h2>Подтвердите итоговый список получателей</h2><button class="x" data-close>×</button></div>
    <p class="lead">Письма уйдут с snab@detali-on.ru, копия BCC — на тот же адрес. Повторная отправка по этой сделке будет заблокирована.</p>
    <div class="tbl"><table><thead><tr><th>Поставщик</th><th>Адрес</th><th>Позиций</th></tr></thead><tbody>
    ${list.map(s => `<tr><td><b>${s.key}</b></td><td class="muted">zakaz@${translit(s.key)}.ru</td><td>8</td></tr>`).join('')}</tbody></table></div>
    <div class="btn-row" style="margin-top:14px"><button class="btn pri" id="m-send">Отправить ${list.length} писем</button><button class="btn" data-close>Вернуться</button></div>`);
  $('#m-send').onclick = () => { closeModal(); sendMail(list); };
}
function sendMail(list) {
  S.waiting = null; S.stage = 5;
  D.suppliers.forEach(s => { if (!S.recipients[s.key]) S.letters[s.key] = 'skip'; });
  tick(3); log('Администратор', `Подтвердил рассылку: ${list.map(s => s.key).join(', ')}`, 'Кнопка «Подтвердить рассылку» · итоговый список подтверждён отдельно', 'u');
  render();
  list.forEach((s, k) => later(400 + k * 350, () => {
    S.letters[s.key] = 'sent'; tick(1);
    log('Агент', `Отправил запрос ${s.key}: 8 позиций`, 'From: snab@detali-on.ru · BCC: snab@detali-on.ru · сохранено в «Отправленных» и в сделке Б24');
    render();
    if (k === list.length - 1) { S.stage = 6; S.tab = 'mail'; render(); awaitAnswers(list); }
  }, true));
}
function awaitAnswers(list) {
  list.forEach(s => {
    if (s.delay == null) {
      later(5200, () => { S.letters[s.key] = 'reminder'; log('Агент', `${s.key} не ответил к половине срока — отправил напоминание`, 'Правило «напоминание на половине срока»'); render(); }, true);
      later(8600, () => { if (S.letters[s.key] !== 'answered') { S.letters[s.key] = 'silent'; log('Агент', `${s.key}: нет ответа к сроку. Это не значит «нет товара» — отмечено «нет ответа»`, 'ТЗ п. 5: молчание не считается отсутствием'); render(); maybeSvod(list); } });
    } else {
      later(s.delay, () => {
        S.letters[s.key] = 'answered'; S.answers[s.key] = true; tick(47); spend(3.1, 2100);
        const extra = s.key === 'Армада' ? '. Цены без НДС — агент досчитал НДС 22% и пометил' : s.key === 'Ойл' ? '. 2 цены пришли текстом («800.», «250.») — приведены к числу' : '';
        log('Агент', `Разобрал ответ ${s.key}: извлечено ${D.offers.filter(o => o[s.key] != null).length} цен${extra}`, `Входящее письмо Re: Запрос цен по сделке 16414 · ${model().name}`);
        render(); maybeSvod(list);
      });
    }
  });
}
function maybeSvod(list) {
  if (S.stage !== 6) return;
  if (!list.every(s => ['answered', 'silent'].includes(S.letters[s.key]))) return;
  later(800, () => {
    tick(2); S.stage = 7; S.tab = 'svod';
    log('Агент', 'Собрал свод по копии шаблона «Свод_Geringhoff.xlsx»: защищённые ячейки G2–L3 и формулы не тронуты', 'Хеш защищённых ячеек совпадает с эталоном шаблона');
    render(); later(1200, runChecks);
  });
}
function runChecks() {
  S.stage = 8; S.checks = 0; S.tab = 'check'; render();
  const step = () => { if (S.checks < 11) { S.checks++; render(); later(350, step); } else {
    tick(2); const cl = checkList(), bad = cl.some(c => c.ok === 'err'), warns = cl.filter(c => c.ok === 'warn').length;
    log('Проверка', bad ? 'Найдена критическая ошибка — КП заблокировано' : `Критических ошибок нет, замечаний: ${warns}. КП ждёт подтверждения администратора`, 'Набор правил проверки + повторная проверка резервной моделью');
    S.waiting = 'kp'; render(); toast('Свод проверен — подтвердите КП');
  } };
  later(400, step);
}
function confirmKP() {
  if (kpBlocked()) { toast('КП заблокировано: исправьте строки с продажей ниже закупки', 'r'); return; }
  if (S.stopped) { toast('Включён общий стоп', 'r'); return; }
  S.kpVersion++; S.kpDone = true; S.waiting = null; S.stage = 9; S.tab = 'kp';
  tick(4); log('Администратор', `Утвердил КП v${S.kpVersion}: итог ${fmt(totals().sale)} ₽`, 'Кнопка «Подтвердить КП»', 'u');
  tick(1); log('Агент', `Прикрепил КП_16414_Geringhoff_Агро-Юг_v${S.kpVersion}.xlsx к сделке, свод — в папку сделки; перевёл сделку в «Готовые КП»`, 'Битрикс24 REST · Яндекс Диск /Сделки/16414/');
  render(); toast('КП прикреплено к сделке 16414', 'g');
}
const translit = s => ({ 'Ландт': 'landt', 'Крамп': 'kramp', 'Ойл': 'oil-agro', 'Армада': 'armada-zip', 'Новое звено': 'nzveno' }[s] || 'supplier');

/* ---------- Модалки ---------- */
function openModal(html, wide) { $('#modal-body').className = 'modal' + (wide ? ' wide' : ''); $('#modal-body').innerHTML = html; $('#modal').hidden = false; }
function closeModal() { $('#modal').hidden = true; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function showCatalog(i, mode = 'table') {
  const p = D.positions[i], c = p.cat, page = mode === 'table' ? c.page : c.diagram;
  openModal(`<div class="modal-h"><h2>Источник: каталог Rota Disc 2008, узел ${c.node}</h2><button class="x" data-close>×</button></div>
    <div class="cat-side">
      <div class="cat-view"><img src="catalog/rd2008_p${page}.png" alt="Страница каталога ${page}">
        ${mode === 'table' ? `<div class="cat-hl" style="left:${c.box.x - 12}%;top:${c.box.y - .3}%;width:${c.box.w + 60}%;height:${c.box.h + .6}%"></div>` : ''}</div>
      <div style="min-width:240px">
        <dl class="kv" style="grid-template-columns:110px 1fr">
          <dt>Артикул</dt><dd class="mono">${p.art}</dd><dt>Наименование</dt><dd>${p.name}</dd>
          <dt>Файл</dt><dd>Geringhoff Rota Disc 2008 і старше.pdf</dd><dt>Страница</dt><dd>${page} из 443</dd>
          <dt>Узел</dt><dd>${c.node}</dd><dt>Позиция</dt><dd>${c.posn}</dd><dt>Примечание</dt><dd>${c.spec}</dd>
          <dt>Уверенность</dt><dd>${pill(p.conf === 'Высокая' ? 'green' : 'yellow', p.conf)}</dd>
          <dt>Встречается</dt><dd class="small">в ${CATS.filter(k => k.hits[p.art]).length} из 22 каталогов</dd>
        </dl>
        ${p.assembly ? `<div class="callout" style="margin-top:12px"><span class="ic">⚠</span><div class="small"><b>Узел в сборе</b><br>В таблице 501059 — строка «Pos. 9-14», то есть сборка из позиций 9–14. Агент не подменяет деталь узлом: уточняет у менеджера.</div></div>` : ''}
        <div class="btn-row" style="margin-top:14px">
          <button class="btn sm ${mode === 'table' ? 'pri' : ''}" data-cat="${i}" data-mode="table">Таблица деталей</button>
          <button class="btn sm ${mode === 'diagram' ? 'pri' : ''}" data-cat="${i}" data-mode="diagram">Схема узла</button>
        </div>
        <p class="small muted" style="margin-top:12px">Агент ссылается на точную страницу. Источник, который не открывали, не отмечается как проверенный.</p>
      </div></div>`, true);
}
function showOffer(i, key) {
  const r = calcRow(i), o = r.offers[key], pos = r.pos;
  if (key === 'orig') {
    openModal(`<div class="modal-h"><h2>Оригинал Geringhoff · ${pos.art}</h2><button class="x" data-close>×</button></div>
      <dl class="kv"><dt>Цена прайса</dt><dd>${fmt(D.eurPrice[i])} €</dd><dt>Формула</dt><dd>${fmt(D.eurPrice[i])} € × ${S.origCoef} × ${fmt(S.rate)} ₽ = <b>${fmt(origPrice(i))} ₽</b></dd>
      <dt>Курс</dt><dd>ЦБ РФ на 28.10.2026, задан администратором</dd><dt>Источник</dt><dd>Прайс Geringhoff 2026, строка ${pos.art}</dd></dl>
      <div class="callout blue" style="margin-top:12px"><span class="ic">ℹ</span><div class="small">Это уже клиентская цена. Повторная наценка на неё не начисляется (ТЗ, п. 6).</div></div>
      <div class="btn-row adm" style="margin-top:12px"><button class="btn pri" data-pick="${i}" data-key="orig">Предложить клиенту оригинал</button>
      ${S.chosen[i] ? `<button class="btn" data-pick="${i}" data-key="">Вернуть минимальную цену аналога</button>` : ''}</div>`);
    return;
  }
  if (key === 'alt' && r.alt) {
    const a = r.alt, saleP = Math.round(a.p * a.coef * 100) / 100;
    openModal(`<div class="modal-h"><h2>${a.kind} · ${pos.art} ${pos.name}</h2><button class="x" data-close>×</button></div>
      <dl class="kv"><dt>Себестоимость</dt><dd><b>${fmt(a.p)} ₽</b> с НДС</dd>
      <dt>Коэффициент</dt><dd>${String(a.coef).replace('.', ',')} (правило для состояния «${a.kind}»)</dd>
      <dt>Цена клиенту</dt><dd>${fmt(a.p)} ₽ × ${String(a.coef).replace('.', ',')} = <b>${fmt(saleP)} ₽</b></dd>
      <dt>Срок</dt><dd>${a.term}</dd><dt>Источник</dt><dd>${a.src} (${a.date})</dd><dt>Примечание</dt><dd>${a.note}</dd></dl>
      <div class="callout blue" style="margin-top:12px"><span class="ic">ℹ</span><div class="small">По ТЗ п. 6 варианты «б/у» и «восстановленное» не сворачиваются автоматически с новыми деталями в одну минимальную цену — администратор выбирает их осознанно.</div></div>
      <div class="btn-row adm" style="margin-top:12px"><button class="btn pri" data-pick="${i}" data-key="alt">Предложить вариант «${a.kind}» в КП</button>
      ${S.chosen[i] ? `<button class="btn" data-pick="${i}" data-key="">Вернуть новый аналог (мин. цена)</button>` : ''}</div>`);
    return;
  }
  const def = D.supplierDefaults[key];
  openModal(`<div class="modal-h"><h2>${key} · ${pos.art} ${pos.name}</h2><button class="x" data-close>×</button></div>
    <dl class="kv"><dt>Цена</dt><dd><b>${fmt(o.p)} ₽</b> ${o.net ? `(в письме ${fmt(o.net)} ₽ без НДС, агент досчитал НДС 22%)` : 'с НДС'}</dd>
    ${o.text ? `<dt>Как пришла</dt><dd>текстом «${o.text}» — приведена к числу, помечена «т»</dd>` : ''}
    <dt>Срок</dt><dd>${o.term || def.term}</dd><dt>Состояние</dt><dd>${o.kind || def.kind}</dd><dt>Дата цены</dt><dd>${def.date}</dd>
    <dt>Наличие</dt><dd>${pill('green', 'в наличии подтверждено')}</dd></dl>
    <pre class="letter">От: ${key} &lt;zakaz@${translit(key)}.ru&gt;
Тема: Re: Запрос цен по сделке 16414 — Geringhoff
…
${pos.art}  ${pos.name}  ${pos.qty} ${pos.unit}  —  ${o.text || fmt0(o.net || o.p)} руб${o.net ? ' без НДС' : ''}, срок ${o.term || def.term}
…</pre>
    <div class="btn-row adm" style="margin-top:12px"><button class="btn pri" data-pick="${i}" data-key="${key}">Взять это предложение в КП</button>
    ${S.chosen[i] ? `<button class="btn" data-pick="${i}" data-key="">Вернуть минимальную цену</button>` : ''}</div>`);
}

/* ---------- Отрисовка ---------- */
const pill = (tone, text) => `<span class="pill ${tone}">${text}</span>`;
function dealStatus() {
  if (S.stopped) return ['red', 'Остановлено: общий стоп'];
  if (S.stage < 0) return ['grey', 'Новая'];
  if (S.waiting === 'mail') return ['yellow', 'Ждёт подтверждения рассылки'];
  if (S.waiting === 'kp') return kpBlocked() ? ['red', 'Ошибка проверки'] : ['yellow', 'Ждёт подтверждения КП'];
  if (S.kpDone) return ['green', 'КП в сделке'];
  if (S.stage === 6) { const n = Object.keys(S.answers).length; return ['blue', `Ждём поставщиков ${n} из ${Object.values(S.letters).filter(v => v !== 'skip').length}`]; }
  return ['blue', D.steps[S.stage] + '…'];
}
function navCount() { return D.queue.filter(q => q.tone === 'yellow').length + (S.waiting ? 1 : 0) + (window.EXTRA_WAITING ? window.EXTRA_WAITING() : 0); }

function render() {
  document.body.classList.toggle('ro', S.role === 'manager');
  // шапка
  const m = model();
  $('#ind-model').innerHTML = `<span class="dot ${S.failover ? 'warn' : ''}"></span>Модель: <b>${m.name}</b>${S.failover ? ' (резерв)' : ''}`;
  const pct = Math.min(100, S.spend / S.limit * 100);
  $('#ind-spend').innerHTML = `Расход за месяц: <b>${fmt(S.spend + 4180)} ₽</b> из ${fmt0(S.limit)}`;
  $('#btn-pause').textContent = S.paused ? '▶ Снять паузу' : '❚❚ Пауза рассылки';
  $('#btn-stop').textContent = S.stopped ? 'Снять стоп' : '⨯ Общий стоп';
  $('#btn-stop').className = 'btn sm ' + (S.stopped ? 'danger' : 'danger-o');
  [$('#btn-pause'), $('#btn-stop')].forEach(b => b.classList.add('adm'));
  const bs = $('#banner-stop');
  if (S.stopped) { bs.hidden = false; bs.className = 'banner-stop'; bs.innerHTML = `<span>Общий стоп: все внешние действия и обработка заявок остановлены. Очередь сохранена.</span><button class="btn sm" id="b-unstop">Снять стоп</button>`; }
  else if (S.paused) { bs.hidden = false; bs.className = 'banner-stop pause'; bs.innerHTML = `<span>Рассылка на паузе: агент продолжает разбор, но письма не уходят.</span><button class="btn sm" id="b-unpause">Снять паузу</button>`; }
  else bs.hidden = true;
  document.querySelectorAll('[data-speed]').forEach(b => b.classList.toggle('on', +b.dataset.speed === S.speed));

  // навигация
  const d2w = window.EXTRA_WAITING ? window.EXTRA_WAITING() : 0;
  const items = [
    ['queue', 'Заявки', navCount()],
    ['deal', 'Сделка 16414 · XLSX', S.waiting ? 1 : 0],
    ['deal2', 'Сделка 16431 · фото', d2w],
    ['sep', 'Справочники'],
    ['catalogs', 'Каталоги (22 PDF)'],
    ['suppliers', 'Поставщики'],
    ['sep', 'Архитектура и ИИ'],
    ['arch', 'Архитектура и 152-ФЗ'],
    ['modeltest', 'Тест моделей (этап 0)'],
    ['models', 'Модели и лимиты'],
    ['sep', 'Управление'],
    ['settings', 'Коэффициенты и курсы'],
    ['analytics', 'Показатели'],
    ['journal', 'Журнал'],
  ];
  $('#nav').innerHTML = items.map(([v, t, c]) => v === 'sep' ? `<div class="sep">${t}</div>` :
    `<a data-view="${v}" class="${S.view === v ? 'on' : ''}"><span class="t">${t}</span>${c ? `<span class="cnt">${c}</span>` : ''}</a>`).join('');

  const views = { queue: vQueue, deal: vDeal, catalogs: vCatalogs, suppliers: vSuppliers, models: vModels, settings: vSettings, analytics: vAnalytics, journal: vJournal, ...(window.EXTRA_VIEWS || {}) };
  $('#main').innerHTML = (views[S.view] || vQueue)();
}

function vQueue() {
  const [tone, st] = dealStatus();
  return `<h1>Заявки</h1><p class="lead">Все заявки Geringhoff со статусами. Жёлтым — где агент ждёт сотрудника. В демо живые сценарии открываются у <b>16414</b> (XLSX до КП), <b>16431</b> (рукописное фото с вопросом менеджеру) и <b>16429</b> (284 строки частями).</p>
  ${S.stage < 0 ? `<div class="callout blue adm"><span class="ic">▶</span><div style="flex:1"><b>Две заявки готовы к показу живого разбора</b><div class="small">16414 — полный цикл от XLSX до свода и КП · 16431 — фото рукописного листа со скрытием ПД и вопросом менеджеру.</div></div><div class="btn-row"><button class="btn pri" data-act="start">16414 · Взять XLSX</button><button class="btn" data-x2="d2start">16431 · Разбор фото</button></div></div>` : ''}
  <div class="tbl"><table><thead><tr><th>№ сделки</th><th>Клиент</th><th>Бренд</th><th class="num">Позиций</th><th>Дедлайн</th><th>Срочность</th><th>Статус</th></tr></thead><tbody>
  ${D.queue.map(q => {
    const me = q.id === 16414, xq = window.EXTRA_QUEUE && window.EXTRA_QUEUE(q.id);
    const [t, s] = me ? [tone, st] : xq ? xq : [q.tone, q.status];
    const live = me || q.id === 16431 || q.chunked;
    const spinning = (me && S.stage >= 0 && !S.waiting && !S.kpDone && !S.stopped) || (q.id === 16431 && S.d2 && [0, 1, 2, 4].includes(S.d2.stage) && !S.stopped);
    return `<tr class="click ${me ? 'sel' : ''} ${t === 'yellow' ? 'wait' : ''}" data-open="${q.id}">
      <td><b class="${live ? 'link' : ''}">${q.id}</b>${q.tag ? `<span class="tag-mini">${q.tag}</span>` : ''}</td><td>${q.client}</td><td>Geringhoff</td><td class="num">${q.pos}</td><td>${q.deadline}</td>
      <td>${q.urgent ? pill('red', 'Срочно') : pill('grey', 'Обычно')}</td>
      <td>${pill(t, s)}${q.progress ? `<span class="prog">${Array.from({ length: q.progress[1] }, (_, k) => `<i class="${k < q.progress[0] ? 'on' : ''}"></i>`).join('')}</span>` : ''}
      ${spinning ? ' <span class="spin"></span>' : ''}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}

function vDeal() {
  const [tone, st] = dealStatus();
  const stepper = D.steps.map((s, k) => {
    const done = k < S.stage || S.kpDone, cur = k === S.stage && !S.kpDone, you = cur && S.waiting;
    return `<div class="st ${done ? 'done' : ''} ${cur ? 'cur' : ''} ${you ? 'you' : ''}" data-tabk="${k}"><div class="c">${done ? '✓' : k + 1}</div>${s}
      ${you ? '<div class="you-l">ваш ход</div>' : cur && S.stage >= 0 ? '<div class="you-l"><span class="spin"></span></div>' : ''}</div>`;
  }).join('');
  const tabs = [['zayavka', 'Заявка'], ['pos', 'Позиции'], ['src', 'Пять источников'], ['mail', 'Письма'], ['svod', 'Свод'], ['check', 'Проверка'], ['kp', 'КП'], ['log', 'Журнал']];
  const body = { zayavka: tZayavka, pos: tPos, src: tSrc, mail: tMail, svod: tSvod, check: tCheck, kp: tKP, log: () => `<div class="box">${logList(S.log)}</div>` }[S.tab]();
  return `<div class="box"><div class="box-h"><h2>Сделка 16414 · Geringhoff · ООО «Агро-Юг»</h2>${pill(tone, st)}</div><div class="stepper">${stepper}</div></div>
  <div class="btn-row" style="margin-bottom:12px">${tabs.map(([k, t]) => `<button class="btn sm ${S.tab === k ? 'pri' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
  ${S.stage < 0 ? `<div class="empty">Заявка ещё не взята в работу. <button class="btn pri adm" data-act="start" style="margin-left:8px">Взять в работу</button></div>` : body}`;
}
function tZayavka() {
  return `<div class="box"><div class="box-h"><h2>Исходная заявка</h2></div><div class="grid2">
    <dl class="kv"><dt>Стадия в Битрикс24</dt><dd>${S.kpDone ? '«Готовые КП»' : '«В работе у снабжения»'}</dd><dt>Срочность</dt><dd>Обычно (поле «Срочно / обычно»)</dd>
    <dt>Дедлайн</dt><dd>29.10.2026 17:00 <span class="muted">(время не указано — до 17:00)</span></dd><dt>Клиент</dt><dd>ООО «Агро-Юг», условный</dd><dt>Менеджер</dt><dd>Иванова А.</dd><dt>Ответственный</dt><dd>Снабжение · администратор</dd></dl>
    <div><div class="quote"><span class="muted small">Комментарий менеджера</span><br><b>«Прошу расценить. Жатка Rota Disc, 2009 г. Можно аналоги.»</b></div>
    <button class="file" data-act="rawfile">заявка.xlsx · 8 позиций</button></div></div></div>`;
}
function tPos() {
  const rows = D.positions.slice(0, S.shown).map((p, i) => {
    const ok = i < S.checked;
    return `<tr class="fresh"><td class="num muted">${i + 1}</td><td class="mono">${p.art}</td><td>${p.name}</td><td class="num">${p.qty}</td><td>${p.unit}</td>
      <td>${ok ? (p.assembly ? pill('yellow', 'Узел в сборе') : pill(p.conf === 'Высокая' ? 'green' : 'yellow', p.conf)) : (S.stage >= 2 && i === S.checked ? '<span class="spin"></span>' : '<span class="muted small">ждёт проверки</span>')}</td>
      <td class="small">${ok ? `${esc(p.how)} <button class="link small" data-cat="${i}" data-mode="table">открыть стр. ${p.cat.page}</button>` : ''}</td></tr>`;
  }).join('');
  return `<div class="box"><div class="box-h"><h2>Разобранные позиции</h2>${S.shown === 8 ? pill('green', 'Дублей нет · 8 из 8 строк учтены') : pill('blue', `Разбор: ${S.shown} из 8`)}</div>
    <p class="lead">Порядок, количество и единицы — как в заявке. Каждая проверка ссылается на страницу каталога.</p>
    <div class="tbl"><table><thead><tr><th>№</th><th>Артикул</th><th>Наименование</th><th class="num">Кол-во</th><th>Ед.</th><th>Уверенность</th><th>Как проверено</th></tr></thead><tbody>${rows || '<tr><td colspan="7" class="muted">Агент читает вложение…</td></tr>'}</tbody></table></div></div>`;
}
function tSrc() {
  const src = [
    ['Склад Деталиона', '⚠', 'yellow', 'По выгрузке 1С от 27.10.2026 07:00 свободных остатков по 8 позициям нет', 'проверено автоматически'],
    ['Восстановление', 'ℹ', 'grey', 'По прайсу восстановления: ножи 501251 и 501060 не восстанавливаются, остальное — нет данных', 'проверено автоматически'],
    ['Собственное производство', '✓', 'green', 'Может изготовить 501251 и 501060: 12–15 раб. дней. Цену подтверждает мастер', 'нужно подтверждение сотрудника'],
    ['ИП Герцев И.Н.', '✋', 'violet', 'Текст запроса для группы MAX готов. Отправляет сотрудник вручную, ответ вносит в карточку', 'не проверено'],
    ['Внешние поставщики', '✓', 'green', '5 по реестру для Geringhoff: Ландт, Крамп, Ойл, Армада, Новое звено', 'проверено автоматически'],
  ];
  return `<div class="box"><div class="box-h"><h2>Пять источников</h2><span class="small muted">Для каждого — кто проверил и насколько это подтверждено</span></div><div class="src-grid">
  ${src.map((s, k) => `<div class="src ${k === 4 ? 'wide' : ''}"><span class="ic">${k < S.srcDone ? s[1] : '<span class="spin"></span>'}</span><div><b>${s[0]}</b>
    <div class="small muted">${k < S.srcDone ? s[3] : 'Проверяется…'}</div>${k < S.srcDone ? `<div class="st2">${pill(s[2], s[4])}</div>` : ''}
    ${k === 3 && k < S.srcDone ? `<details style="margin-top:8px"><summary class="link small">Показать текст запроса для MAX</summary><pre class="letter">Добрый день! Деталион, сделка 16414, Geringhoff Rota Disc.
Есть ли в наличии и по какой цене:
501251 нож подрезающий — 300 шт
501839 противорежущий нож — 100 шт
501060 нож — 300 шт
Срок нужен до 29.10. Спасибо!</pre><button class="btn sm adm" data-act="gerzev" style="margin-top:8px">Внести ответ Герцева вручную</button></details>` : ''}</div></div>`).join('')}</div></div>`;
}
function tMail() {
  const L = S.letters, stMap = { draft: ['yellow', 'ждёт подтверждения'], sent: ['blue', 'отправлено'], reminder: ['yellow', 'напоминание отправлено'], answered: ['green', 'ответ получен'], silent: ['grey', 'нет ответа'], skip: ['grey', 'исключён администратором'] };
  if (!Object.keys(L).length) return `<div class="empty">Письма появятся после проверки источников.</div>`;
  return `<div class="box"><div class="box-h"><h2>Письма поставщикам</h2></div>
  ${S.waiting === 'mail' ? `<div class="callout"><span class="ic">✋</span><div><b>Письма готовы и ждут вашего подтверждения</b><div class="small">Рассылка уйдёт с snab@detali-on.ru только после нажатия кнопки. Снимите галочку, чтобы исключить поставщика.</div></div></div>
    <div class="btn-row adm" style="margin-bottom:10px"><button class="btn pri" data-act="mail">✓ Подтвердить рассылку</button><button class="btn danger-o" data-act="reject">Отклонить</button><button class="btn" data-act="regen">Перезапустить</button></div>` : ''}
  <div class="tbl"><table><thead><tr>${S.waiting === 'mail' ? '<th></th>' : ''}<th>Поставщик</th><th>Канал</th><th>Статус</th><th>Напоминание на половине срока</th><th>Ответ</th><th>Цен извлечено</th></tr></thead><tbody>
  ${D.suppliers.map(s => { const st = stMap[L[s.key]] || stMap.draft; const n = D.offers.filter(o => o[s.key] != null).length;
    return `<tr>${S.waiting === 'mail' ? `<td><input type="checkbox" data-rcpt="${s.key}" ${S.recipients[s.key] ? 'checked' : ''} aria-label="Включить ${s.key}"></td>` : ''}
    <td><b>${s.key}</b></td><td>${s.channel}</td><td>${pill(st[0], st[1])}</td>
    <td>${L[s.key] === 'reminder' || L[s.key] === 'silent' ? '28.10 13:00' : '—'}</td>
    <td>${L[s.key] === 'answered' ? `<button class="link" data-act="letter" data-s="${s.key}">27.10, письмо</button>` : '—'}</td><td>${L[s.key] === 'answered' ? n + ' из 8' : '—'}</td></tr>`; }).join('')}
  </tbody></table></div>
  <details class="box" style="margin-top:12px"><summary>Показать пример письма</summary><pre class="letter">От: snab@detali-on.ru   Копия (BCC): snab@detali-on.ru
Тема: Запрос цен по сделке 16414 — Geringhoff

Добрый день!
Просим сообщить цену, наличие и срок поставки до г. Ставрополь:

${D.positions.map((p, i) => `${i + 1}. ${p.art}  ${p.name} — ${p.qty} ${p.unit}`).join('\n')}

Укажите, пожалуйста: оригинал или аналог, цена с НДС или без, срок.
Ответ нужен до 28.10.2026 17:00.

С уважением, отдел снабжения ООО «Деталион»</pre></details></div>`;
}
function tSvod() {
  if (S.stage < 6) return `<div class="empty">Свод появится, когда начнут приходить ответы поставщиков.</div>`;
  const T = totals(), cols = D.suppliers.map(s => s.key);
  const head = `<tr><th rowspan="2">№</th><th rowspan="2">Артикул</th><th rowspan="2">Наименование</th><th rowspan="2">Кол-во</th><th rowspan="2">Ед.</th>
    <th class="grp" colspan="${cols.length + 2}">Цены поставщиков и вариантов, ₽ с НДС</th><th rowspan="2">Мин. цена</th><th rowspan="2">Коэф.</th><th rowspan="2">Цена продажи</th><th rowspan="2">Сумма</th><th rowspan="2">Срок</th><th rowspan="2">Состояние</th><th rowspan="2">Источник</th></tr>
    <tr>${cols.map(c => `<th>${c}${S.letters[c] === 'silent' ? '<br><span class="muted">нет ответа</span>' : !S.answers[c] ? '<br><span class="spin"></span>' : c === 'Армада' ? '<br><span class="muted">без НДС, досчитано</span>' : ''}</th>`).join('')}<th>Прайс оригинал<br><span class="muted">€ × ${S.origCoef} × курс</span></th><th>Восст. / Б/у<br><span class="muted">отд. коэф. 1,45 / 1,5</span></th></tr>`;
  const body = T.rows.map((r, i) => {
    const low = r.buy != null && r.sale < r.buy;
    const minP = r.minKey ? r.offers[r.minKey].p : null;
    return `<tr class="${low ? 'low' : ''}"><td>${i + 1}</td><td class="mono">${r.pos.art}</td><td>${r.pos.name}</td><td class="num">${r.pos.qty}</td><td>${r.pos.unit}</td>
    ${cols.map(c => { const o = r.offers[c]; if (!o) return `<td class="cell na"></td>`;
      const cls = r.pick === c ? (S.chosen[i] ? 'chosen' : 'min') : '';
      return `<td class="cell ${cls}" data-offer="${i}" data-key="${c}">${fmt0(o.p)}${o.text ? '<span class="t">т</span>' : ''}</td>`; }).join('')}
    <td class="cell ${r.pick === 'orig' ? 'chosen' : ''}" data-offer="${i}" data-key="orig">${fmt0(origPrice(i))}</td>
    ${r.alt ? `<td class="cell ${r.pick === 'alt' ? 'chosen' : ''}" data-offer="${i}" data-key="alt">${fmt0(r.alt.p)}<span class="cond">${r.alt.badge}</span></td>` : '<td class="cell na"></td>'}
    <td class="num"><b>${minP != null ? fmt0(minP) : '—'}</b></td><td class="num">${r.coef ?? '—'}</td><td class="num">${r.sale != null ? fmt(r.sale) : '—'}</td><td class="num">${r.sum != null ? fmt(r.sum) : '—'}</td>
    <td>${r.term || '—'}</td><td>${r.kind || '—'}</td><td>${r.src || '—'}</td></tr>`;
  }).join('');
  const foot = `<tr><td colspan="5"><b>Доставка по поставщику, ₽</b><div class="small muted">вводит администратор, входит в закупку</div></td>
    ${cols.map(c => `<td>${c in S.delivery && S.answers[c] ? `<input class="dl" data-deliv="${c}" value="${S.delivery[c]}" inputmode="decimal" aria-label="Доставка ${c}">` : '<span class="muted small">нет</span>'}</td>`).join('')}<td colspan="9"></td></tr>`;
  return `<div class="box"><div class="box-h"><h2>Свод по сделке 16414</h2>
    <div class="btn-row"><label class="small muted">Коэффициент аналогов <input class="ctl-in adm-in" id="coef" type="number" step="0.05" value="${S.coef}"></label>
    <label class="small muted">Курс € <input class="ctl-in" id="rate" type="number" step="0.1" value="${S.rate}"></label>
    <button class="btn sm" data-act="xlsx-svod">Скачать свод XLSX</button></div></div>
    <p class="lead">Нажмите на любую цену: откроется письмо-источник. Можно выбрать другое предложение — оригинал, аналог, восстановленное. Варианты не сворачиваются в одну цену.</p>
    <div class="tbl" style="overflow:auto"><table class="svod"><thead>${head}</thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>
    <div class="legend"><span><i style="background:var(--g-l);border:1px solid var(--g-b)"></i>минимальная цена в строке</span><span><i style="background:var(--blue-l);border:2px solid var(--blue)"></i>выбрано администратором</span><span><span class="t" style="font-size:10px;background:var(--y-l);border:1px solid var(--y-b);color:var(--y);border-radius:3px;padding:0 3px">т</span> цена пришла текстом</span><span><i style="background:var(--r-l)"></i>продажа ниже закупки</span></div>
    <div class="totals">
      ${[['Закупка', 'мин. цены × кол-во + доставка', T.buy], ['Продажа', 'цена продажи × кол-во', T.sale], ['НДС в продаже', 'продажа × 22/120', T.vatS], ['НДС в закупке', 'закупка × 22/120', T.vatB],
        ['Разница НДС', 'НДС продажи − НДС закупки', T.vatD], ['Налог на прибыль', '(продажа − закупка) × 25/120', T.tax], ['Валовая прибыль', 'продажа − закупка − разница НДС − налог', T.gross, 'hl'], ['Маржа', 'валовая прибыль / продажа', null, 'hl']]
        .map(([l, f, v, c]) => `<div class="tot ${c || ''}"><div class="l">${l}</div><div class="v">${v == null ? fmt(T.gross / T.sale * 100, 1) + ' %' : fmt(v) + ' ₽'}</div><div class="f">${f}</div></div>`).join('')}
    </div><p class="small muted" style="margin-top:8px">Формулы — по методике из прототипа; в проекте заменяются утверждённой методикой бухгалтера. Считаются кодом, не моделью.</p></div>`;
}
function tCheck() {
  if (S.stage < 8) return `<div class="empty">Проверка запустится автоматически после сборки свода.</div>`;
  const list = checkList(), bad = list.some(c => c.ok === 'err'), warns = list.filter(c => c.ok === 'warn').length, done = S.checks >= 11;
  return `<div class="grid2" style="grid-template-columns:1.4fr 1fr"><div class="box"><div class="box-h"><h2>Проверка свода</h2>
    <div class="btn-row">${done ? (bad ? pill('red', 'Есть критическая ошибка') : pill('green', 'Критических ошибок нет')) + pill('yellow', 'замечаний: ' + warns) : pill('blue', `Проверено ${S.checks} из 11`)}</div></div>
    <ul class="checks">${list.map((c, k) => `<li><span class="ic ${k < S.checks ? c.ok : 'pend'}">${k < S.checks ? { ok: '✓', warn: '!', err: '×' }[c.ok] : ''}</span><div><b>${c.t}</b><span class="d">${k < S.checks ? c.d : '…'}</span></div></li>`).join('')}</ul></div>
  <div><div class="box"><div class="box-h"><h2>Подтверждение КП</h2></div>
    ${bad ? `<div class="callout red"><span class="ic">×</span><div class="small"><b>КП заблокировано.</b> Есть строки с продажей ниже закупки. Исправьте коэффициент или выберите другое предложение в своде.</div></div>` :
      `<p class="small">Критических ошибок нет. Цену клиенту утверждает администратор: после подтверждения агент прикрепит свод и КП к сделке и переведёт её в «Готовые КП».</p>`}
    <div class="btn-row adm"><button class="btn pri" data-act="kp" ${!done || bad || S.kpDone ? 'disabled' : ''}>✓ Подтвердить КП</button><button class="btn" data-tab="svod">Открыть свод</button></div>
    ${S.kpDone ? `<p class="small" style="margin-top:10px">${pill('green', `КП v${S.kpVersion} утверждено`)}</p>` : ''}</div>
    <div class="box"><h2 style="margin-bottom:8px">Как считается цена</h2><ul class="small" style="margin:0;padding-left:18px">
      <li>Оригинал Geringhoff: цена прайса в евро × ${S.origCoef} × курс евро. Повторная наценка не начисляется.</li>
      <li>Аналоги и другие поставщики: выбранная цена поставщика × коэффициент ${S.coef}.</li>
      <li>Цены поставщиков приведены к одному виду, с НДС.</li><li>Окончательную цену клиенту утверждает администратор.</li></ul></div>
    <div class="box"><h2 style="margin-bottom:6px">Попробуйте</h2><p class="small muted">Поставьте коэффициент 0,9 в своде — проверка найдёт продажу ниже закупки и заблокирует КП.</p></div></div></div>`;
}
function tKP() {
  if (S.stage < 8) return `<div class="empty">КП формируется после проверки свода.</div>`;
  const T = totals();
  return `<div class="box"><div class="btn-row">${S.kpDone ? pill('green', `Утверждено, v${S.kpVersion} в сделке Б24`) : `<button class="btn pri adm" data-act="kp" ${kpBlocked() || S.checks < 11 ? 'disabled' : ''}>✓ Подтвердить КП</button>`}
    <span class="small muted">Цену клиенту утверждает администратор. Утверждённое КП не перезаписывается — новые ответы дают новую версию.</span>
    <button class="btn sm" data-act="xlsx-kp" style="margin-left:auto">Скачать КП XLSX</button></div></div>
  <div class="kp"><div class="kp-h"><div><div class="logo">DETALION</div><div class="small muted">ООО «Деталион», г. Ставрополь</div></div>
    <div style="text-align:right"><b style="font-size:16px">Коммерческое предложение по сделке 16414</b><div class="small">Бренд: Geringhoff<br>Клиент: ООО «Агро-Юг»<br>Дата: 28.10.2026</div>${S.kpDone ? '<div class="stamp" style="margin-top:6px">УТВЕРЖДЕНО</div>' : ''}</div></div>
  <div class="tbl"><table><thead><tr><th>№</th><th>Артикул</th><th>Наименование</th><th class="num">Кол-во</th><th>Ед.</th><th class="num">Цена с НДС, ₽</th><th class="num">Сумма с НДС, ₽</th><th>Срок</th><th>Оригинал / аналог</th></tr></thead><tbody>
  ${T.rows.map((r, i) => `<tr><td>${i + 1}</td><td class="mono">${r.pos.art}</td><td>${r.pos.name}</td><td class="num">${r.pos.qty}</td><td>${r.pos.unit}</td><td class="num">${r.sale != null ? fmt(r.sale) : '—'}</td><td class="num">${r.sum != null ? fmt(r.sum) : '—'}</td><td>${r.term || '—'}</td><td>${r.kind || '—'}</td></tr>`).join('')}</tbody></table></div>
  <div class="sum">Итого с НДС: <b>${fmt(T.sale)} ₽</b> <span class="muted" style="margin-left:14px">в том числе НДС 22%: ${fmt(T.vatS)} ₽</span></div>
  <p class="small" style="margin-top:14px;border-top:1px solid var(--line);padding-top:10px">Предложение действительно 3 дня. Срок поставки указан до склада в г. Ставрополь.</p></div>
  <p class="small muted" style="margin-top:8px">Файл: КП_16414_Geringhoff_Агро-Юг${S.kpVersion ? '_v' + S.kpVersion : ''}.xlsx — по копии утверждённого шаблона Деталиона.</p>`;
}
const logList = L => L.length ? `<ul class="log">${L.map(e => `<li><span class="tm">${e.t}</span><div><span class="who ${e.cls}">${e.who}:</span> ${esc(e.text)}<div class="bs">Основание: ${esc(e.basis)}</div></div></li>`).join('')}</ul>` : '<div class="empty">Журнал пуст: агент ещё ничего не делал.</div>';

function vCatalogs() {
  const scans = CATS.filter(c => c.t / c.p < 0.1), text = CATS.filter(c => c.t / c.p >= 0.1);
  const pages = CATS.reduce((a, c) => a + c.p, 0), scanPages = scans.reduce((a, c) => a + c.p, 0);
  return `<h1>Каталоги Geringhoff</h1><p class="lead">Аудит 22 каталогов: где агент ищет автоматически, а где нужен OCR или ручной обход. Это реальный прогон по присланным PDF.</p>
  <div class="grid3" style="margin-bottom:14px"><div class="kpi"><div class="v">${CATS.length}</div><div class="l">каталогов, ${fmt0(pages)} страниц</div></div>
    <div class="kpi"><div class="v">${text.length}</div><div class="l">с текстовым слоем — машинный поиск</div></div>
    <div class="kpi"><div class="v" style="color:var(--y)">${scans.length}</div><div class="l">сканов без текста — ${scanPages} стр., нужен OCR</div></div></div>
  <div class="tbl"><table><thead><tr><th>Файл</th><th class="num">Страниц</th><th>Текстовый слой</th><th>Тип</th><th>Артикулы сделки 16414</th></tr></thead><tbody>
  ${CATS.map(c => { const share = c.t / c.p; const sc = share < 0.1; const dup = c.f.startsWith('Geringhoff SunLite_');
    return `<tr><td>${esc(c.f)}</td><td class="num">${c.p}</td><td><div style="display:flex;gap:8px;align-items:center"><div class="bar"><i style="width:${Math.round(share * 100)}%"></i></div><span class="small muted">${c.t} стр.</span></div></td>
    <td>${sc ? pill('yellow', 'скан — OCR') : dup ? pill('grey', 'дубль SunLite 2011') : c.p === 1 ? pill('blue', 'таблица ножей') : pill('green', 'поиск по тексту')}</td>
    <td>${Object.keys(c.hits).map(a => `<span class="art-tag">${a}</span>`).join('') || '<span class="muted small">—</span>'}</td></tr>`; }).join('')}
  </tbody></table></div>
  <p class="small muted" style="margin-top:10px">Около половины страниц в текстовых каталогах — схемы без текста: на них ищется номер узла, а не артикул. Неосмотренный источник никогда не отмечается как проверенный.</p>`;
}
function vSuppliers() {
  return `<h1>Реестр поставщиков</h1><p class="lead">Агент выбирает поставщиков по бренду и категории. Дедупликация по ИНН и email. Реквизиты — условные.</p>
  <div class="btn-row adm" style="margin-bottom:10px"><button class="btn sm" data-act="soon">+ Добавить поставщика</button><button class="btn sm" data-act="soon">Загрузить файл остатков</button></div>
  <div class="tbl"><table><thead><tr><th>Сокращение в своде</th><th>Бренды и категории</th><th>Канал</th><th>Город склада</th><th>НДС</th><th class="num">Отвечает</th><th class="num">Среднее время ответа</th></tr></thead><tbody>
  ${D.suppliers.map(s => `<tr><td><b>${s.key}</b></td><td>${s.brands}</td><td>${s.channel}</td><td>${s.city}</td><td>${s.vat}</td><td class="num">${s.answerRate}</td><td class="num">${s.avgReply}</td></tr>`).join('')}
  <tr><td><b>ИП Герцев И.Н.</b></td><td>Geringhoff, ножи · отдельный источник</td><td>MAX, вручную</td><td>Ставрополь</td><td>без НДС</td><td class="num">—</td><td class="num">—</td></tr></tbody></table></div>`;
}
function vModels() {
  return `<h1>Модели и лимиты</h1><p class="lead">Модель меняется здесь, без переписывания кода. Обработка данных — в России.</p>
  <div class="grid2"><div class="box"><div class="box-h"><h2>Подключённые модели</h2></div>
  <div class="tbl"><table><thead><tr><th>Модель</th><th>Провайдер</th><th>Где обработка</th><th>Задача</th><th>Роль</th></tr></thead><tbody>
  ${D.models.map(m => `<tr><td><b>${m.name}</b><div class="small muted">${m.price}</div></td><td>${m.provider}</td><td>${m.where}</td><td>${m.kind}</td>
    <td>${m.id === S.primary ? pill('blue', 'основная') : m.id === S.reserve ? pill('grey', 'резервная') : m.kind === 'Текст' ? `<span class="adm"><button class="btn sm" data-prim="${m.id}">Сделать основной</button></span>` : pill('green', 'OCR')}</td></tr>`).join('')}</tbody></table></div>
  <div class="btn-row adm" style="margin-top:12px"><button class="btn danger-o" data-act="fail">Сымитировать сбой основной модели</button>${S.failover ? '<button class="btn" data-act="recover">Вернуть основную</button>' : ''}</div></div>
  <div><div class="box"><div class="box-h"><h2>Лимит расходов</h2></div>
    <label class="field">Месячный лимит, ₽<input id="limit" type="number" value="${S.limit}" step="1000"></label>
    <div class="bar" style="margin-top:12px;height:10px"><i style="width:${Math.min(100, (S.spend + 4180) / S.limit * 100)}%"></i></div>
    <p class="small muted">Израсходовано ${fmt(S.spend + 4180)} ₽. При 90% лимита агент предупреждает, при 100% — останавливает обработку новых заявок.</p>
    <dl class="kv" style="margin-top:10px"><dt>Сделка 16414</dt><dd>${fmt(S.spend)} ₽ · ${fmt0(S.tokens)} токенов</dd><dt>Средняя заявка</dt><dd>~140 ₽</dd></dl></div>
    <div class="box"><h2 style="margin-bottom:6px">Если обе модели недоступны</h2><p class="small">Заявки остаются в очереди со статусом «ждёт модель», ничего не теряется. Когда модель вернётся, агент продолжит с того же шага. Внешние письма без модели не формируются.</p></div>
    <div class="box"><h2 style="margin-bottom:6px">Тест моделей (этап 0) и архитектура</h2><p class="small">Одинаковые 20 исторических заявок для каждой модели. Протокол: точность строк и артикулов, ложные совпадения, ручные правки, скорость, ₽ за заявку, место обработки данных.</p>
      <div class="btn-row" style="margin-top:8px"><button class="btn sm pri" data-view="modeltest">Открыть протокол теста →</button><button class="btn sm" data-view="arch">Схема и 152-ФЗ →</button></div></div></div></div>`;
}
function vSettings() {
  return `<h1>Коэффициенты и курсы</h1><p class="lead">Наценка задаётся для бренда, поставщика, состояния, позиции и сделки. Более узкое правило главнее общего.</p>
  <div class="grid2"><div class="box"><div class="box-h"><h2>Коэффициенты</h2></div><div class="tbl"><table><thead><tr><th>Уровень</th><th>Правило</th><th class="num">Коэф.</th></tr></thead><tbody>
    <tr><td>Бренд</td><td>Geringhoff, оригинал (от цены € прайса)</td><td class="num">${S.origCoef}</td></tr>
    <tr><td>Бренд</td><td>Geringhoff, аналоги</td><td class="num">${S.coef}</td></tr>
    <tr><td>Состояние</td><td>Восстановленное</td><td class="num">1,45</td></tr><tr><td>Состояние</td><td>Б/у</td><td class="num">1,5</td></tr>
    <tr><td>Поставщик</td><td>Армада (без НДС)</td><td class="num">1,3</td></tr><tr><td>Сделка</td><td>16414 — переопределение</td><td class="num muted">нет</td></tr></tbody></table></div></div>
  <div><div class="box"><div class="box-h"><h2>Курсы ЦБ РФ</h2><span class="small muted">обновляются утром</span></div><div class="tbl"><table><thead><tr><th>Валюта</th><th class="num">Курс ЦБ</th><th class="num">Надбавка</th><th>Дата</th></tr></thead><tbody>
    <tr><td>EUR</td><td class="num">${fmt(S.rate)}</td><td class="num">0%</td><td>28.10.2026</td></tr><tr><td>USD</td><td class="num">81,40</td><td class="num">0%</td><td>28.10.2026</td></tr><tr><td>CNY</td><td class="num">11,32</td><td class="num">1%</td><td>28.10.2026</td></tr></tbody></table></div></div>
  <div class="box adm"><div class="box-h"><h2>Отказоустойчивость</h2></div><p class="small">Каждый шаг заявки записывается в базу до выполнения. После перезапуска агент продолжает с последнего шага, а письмо с тем же ключом события повторно не уйдёт.</p>
    <button class="btn" data-act="crash">Сымитировать перезапуск сервера</button></div></div></div>`;
}
function vAnalytics() {
  return `<h1>Показатели</h1><p class="lead">Для руководителя: скорость, качество и причины остановок. Данные пилота — иллюстративные.</p>
  <div class="grid3" style="grid-template-columns:repeat(4,1fr);margin-bottom:14px">
    <div class="kpi"><div class="v">38 мин</div><div class="l">от заявки до свода (было ~1 раб. день)</div></div>
    <div class="kpi"><div class="v">97,6%</div><div class="l">строк распознано без правки</div></div>
    <div class="kpi"><div class="v">0</div><div class="l">повторных писем · потерянных заявок</div></div>
    <div class="kpi"><div class="v">142 ₽</div><div class="l">средняя стоимость заявки (модели)</div></div></div>
  <div class="grid2"><div class="box"><div class="box-h"><h2>Причины остановок за неделю</h2></div><div class="tbl"><table><tbody>
    <tr><td>Ждёт подтверждения рассылки</td><td class="num">14</td></tr><tr><td>Неразборчивая строка — вопрос менеджеру</td><td class="num">6</td></tr>
    <tr><td>Узел в сборе вместо детали</td><td class="num">3</td></tr><tr><td>Продажа ниже закупки</td><td class="num">2</td></tr><tr><td>Нет ответа поставщиков к сроку</td><td class="num">2</td></tr></tbody></table></div></div>
  <div class="box"><div class="box-h"><h2>Поставщики: отвечают и выигрывают</h2></div><div class="tbl"><table><thead><tr><th>Поставщик</th><th class="num">Отвечает</th><th class="num">Мин. цена в строке</th></tr></thead><tbody>
    ${D.suppliers.map((s, k) => `<tr><td>${s.key}</td><td class="num">${s.answerRate}</td><td class="num">${['4%', '41%', '38%', '12%', '5%'][k]}</td></tr>`).join('')}</tbody></table></div></div></div>`;
}
function vJournal() { return `<h1>Журнал действий</h1><p class="lead">Каждый шаг: действие, время и данные, на которых оно основано.</p><div class="box">${logList(S.log)}</div>`; }

/* ---------- XLSX ---------- */
function download(kind) {
  if (!window.XLSX) { toast('Библиотека XLSX не загрузилась — нужен интернет', 'r'); return; }
  const T = totals(), wb = XLSX.utils.book_new();
  if (kind === 'kp') {
    const aoa = [['ООО «Деталион», г. Ставрополь'], [`Коммерческое предложение по сделке 16414`], ['Бренд: Geringhoff', '', 'Клиент: ООО «Агро-Юг»', '', 'Дата: 28.10.2026'], [],
      ['№', 'Артикул', 'Наименование', 'Кол-во', 'Ед.', 'Цена с НДС, руб.', 'Сумма с НДС, руб.', 'Срок', 'Оригинал / аналог'],
      ...T.rows.map((r, i) => [i + 1, r.pos.art, r.pos.name, r.pos.qty, r.pos.unit, r.sale, { f: `D${i + 6}*F${i + 6}` }, r.term, r.kind]),
      [], ['', '', '', '', '', 'Итого с НДС:', { f: `SUM(G6:G${5 + T.rows.length})` }], ['', '', '', '', '', 'в т.ч. НДС 22%:', { f: `G${7 + T.rows.length}*22/120` }]];
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 4 }, { wch: 10 }, { wch: 22 }, { wch: 8 }, { wch: 5 }, { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws, 'КП'); XLSX.writeFile(wb, `КП_16414_Geringhoff_Агро-Юг${S.kpVersion ? '_v' + S.kpVersion : ''}.xlsx`);
  } else {
    const cols = D.suppliers.map(s => s.key);
    const aoa = [['Свод по сделке 16414 · Geringhoff · ООО «Агро-Юг»'], [], ['№', 'Артикул', 'Наименование', 'Кол-во', 'Ед.', ...cols, 'Оригинал', 'Мин. цена', 'Коэф.', 'Цена продажи', 'Сумма', 'Срок', 'Ори/аналог', 'Источник'],
      ...T.rows.map((r, i) => [i + 1, r.pos.art, r.pos.name, r.pos.qty, r.pos.unit, ...cols.map(c => r.offers[c]?.p ?? ''), origPrice(i), r.minKey ? r.offers[r.minKey].p : '', r.coef ?? '', r.sale, r.sum, r.term, r.kind, r.src])];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Свод'); XLSX.writeFile(wb, 'Свод_16414_Geringhoff.xlsx');
  }
  log('Агент', `Выгрузил ${kind === 'kp' ? 'КП' : 'свод'} в XLSX`, 'Копия утверждённого шаблона');
}

/* ---------- События ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-view],[data-open],[data-tab],[data-tabk],[data-act],[data-cat],[data-offer],[data-pick],[data-prim],[data-speed],#btn-pause,#btn-stop,#b-unstop,#b-unpause,#btn-reset');
  if (!t) return;
  const d = t.dataset;
  if (d.view) { S.view = d.view; render(); $('#main').scrollTop = 0; return; }
  if (d.open) {
    const id = +d.open;
    if (id === 16414) { S.view = 'deal'; render(); }
    else if (id === 16431) { S.view = 'deal2'; render(); }
    else if (id === 16429) {
      openModal(`<div class="modal-h"><h2>Сделка 16429 · 284 строки частями (ТЗ п. 3)</h2><button class="x" data-close>×</button></div>
        <p class="lead">Заявки до 300 строк разбиваются на пакеты по 50 позиций, чтобы модель не теряла хвост таблицы и продолжала с последнего пакета после сбоя.</p>
        <div class="tbl"><table><thead><tr><th>Пакет</th><th>Строки исходного файла</th><th>Статус</th><th>Сверка полноты</th></tr></thead><tbody>
        <tr><td><b>Пакет 1</b></td><td>1–50</td><td>${pill('green', 'записан в БД')}</td><td>50 из 50 · порядок сохранён</td></tr>
        <tr><td><b>Пакет 2</b></td><td>51–100</td><td>${pill('green', 'записан в БД')}</td><td>50 из 50 · 2 дубля связаны для запроса</td></tr>
        <tr><td><b>Пакет 3</b></td><td>101–150</td><td>${pill('green', 'записан в БД')}</td><td>50 из 50 · порядок сохранён</td></tr>
        <tr><td><b>Пакет 4</b></td><td>151–200</td><td>${pill('green', 'записан в БД')}</td><td>49 распознано · 1 вопрос менеджеру</td></tr>
        <tr><td><b>Пакет 5</b></td><td>201–250</td><td>${pill('blue', 'проверка каталогов…')} <span class="spin"></span></td><td>50 из 50 разобрано</td></tr>
        <tr><td><b>Пакет 6</b></td><td>251–284</td><td>${pill('grey', 'в очереди')}</td><td>ожидает (34 строки)</td></tr></tbody></table></div>
        <div class="callout green" style="margin-top:12px"><span class="ic">✓</span><div class="small"><b>Контрольная сумма строк:</b> в исходном файле 284 непустых позиции → сумма по пакетам 50×5 + 34 = <b>284</b>. При перезапуске сервера пакеты 1–4 повторно в LLM не отправляются.</div></div>`);
    } else toast(`Сделка ${id} — иллюстративная строка очереди. Открываются 16414, 16431 и 16429`);
    return;
  }
  if (d.tab) { S.tab = d.tab; render(); return; }
  if (d.tabk) { const map = ['zayavka', 'pos', 'pos', 'src', 'mail', 'mail', 'mail', 'svod', 'check', 'kp']; S.tab = map[+d.tabk]; render(); return; }
  if (d.cat != null) { showCatalog(+d.cat, d.mode || 'table'); return; }
  if (d.offer != null) { showOffer(+d.offer, d.key); return; }
  if (d.pick != null) {
    if (d.key) S.chosen[+d.pick] = d.key; else delete S.chosen[+d.pick];
    const p = D.positions[+d.pick], alt = D.altOffers && D.altOffers[+d.pick];
    const pickLabel = d.key === 'orig' ? 'Оригинал Geringhoff' : d.key === 'alt' && alt ? `${alt.kind} (${alt.src})` : d.key;
    log('Администратор', d.key ? `Выбрал для ${p.art} предложение «${pickLabel}»` : `Вернул для ${p.art} минимальную цену аналога`, 'Ручной выбор в своде', 'u');
    if (S.kpDone) { S.kpDone = false; S.waiting = 'kp'; toast('Утверждённое КП не меняется — после подтверждения выйдет новая версия'); }
    closeModal(); render(); return;
  }
  if (d.prim) { S.reserve = S.primary; S.primary = d.prim; S.active = d.prim; S.failover = false; log('Администратор', `Сменил основную модель на ${model().name}`, 'Панель «Модели и лимиты»', 'u'); toast(`Основная модель: ${model().name}`, 'g'); render(); return; }
  if (d.speed) { S.speed = +d.speed; render(); return; }
  if (t.id === 'btn-pause' || t.id === 'b-unpause') { S.paused = !S.paused; log('Администратор', S.paused ? 'Поставил рассылку на паузу' : 'Снял паузу рассылки', 'Кнопка в шапке панели', 'u'); render(); return; }
  if (t.id === 'btn-stop' || t.id === 'b-unstop') { S.stopped = !S.stopped; log(S.stopped ? 'Администратор' : 'Администратор', S.stopped ? 'Общий стоп: остановлены все внешние действия и обработка' : 'Снял общий стоп, агент продолжает с того же шага', 'Кнопка «Общий стоп»', 's'); toast(S.stopped ? 'Всё остановлено. Очередь сохранена' : 'Работа продолжена', S.stopped ? 'r' : 'g'); render(); return; }
  if (t.id === 'btn-reset') { S = fresh(); tasks = []; closeModal(); render(); toast('Демо сброшено'); return; }
  switch (d.act) {
    case 'start': start(); break;
    case 'mail': confirmMail(); break;
    case 'reject': log('Администратор', 'Отклонил рассылку — письма не отправлены', 'Кнопка «Отклонить»', 'u'); toast('Рассылка отклонена. Отредактируйте список и подтвердите снова'); render(); break;
    case 'regen': later(900, () => { tick(1); log('Агент', 'Пересобрал письма поставщикам', 'Команда «Перезапустить»'); toast('Письма пересобраны'); render(); }); toast('Агент пересобирает письма…'); break;
    case 'kp': confirmKP(); break;
    case 'letter': showOffer(D.offers.findIndex(o => o[d.s] != null), d.s); break;
    case 'gerzev': toast('В проекте: форма ввода цены и срока от ИП Герцева с отметкой «проверено сотрудником»'); break;
    case 'soon': toast('В демо не реализовано — показывает состав экрана'); break;
    case 'xlsx-kp': download('kp'); break;
    case 'xlsx-svod': download('svod'); break;
    case 'rawfile': openModal(`<div class="modal-h"><h2>заявка.xlsx — как прислал менеджер</h2><button class="x" data-close>×</button></div>
      <div class="tbl"><table><thead><tr><th>A</th><th>B</th><th>C</th><th>D</th></tr></thead><tbody>
      <tr><td>1</td><td>501251 нож подрез.</td><td>300</td><td>шт</td></tr><tr><td>2</td><td>противорежущий нож 501839</td><td>100</td><td>шт.</td></tr>
      <tr><td>3</td><td>Сальник 041193 (17х40)</td><td>150</td><td>шт</td></tr><tr><td>4</td><td>Нож 501060</td><td>300</td><td>штук</td></tr>
      <tr><td>5</td><td>501059 втулка</td><td>50</td><td></td></tr><tr><td>6</td><td>манжета 041197</td><td>50</td><td>шт</td></tr>
      <tr><td>7</td><td>Кольцо резин. 041227</td><td>50</td><td>шт</td></tr><tr><td>8</td><td>Кольцо резин. 041196</td><td>50</td><td>шт</td></tr></tbody></table></div>
      <p class="small muted" style="margin-top:10px">Агент приводит названия и единицы к единому виду, но сохраняет исходный порядок и количество. Пустая единица в строке 5 взята из каталога.</p>`); break;
    case 'fail':
      S.active = S.reserve; S.failover = true;
      log('Агент', `Основная модель не ответила 3 раза подряд — переключился на резервную ${model().name}. Заявки продолжают обработку`, 'Автоматическое переключение по таймауту', 's');
      toast(`Сбой основной модели. Работаем на ${model().name}`, 'r'); render(); break;
    case 'recover': S.active = S.primary; S.failover = false; log('Агент', `Основная модель снова доступна — вернулся на ${model().name}`, 'Проверка доступности раз в минуту'); render(); break;
    case 'crash':
      openModal(`<div class="modal-h"><h2>Перезапуск сервера</h2><button class="x" data-close>×</button></div><div id="crash-out"><p><span class="spin"></span> Сервер перезапускается…</p></div>`);
      setTimeout(() => { const o = $('#crash-out'); if (o) o.innerHTML = `<div class="callout green"><span class="ic">✓</span><div><b>Восстановлено за 14 секунд</b><div class="small">Сделка 16414 продолжена с шага «${S.stage >= 0 ? D.steps[S.stage] : 'Новая'}». Писем отправлено повторно: 0. Потерянных заявок: 0.</div></div></div><button class="btn" data-close>Закрыть</button>`;
        log('Агент', `Перезапуск сервера: очередь восстановлена, сделка 16414 продолжена с шага «${S.stage >= 0 ? D.steps[S.stage] : 'Новая'}», дублей писем 0`, 'Журнал шагов в PostgreSQL, ключи идемпотентности'); render(); }, 1800); break;
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.rcpt) { S.recipients[t.dataset.rcpt] = t.checked; return; }
  if (t.id === 'role') { S.role = t.value; if (t.value === 'head') S.view = 'analytics'; render(); toast({ admin: 'Администратор: все действия', manager: 'Менеджер: только чтение статуса', head: 'Руководитель: показатели и журнал' }[t.value]); return; }
  if (t.id === 'coef') { const v = parseFloat(String(t.value).replace(',', '.')); if (v > 0) { S.coef = v; log('Администратор', `Изменил коэффициент аналогов на ${v}`, 'Свод сделки 16414', 'u'); if (S.kpDone) { S.kpDone = false; S.waiting = 'kp'; } render(); } return; }
  if (t.id === 'rate') { const v = parseFloat(String(t.value).replace(',', '.')); if (v > 0) { S.rate = v; log('Администратор', `Задал курс € ${v}`, 'Свод сделки 16414', 'u'); render(); } return; }
  if (t.id === 'limit') { S.limit = +t.value || S.limit; render(); return; }
  if (t.dataset.deliv) { S.delivery[t.dataset.deliv] = parseFloat(String(t.value).replace(',', '.')) || 0; render(); return; }
});

window.APP = { get S() { return S; }, D, later, tick, log, spend, model, toast, openModal, closeModal, pill, fmt, fmt0, esc, render };
render();
})();
