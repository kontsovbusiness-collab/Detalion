/* Демо-панель «Агент снабжения» ООО «Деталион». Всё работает в браузере, без сервера. */
(() => {
const D = window.DATA, CATS = window.CATALOGS || [];
const $ = (s, r = document) => r.querySelector(s);
const fmt = (n, d = 2) => n == null ? '' : Number(n).toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmt0 = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- Состояние ---------- */
const defMailSubj = 'Запрос КП №2610-04 — Geringhoff';
const defMailBody = () => `Просим указать цену, наличие и срок поставки до склада г. Ставрополь:\n\n${D.positions.map((p, i) => `${i + 1}. ${p.art}  ${p.name} — ${p.qty} ${p.unit}`).join('\n')}\n\nТребуемые параметры: оригинал / аналог, учёт НДС, срок отгрузки.\nСрок приёма ответов: до 28.10.2026 17:00.\n\nОтдел снабжения ООО «Деталион»`;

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
  coef: 1.3, origCoef: 1.285, restoreCoef: 1.45, usedCoef: 1.5,
  supCoef: { 'Армада': 1.3 }, dealCoef: null,
  lowTierOn: false, lowTierMax: 100, lowTierCoef: 3.0, customRules: [],
  rate: D.eurRate,
  rates: { EUR: { cbr: D.eurRate, markup: 0 }, USD: { cbr: 81.4, markup: 0 }, CNY: { cbr: 11.32, markup: 1 } },
  tourHold: false, tourManualNav: false,
  delivery: { 'Крамп': 0, 'Ойл': 0, 'Армада': 0 },
  checks: 0,            // сколько правил проверки пройдено
  kpVersion: 0, kpDone: false,
  log: [], clock: new Date(2026, 9, 27, 10, 42),
  stopped: false, paused: false,
  primary: 'ygpt', reserve: 'qwen', active: 'ygpt', failover: false,
  spend: 0, limit: 15000, tokens: 0,
  role: 'admin', speed: 1,
  geq: null, ackChecks: {},
  mailSubj: defMailSubj, mailBody: null, mailEdit: false, mailEdited: false, mailOpen: false,
  openTabs: ['deal', 'deal2'], hlRow: null, gerzev: null, maxOpen: false,
  ...(window.EXTRA_STATE ? window.EXTRA_STATE() : {}),
});
let S = fresh();

/* ---------- Планировщик с учётом скорости и стопа ---------- */
let tasks = [];
const later = (ms, fn, mailOnly = false) => tasks.push({ left: ms, fn, mailOnly });
setInterval(() => {
  if (S.stopped || S.tourHold) return;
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
  if (S.gerzev && S.gerzev.items[i]) o['ИП Герцев'] = S.gerzev.items[i];
  return o;
}
const origPrice = i => Math.round(D.eurPrice[i] * (S.dealCoef ?? S.origCoef) * S.rate * 100) / 100;
function resolveAnalogCoef(pos, pick, buy) {
  for (const r of S.customRules) {
    if (r.kind === 'art' && r.cond === pos.art) return r.coef;
    if (r.kind === 'sup' && r.cond === pick) return r.coef;
  }
  if (S.dealCoef != null) return S.dealCoef;
  if (S.lowTierOn && buy != null && buy <= S.lowTierMax) return S.lowTierCoef;
  if (S.supCoef && S.supCoef[pick] != null && S.supCoef[pick] !== S.coef) return S.supCoef[pick];
  return S.coef;
}
function calcRow(i) {
  const pos = D.positions[i], offers = rowOffers(i), alt = D.altOffers && D.altOffers[i];
  const keys = Object.keys(offers);
  let minKey = null;
  keys.forEach(k => { if (minKey == null || offers[k].p < offers[minKey].p) minKey = k; });
  let pick = S.chosen[i] || minKey || (i !== 2 ? 'orig' : null);
  let buy = null, sale = null, coef = null, src = '—', kind = 'нет предложений', term = '—', date = '—', vat = '—';
  if (pick === 'orig') {
    sale = origPrice(i); coef = S.dealCoef ?? S.origCoef; src = 'Прайс Geringhoff'; kind = 'Оригинал'; term = '4-6 недель'; date = '28.10.2026'; vat = 'с НДС';
  } else if (pick === 'alt' && alt) {
    buy = alt.p; coef = S.dealCoef ?? (alt.kind === 'Восстановленное' ? S.restoreCoef : S.usedCoef); sale = Math.round(buy * coef * 100) / 100;
    src = alt.src; kind = alt.kind; term = alt.term; date = alt.date; vat = 'с НДС';
  } else if (pick && offers[pick]) {
    const off = offers[pick], def = D.supplierDefaults[pick];
    buy = off.p; coef = resolveAnalogCoef(pos, pick, buy); sale = Math.round(buy * coef * 100) / 100;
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
  T.rows.forEach(r => Object.entries(r.offers).forEach(([k, o]) => o.text && texted.push(`${k}: ${r.pos.art} («${o.text}»)`)));
  return [
    { ok: noprice.length ? 'err' : 'ok', t: 'Полнота строк и расценки', d: noprice.length ? `Нет цены: ${noprice.map(r => r.pos.art).join(', ')} — выпуск КП заблокирован` : `${D.positions.length} из ${D.positions.length} поз., порядок исходной заявки сохранён` },
    { ok: 'ok', t: 'Верификация артикулов', d: '8/8 подтверждены (прайс Geringhoff 2026, каталог Rota Disc 2008)' },
    { ok: asm.length ? 'warn' : 'ok', t: 'Составная позиция в каталоге (Pos. 9–14)', d: asm.length ? `501059: в таблице узла 51/061 пометка «Pos. 9–14» — требуется контроль комплектности у поставщика` : 'Не выявлено' },
    { ok: texted.length ? 'warn' : 'ok', t: 'Нечисловой формат цен в ответах', d: texted.length ? `${texted.length} знач. (${texted.join('; ')}) → приведены к числу, метка «т»` : 'Не выявлено' },
    { ok: low.length ? 'err' : 'ok', t: 'Контроль маржинальности (продажа ≥ закупки)', d: low.length ? `Убыток в ${low.length} поз.: ${low.map(r => r.pos.art).join(', ')}. Выпуск КП заблокирован` : 'Выполнено по всем позициям' },
    { ok: 'warn', t: 'Остатки склада 1С', d: 'Выгрузка от 27.10.2026 07:00: свободный остаток 0 шт.' },
    { ok: 'ok', t: 'Статус аналогов', d: 'Неподтверждённых кроссов в КП: 0' },
    { ok: 'ok', t: 'Проверка дублей', d: '041227 (35×2) ≠ 041196 (20×2) — разные типоразмеры' },
    { ok: 'ok', t: 'Контрольный пересчёт итогов', d: `Расхождение сумм и налогов: 0,00 ₽` },
    { ok: 'ok', t: 'Кросс-проверка резервной моделью', d: `${D.models.find(m => m.id === S.reserve).name}: расхождений с правилами нет` },
  ];
}
const kpBlocked = () => checkList().some(c => c.ok === 'err');

/* ---------- Сценарий работы агента ---------- */
function start() {
  if (S.stage >= 0) return;
  S.stage = 0; S.view = 'deal'; S.tab = 'zayavka';
  log('Система', 'Б24: сделка №16414 принята в обработку (стадия → «В работе у снабжения»)', 'Опрос Б24 REST · интервал 60 с');
  render();
  later(1500, () => { tick(1); S.stage = 1; if (!S.tourManualNav) S.tab = 'pos';
    log('Парсер', 'Вложение заявка.xlsx прочитано: лист «Заявка», строк: 8', 'Сделка №16414 · вложение #1'); render(); parseNext(); });
}
function parseNext() {
  if (S.shown < D.positions.length) {
    later(450, () => { S.shown++; spend(1.6, 900); render(); parseNext(); });
  } else {
    tick(1); log('Парсер', `Разбор завершён: 8/8 строк. Срочность: обычная. Дедлайн: 29.10.2026 17:00`, 'Сверка количества строк · правило дедлайна по умолчанию 17:00');
    S.stage = 2; render(); later(600, checkNext);
  }
}
function checkNext() {
  if (S.checked < D.positions.length) {
    S.checked++; spend(2.4, 1400); render(); later(550, checkNext);
  } else {
    tick(4); log('Каталог', 'Верифицировано 8/8 артикулов (узлы 51/045, 51/061). По 501059 отмечено примечание «Pos. 9–14»', 'Прайс Geringhoff 2026 · Rota Disc 2008, стр. 53, 55');
    S.stage = 3; if (!S.tourManualNav) S.tab = 'src'; render(); later(700, srcNext);
  }
}
function srcNext() {
  if (S.srcDone < 5) { S.srcDone++; render(); later(650, srcNext); }
  else {
    tick(5); log('Источники', 'Опрос 5 каналов: 1С — 0; восст. — нет данных (6 поз.); произв. — 501251, 501060; MAX (Герцев) — черновик; внешние — 5 пост.', '1С 27.10 07:00 · прайс цеха · номенклатура производства · реестр поставщиков');
    tick(6); log('Почта', 'Сформировано 5 черновиков запросов. Ожидается подтверждение отправки', 'Реестр поставщиков · бренд Geringhoff');
    S.stage = 4; S.waiting = 'mail'; if (!S.tourManualNav) S.tab = 'mail';
    D.suppliers.forEach(s => S.letters[s.key] = 'draft');
    render(); toast('Требуется подтверждение рассылки (№16414)');
  }
}
function confirmMail() {
  if (S.paused || S.stopped) { toast('Отправка заблокирована: активна пауза рассылки', 'r'); return; }
  const list = D.suppliers.filter(s => S.recipients[s.key]);
  if (!list.length) { toast('Не выбран ни один получатель', 'r'); return; }
  openModal(`<div class="modal-h"><h2>Подтверждение списка получателей</h2><button class="x" data-close>×</button></div>
    <p class="lead">Отправитель и BCC: <b>snab@detali-on.ru</b>. Повторная отправка по данному ключу события блокируется.</p>
    <div class="tbl"><table><thead><tr><th>Поставщик</th><th>Email</th><th>Позиций</th></tr></thead><tbody>
    ${list.map(s => `<tr><td><b>${s.key}</b></td><td class="muted">zakaz@${translit(s.key)}.ru</td><td>8</td></tr>`).join('')}</tbody></table></div>
    <div class="btn-row" style="margin-top:14px"><button class="btn pri" id="m-send">Отправить (${list.length})</button><button class="btn" data-close>Отмена</button></div>`);
  $('#m-send').onclick = () => { closeModal(); sendMail(list); };
}
function sendMail(list) {
  S.waiting = null; S.stage = 5;
  D.suppliers.forEach(s => { if (!S.recipients[s.key]) S.letters[s.key] = 'skip'; });
  tick(3); log('Администратор', `Утверждён список рассылки (${list.length}): ${list.map(s => s.key).join(', ')}`, 'Подтверждение получателей · заявка №16414', 'u');
  render();
  list.forEach((s, k) => later(400 + k * 350, () => {
    S.letters[s.key] = 'sent'; tick(1);
    log('SMTP', `Отправлено → ${s.key} (8 поз.)`, 'From/BCC: snab@detali-on.ru · IMAP Sent · Б24');
    render();
    if (k === list.length - 1) { S.stage = 6; S.tab = 'mail'; render(); awaitAnswers(list); }
  }, true));
}
function awaitAnswers(list) {
  list.forEach(s => {
    if (s.delay == null) {
      later(5200, () => { S.letters[s.key] = 'reminder'; log('SMTP', `Напоминание отправлено → ${s.key}`, 'Таймер 50% срока ответа'); render(); }, true);
      later(8600, () => { if (S.letters[s.key] !== 'answered') { S.letters[s.key] = 'silent'; log('Почта', `${s.key}: истёк срок ожидания → статус «Нет ответа»`, 'Регламент п. 5'); render(); maybeSvod(list); } });
    } else {
      later(s.delay, () => {
        S.letters[s.key] = 'answered'; S.answers[s.key] = true; tick(47); spend(3.1, 2100);
        const extra = s.key === 'Армада' ? ' · начислен НДС 22%' : s.key === 'Ойл' ? ' · 2 знач. приведены из текста' : '';
        log('Парсер', `Входящий ответ ← ${s.key}: цен ${D.offers.filter(o => o[s.key] != null).length}/8${extra}`, `IMAP Re: Запрос КП №2610-04 · ${model().name}`);
        render(); maybeSvod(list);
      });
    }
  });
}
function maybeSvod(list) {
  if (S.stage !== 6) return;
  if (!list.every(s => ['answered', 'silent'].includes(S.letters[s.key]))) return;
  later(800, () => {
    tick(2); S.stage = 7; if (!S.tourManualNav) S.tab = 'svod';
    log('Расчёт', 'Сформирован свод (шаблон Свод_Geringhoff.xlsx). Защищённый диапазон G2:L3 без изменений', 'Контроль SHA-256 защищённых ячеек');
    render(); later(1200, runChecks);
  });
}
function runChecks() {
  S.stage = 8; S.checks = 0; if (!S.tourManualNav) S.tab = 'check'; render();
  const step = () => { const tot = checkList().length; if (S.checks < tot) { S.checks++; render(); later(350, step); } else {
    tick(2); const cl = checkList(), bad = cl.some(c => c.ok === 'err'), warns = cl.filter(c => c.ok === 'warn').length;
    log('Валидатор', bad ? 'Выпуск КП заблокирован: критическая ошибка' : `Проверка пройдена (ошибок: 0, предупреждений: ${warns}). Ожидается утверждение КП`, 'Правила валидации + резервная LLM');
    S.waiting = 'kp'; render(); toast('Проверка завершена · требуется утверждение КП');
  } };
  later(400, step);
}
function confirmKP() {
  if (kpBlocked()) { toast('КП заблокировано: продажа ниже закупки', 'r'); return; }
  if (S.stopped) { toast('Активен общий стоп', 'r'); return; }
  S.kpVersion++; S.kpDone = true; S.waiting = null; S.stage = 9; S.tab = 'kp';
  tick(4); log('Администратор', `Утверждено КП v${S.kpVersion} на сумму ${fmt(totals().sale)} ₽`, 'Заявка №16414', 'u');
  tick(1); log('Система', `Выгружено КП_16414_Geringhoff_Агро-Юг_v${S.kpVersion}.xlsx → сделка Б24 №16414 (стадия «Готовые КП») и Яндекс Диск`, 'Б24 REST · /Сделки/16414/');
  render(); toast(`КП v${S.kpVersion} выгружено в Б24`, 'g');
}
const translit = s => ({ 'Ландт': 'landt', 'Крамп': 'kramp', 'Ойл': 'oil-agro', 'Армада': 'armada-zip', 'Новое звено': 'nzveno' }[s] || 'supplier');

/* ---------- Модалки и просмотрщик изображений (Zoom / Pan) ---------- */
function openModal(html, wide) { $('#modal-body').className = 'modal' + (wide ? ' wide' : ''); $('#modal-body').innerHTML = html; $('#modal').hidden = false; }
function closeModal() { $('#modal').hidden = true; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });

const ZV = { z: 1, x: 0, y: 0, drag: false, lx: 0, ly: 0, moved: false };
function applyZoom() {
  $('#zv-stage').style.transform = `translate(${ZV.x}px, ${ZV.y}px) scale(${ZV.z})`;
  $('#zv-pct').textContent = Math.round(ZV.z * 100) + '%';
}
function resetZoomPos() {
  const cv = $('#zv-canvas'), st = $('#zv-stage');
  ZV.z = 1; ZV.x = Math.round((cv.clientWidth - st.offsetWidth) / 2); ZV.y = Math.round((cv.clientHeight - st.offsetHeight) / 2);
  applyZoom();
}
function zoomAt(factor, mx, my) {
  const nz = Math.min(6, Math.max(0.4, ZV.z * factor));
  const px = (mx - ZV.x) / ZV.z, py = (my - ZV.y) / ZV.z;
  ZV.x = mx - px * nz; ZV.y = my - py * nz; ZV.z = nz;
  applyZoom();
}
function openZoom(boxEl, initFactor = 1) {
  const lb = $('#lightbox'), st = $('#zv-stage');
  st.innerHTML = boxEl.innerHTML;
  lb.hidden = false;
  const init = () => { resetZoomPos(); if (initFactor !== 1) { const cv = $('#zv-canvas'); zoomAt(initFactor, cv.clientWidth / 2, cv.clientHeight / 2); } };
  const im = st.querySelector('img');
  if (im && !im.complete) im.onload = init; else requestAnimationFrame(init);
}
function closeZoom() { $('#lightbox').hidden = true; ZV.drag = false; ptrs.clear(); }

document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#lightbox').hidden) closeZoom(); else if (document.body.classList.contains('nav-open')) closeMobNav(); else closeModal(); } });
document.addEventListener('click', e => {
  const zb = e.target.closest('[data-zv]');
  if (zb) {
    const cv = $('#zv-canvas'), cx = cv.clientWidth / 2, cy = cv.clientHeight / 2, v = zb.dataset.zv;
    if (v === 'x') closeZoom(); else if (v === '1') resetZoomPos(); else zoomAt(v === '+' ? 1.25 : 0.8, cx, cy);
    return;
  }
  const zoomable = e.target.closest('.cat-view, .ph');
  if (zoomable && !e.target.closest('#lightbox')) { openZoom(zoomable); }
});
document.addEventListener('wheel', e => {
  const lb = $('#lightbox');
  if (!lb.hidden) {
    e.preventDefault();
    const r = $('#zv-canvas').getBoundingClientRect();
    zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top);
    return;
  }
  const zoomable = e.target.closest('.cat-view, .ph');
  if (e.ctrlKey && zoomable) { e.preventDefault(); openZoom(zoomable, e.deltaY < 0 ? 1.35 : 1); }
}, { passive: false });
const ptrs = new Map();
let pinchDist = 0, lastTap = 0;
$('#zv-canvas').addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  $('#zv-canvas').setPointerCapture(e.pointerId);
  if (ptrs.size === 1) {
    ZV.drag = true; ZV.moved = false; ZV.lx = e.clientX; ZV.ly = e.clientY;
    $('#zv-canvas').classList.add('drag');
  } else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    pinchDist = Math.hypot(b.x - a.x, b.y - a.y); ZV.moved = true;
  }
});
$('#zv-canvas').addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(b.x - a.x, b.y - a.y);
    if (pinchDist > 8 && d > 8) {
      const r = $('#zv-canvas').getBoundingClientRect();
      zoomAt(d / pinchDist, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      pinchDist = d;
    }
    return;
  }
  if (!ZV.drag) return;
  const dx = e.clientX - ZV.lx, dy = e.clientY - ZV.ly;
  if (Math.abs(dx) + Math.abs(dy) > 4) ZV.moved = true;
  ZV.x += dx; ZV.y += dy; ZV.lx = e.clientX; ZV.ly = e.clientY; applyZoom();
});
const endPtr = e => {
  ptrs.delete(e.pointerId);
  if (ptrs.size === 1) { const [p] = [...ptrs.values()]; ZV.lx = p.x; ZV.ly = p.y; return; }
  if (!ZV.drag) return;
  ZV.drag = false; $('#zv-canvas').classList.remove('drag');
  if (!ZV.moved && e.pointerType !== 'mouse') {
    const now = Date.now();
    if (now - lastTap < 320) {
      const r = $('#zv-canvas').getBoundingClientRect();
      if (Math.abs(ZV.z - 1) < 0.1) zoomAt(2.5, e.clientX - r.left, e.clientY - r.top); else resetZoomPos();
      lastTap = 0; return;
    }
    lastTap = now;
  } else if (!ZV.moved && e.target.id === 'zv-canvas') closeZoom();
};
$('#zv-canvas').addEventListener('pointerup', endPtr);
$('#zv-canvas').addEventListener('pointercancel', endPtr);
$('#zv-canvas').addEventListener('dblclick', e => {
  const r = $('#zv-canvas').getBoundingClientRect();
  if (Math.abs(ZV.z - 1) < 0.1) zoomAt(2.5, e.clientX - r.left, e.clientY - r.top); else resetZoomPos();
});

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
        ${p.assembly ? `<div class="callout" style="margin-top:12px"><span class="ic">⚠</span><div class="small"><b>Примечание каталога: Pos. 9–14</b><br>В графе D указан диапазон позиций 9–14. Комплектность оригинала и аналога (голая втулка / ремкомплект) требует подтверждения снабженца.</div></div>` : ''}
        <div class="btn-row" style="margin-top:14px">
          <button class="btn sm ${mode === 'table' ? 'pri' : ''}" data-cat="${i}" data-mode="table">Таблица деталей</button>
          <button class="btn sm ${mode === 'diagram' ? 'pri' : ''}" data-cat="${i}" data-mode="diagram">Схема узла</button>
        </div>
      </div></div>`, true);
}
function showOffer(i, key) {
  const r = calcRow(i), o = r.offers[key], pos = r.pos;
  if (key === 'orig') {
    openModal(`<div class="modal-h"><h2>Оригинал Geringhoff · ${pos.art}</h2><button class="x" data-close>×</button></div>
      <dl class="kv"><dt>Прайс EUR</dt><dd>${fmt(D.eurPrice[i])} €</dd><dt>Расчёт</dt><dd>${fmt(D.eurPrice[i])} € × ${S.origCoef} × ${fmt(S.rate)} ₽ = <b>${fmt(origPrice(i))} ₽</b></dd>
      <dt>Курс ЦБ РФ</dt><dd>28.10.2026 (${fmt(S.rate)} ₽)</dd><dt>Источник</dt><dd>Прайс Geringhoff 2026, арт. ${pos.art}</dd><dt>Правило</dt><dd>Конечная цена прайса (повторная наценка не применяется)</dd></dl>
      <div class="btn-row adm" style="margin-top:12px"><button class="btn pri" data-pick="${i}" data-key="orig">Выбрать в КП</button>
      ${S.chosen[i] ? `<button class="btn" data-pick="${i}" data-key="">Сбросить выбор</button>` : ''}</div>`);
    return;
  }
  if (key === 'alt' && r.alt) {
    const a = r.alt, c = S.dealCoef ?? (a.kind === 'Восстановленное' ? S.restoreCoef : S.usedCoef), saleP = Math.round(a.p * c * 100) / 100;
    openModal(`<div class="modal-h"><h2>${a.kind} · ${pos.art} ${pos.name}</h2><button class="x" data-close>×</button></div>
      <dl class="kv"><dt>Себестоимость</dt><dd><b>${fmt(a.p)} ₽</b> с НДС</dd>
      <dt>Коэффициент</dt><dd>${String(c).replace('.', ',')} (категория «${a.kind}»)</dd>
      <dt>Цена продажи</dt><dd>${fmt(a.p)} ₽ × ${String(a.coef).replace('.', ',')} = <b>${fmt(saleP)} ₽</b></dd>
      <dt>Срок</dt><dd>${a.term}</dd><dt>Источник</dt><dd>${a.src} (${a.date})</dd><dt>Параметры</dt><dd>${a.note}</dd></dl>
      <div class="btn-row adm" style="margin-top:12px"><button class="btn pri" data-pick="${i}" data-key="alt">Выбрать в КП</button>
      ${S.chosen[i] ? `<button class="btn" data-pick="${i}" data-key="">Сбросить выбор</button>` : ''}</div>`);
    return;
  }
  const def = D.supplierDefaults[key];
  openModal(`<div class="modal-h"><h2>${key} · ${pos.art} ${pos.name}</h2><button class="x" data-close>×</button></div>
    <dl class="kv"><dt>Цена с НДС</dt><dd><b>${fmt(o.p)} ₽</b> ${o.net ? `(в ответе ${fmt(o.net)} ₽ без НДС · начислен НДС 22%)` : ''}</dd>
    ${o.text ? `<dt>Исходная запись</dt><dd>«${o.text}» → приведено к числу</dd>` : ''}
    <dt>Срок</dt><dd>${o.term || def.term}</dd><dt>Категория</dt><dd>${o.kind || def.kind}</dd><dt>Дата ответа</dt><dd>${def.date}</dd>
    <dt>Статус</dt><dd>${pill('green', 'подтверждено поставщиком')}</dd></dl>
    <pre class="letter">${key === 'ИП Герцев' && S.gerzev ? `Канал: MAX · ИП Герцев И.Н. (ручной ввод)\n\n${esc(S.gerzev.text || `${pos.art} ${pos.name} — ${fmt0(o.net)} руб без НДС, срок ${o.term}`)}` : `От: ${key} &lt;zakaz@${translit(key)}.ru&gt;
Тема: Re: Запрос КП №2610-04 — Geringhoff
…
${pos.art}  ${pos.name}  ${pos.qty} ${pos.unit}  —  ${o.text || fmt0(o.net || o.p)} руб${o.net ? ' без НДС' : ''}, срок ${o.term || def.term}
…`}</pre>
    <div class="btn-row adm" style="margin-top:12px"><button class="btn pri" data-pick="${i}" data-key="${key}">Выбрать в КП</button>
    ${S.chosen[i] ? `<button class="btn" data-pick="${i}" data-key="">Сбросить выбор</button>` : ''}</div>`);
}

function showCheck(k) {
  const list = checkList(), c = list[k], T = totals(), ack = !!S.ackChecks[k];
  const ackFoot = c.ok === 'warn' ? `<div class="btn-row adm" style="margin-top:14px">
    <button class="btn ${ack ? '' : 'pri'}" data-ack="${k}">${ack ? 'Снять отметку о ручной проверке' : '✓ Подтвердить вручную (проверено)'}</button>
    <button class="btn" data-close>Закрыть</button></div>` : `<div class="btn-row" style="margin-top:14px"><button class="btn" data-close>Закрыть</button></div>`;
  let body = '';
  if (k === 0 || k === 4) {
    body = `<div class="tbl"><table><thead><tr><th>№</th><th>Артикул</th><th>Наименование</th><th class="num">Кол-во</th><th class="num">Закупка, ₽</th><th class="num">Коэф.</th><th class="num">Продажа, ₽</th><th>Статус</th></tr></thead><tbody>
      ${T.rows.map((r, i) => { const bad = r.sale == null || (r.buy != null && r.sale < r.buy);
        return `<tr class="${bad ? 'low' : ''}"><td>${i + 1}</td><td class="mono">${r.pos.art}</td><td>${r.pos.name}</td><td class="num">${r.pos.qty}</td>
        <td class="num">${r.buy != null ? fmt(r.buy) : 'прайс €'}</td><td class="num">${r.coef ?? S.origCoef}</td><td class="num">${r.sale != null ? fmt(r.sale) : '—'}</td>
        <td>${bad ? pill('red', r.sale == null ? 'нет цены' : 'убыток') : pill('green', 'норма')}</td></tr>`; }).join('')}</tbody></table></div>
      ${c.ok === 'err' ? `<div class="btn-row" style="margin-top:10px"><button class="btn pri" data-tab="svod" data-close>Перейти в свод для исправления →</button></div>` : ''}`;
  } else if (k === 1 || k === 7) {
    const rows = k === 7 ? D.positions.slice(6, 8) : D.positions;
    body = `<div class="tbl"><table><thead><tr><th>Артикул</th><th>Наименование</th><th>Узел / поз.</th><th>Параметр каталога</th><th>Первоисточник</th></tr></thead><tbody>
      ${rows.map(p => `<tr><td class="mono">${p.art}</td><td>${p.name}</td><td>${p.cat.node}, поз. ${p.cat.posn}</td><td class="mono">${p.cat.spec}</td>
      <td><button class="link small" data-cat="${D.positions.indexOf(p)}" data-mode="table">Rota Disc 2008, стр. ${p.cat.page}</button></td></tr>`).join('')}</tbody></table></div>`;
  } else if (k === 2) {
    const p = D.positions[4], r = T.rows[4];
    body = `<div class="cat-side"><div class="cat-view"><img src="catalog/rd2008_p55.png" alt="Стр. 55" style="max-height:56vh">
        <div class="cat-hl" style="left:${p.cat.box.x - 12}%;top:${p.cat.box.y - .3}%;width:${p.cat.box.w + 60}%;height:${p.cat.box.h + .6}%"></div></div>
      <div><dl class="kv" style="grid-template-columns:130px 1fr">
        <dt>Артикул заявки</dt><dd class="mono">501059 («Втулка», 50 шт.)</dd>
        <dt>Запись в каталоге</dt><dd>Узел 51/061, графа D: <b>Pos. 9–14</b></dd>
        <dt>Выбрано в своде</dt><dd>${r.src}: <b>${fmt(r.sale)} ₽</b> (${r.kind})</dd>
        <dt>Требует внимания</dt><dd>Уточнить комплектность (втулка отдельно / ремкомплект с уплотнениями); автоподмена позиций запрещена</dd></dl>
        <div class="btn-row" style="margin-top:12px"><button class="btn sm" data-svodrow="4">Открыть строку в своде →</button></div></div></div>`;
  } else if (k === 3) {
    body = `<p class="small muted" style="margin-top:0">Сверка исходного текста письма поставщика «Ойл» (27.10.2026) с числовыми значениями в своде:</p>
      <div class="tbl"><table><thead><tr><th>Артикул</th><th>Наименование</th><th>Фрагмент письма</th><th class="num">Записано в свод, ₽</th><th>Статус</th><th></th></tr></thead><tbody>
      <tr><td class="mono">501251</td><td>Нож подрезающий</td><td class="mono">«501251 Нож подрезающий 300 шт — 800. руб, до 30 дней»</td><td class="num"><b>800,00</b></td><td>${pill('yellow', 'удалена точка в конце')}</td><td><button class="link small" data-svodrow="0">в свод →</button></td></tr>
      <tr><td class="mono">041193</td><td>Сальник</td><td class="mono">«041193 Сальник 150 шт — 250. руб, 3-5 дней»</td><td class="num"><b>250,00</b></td><td>${pill('yellow', 'удалена точка в конце')}</td><td><button class="link small" data-svodrow="2">в свод →</button></td></tr></tbody></table></div>`;
  } else if (k === 5) {
    body = `<p class="small muted" style="margin-top:0">Файл: <b>Остатки_1С_УТ11_27.10.2026_07-00.xlsx</b> (склад г. Ставрополь):</p>
      <div class="tbl"><table><thead><tr><th>Артикул</th><th>Наименование</th><th class="num">Общий остаток</th><th class="num">В резерве</th><th class="num">Свободный остаток</th></tr></thead><tbody>
      ${D.positions.map((p, i) => `<tr><td class="mono">${p.art}</td><td>${p.name}</td><td class="num">${i === 0 ? '12' : '0'}</td><td class="num">${i === 0 ? '12 (сделка №16398)' : '0'}</td><td class="num"><b>0</b></td></tr>`).join('')}</tbody></table></div>`;
  } else {
    body = `<dl class="kv"><dt>Правило</dt><dd>${c.t}</dd><dt>Результат</dt><dd>${c.d}</dd>
      <dt>Модель сверки</dt><dd>${D.models.find(m => m.id === S.reserve).name} · расхождений с детерминированным расчётом: 0</dd></dl>`;
  }
  openModal(`<div class="modal-h"><h2>Проверка правила · ${c.t}</h2><button class="x" data-close>×</button></div>${body}${ackFoot}`, k === 2);
}

/* ---------- Отрисовка ---------- */
const pill = (tone, text) => `<span class="pill ${tone}">${text}</span>`;
function dealStatus() {
  if (S.stopped) return ['red', 'Остановлено: общий стоп'];
  if (S.stage < 0) return ['grey', 'Новая'];
  if (S.waiting === 'mail') return ['yellow', 'Ждёт подтверждения рассылки'];
  if (S.waiting === 'kp') return kpBlocked() ? ['red', 'Ошибка проверки'] : ['yellow', 'Ждёт подтверждения КП'];
  if (S.kpDone) return ['green', 'КП в Б24'];
  if (S.stage === 6) { const n = Object.keys(S.answers).length; return ['blue', `Ждём поставщиков ${n} из ${Object.values(S.letters).filter(v => v !== 'skip').length}`]; }
  return ['blue', D.steps[S.stage] + '…'];
}
function navCount() { return D.queue.filter(q => q.tone === 'yellow').length + (S.waiting ? 1 : 0) + (window.EXTRA_WAITING ? window.EXTRA_WAITING() : 0); }

function render() {
  document.body.classList.toggle('ro', S.role === 'manager');
  if ($('#role')) $('#role').value = S.role;
  // шапка
  const m = model();
  $('#ind-model').innerHTML = `<span class="dot ${S.failover ? 'warn' : ''}"></span>Модель: <b>${m.name}</b>${S.failover ? ' (резерв)' : ''}`;
  $('#ind-spend').innerHTML = `Расход за месяц: <b>${fmt(S.spend)} ₽</b> из ${fmt0(S.limit)}`;
  $('#btn-pause').textContent = S.paused ? '▶ Снять паузу' : '❚❚ Пауза рассылки';
  $('#btn-stop').textContent = S.stopped ? 'Снять стоп' : '⨯ Общий стоп';
  $('#btn-stop').className = 'btn sm ' + (S.stopped ? 'danger' : 'danger-o');
  [$('#btn-pause'), $('#btn-stop')].forEach(b => b.classList.add('adm'));
  const bs = $('#banner-stop');
  if (S.stopped) { bs.hidden = false; bs.className = 'banner-stop'; bs.innerHTML = `<span>ОБЩИЙ СТОП · Обработка очереди и внешние отправки остановлены.</span><button class="btn sm" id="b-unstop">Снять стоп</button>`; }
  else if (S.paused) { bs.hidden = false; bs.className = 'banner-stop pause'; bs.innerHTML = `<span>ПАУЗА РАССЫЛКИ · Исходящие письма SMTP и напоминания заблокированы.</span><button class="btn sm" id="b-unpause">Снять паузу</button>`; }
  else bs.hidden = true;
  document.querySelectorAll('[data-speed]').forEach(b => b.classList.toggle('on', +b.dataset.speed === S.speed));

  // навигация
  const nc = navCount(), mc = $('#mob-cnt');
  if (mc) { mc.hidden = !nc; mc.textContent = nc; }
  const d2w = window.EXTRA_WAITING ? window.EXTRA_WAITING() : 0;
  const dealMeta = { deal: ['Заявка №16414', S.waiting ? 1 : 0], deal2: ['Заявка №16431', d2w] };
  const items = [
    ['queue', 'Заявки', nc],
    ...S.openTabs.filter(k => dealMeta[k]).map(k => [k, dealMeta[k][0], dealMeta[k][1], true]),
    ...(S.role !== 'manager' ? [
      ['sep', 'Справочники'],
      ['catalogs', 'Каталоги'],
      ['suppliers', 'Поставщики'],
      ['sep', 'Управление'],
      ['settings', 'Коэффициенты и курсы'],
      ['models', 'Модели и лимиты'],
    ] : []),
    ...(S.role === 'head' ? [
      ['analytics', 'Показатели'],
      ['journal', 'Журнал'],
    ] : []),
  ];
  $('#nav').innerHTML = items.map(([v, t, c, x]) => v === 'sep' ? `<div class="sep">${t}</div>` :
    `<a data-view="${v}" class="${S.view === v ? 'on' : ''} ${x ? 'sub-deal' : ''}"><span class="t">${t}</span><span class="nav-r">${c ? `<span class="cnt">${c}</span>` : ''}${x ? `<button class="nav-x" data-xtab="${v}" title="Закрыть">×</button>` : ''}</span></a>`).join('');

  const views = { queue: vQueue, deal: vDeal, catalogs: vCatalogs, suppliers: vSuppliers, models: vModels, settings: vSettings, analytics: vAnalytics, journal: vJournal, ...(window.EXTRA_VIEWS || {}) };
  $('#main').innerHTML = (views[S.view] || vQueue)();
}

function vQueue() {
  const [tone, st] = dealStatus();
  const newCnt = (S.stage < 0 ? 1 : 0) + (!S.d2 || S.d2.stage < 0 ? 1 : 0);
  return `<h1>Очередь заявок</h1><p class="lead">Отдел снабжения · бренд Geringhoff · всего: <b>${D.queue.length}</b> · новых: <b>${newCnt}</b> · ждут подтверждения: <b>${navCount()}</b></p>
  <div class="tbl"><table><thead><tr><th>№ заявки</th><th>Клиент</th><th>Бренд</th><th class="num">Позиций</th><th>Дедлайн</th><th>Срочность</th><th>Статус</th></tr></thead><tbody>
  ${D.queue.map(q => {
    const me = q.id === 16414, xq = window.EXTRA_QUEUE && window.EXTRA_QUEUE(q.id);
    const [t, s] = me ? [tone, st] : xq ? xq : [q.tone, q.status];
    const live = me || q.id === 16431 || q.chunked;
    const spinning = (me && S.stage >= 0 && !S.waiting && !S.kpDone && !S.stopped) || (q.id === 16431 && S.d2 && [0, 1, 2, 4].includes(S.d2.stage) && !S.stopped);
    return `<tr class="${live ? 'click' : ''} ${me ? 'sel' : ''} ${t === 'yellow' ? 'wait' : ''}" ${live ? `data-open="${q.id}"` : ''}>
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
      ${you ? '<div class="you-l">подтверждение</div>' : cur && S.stage >= 0 ? '<div class="you-l"><span class="spin"></span></div>' : ''}</div>`;
  }).join('');
  const tabs = [['zayavka', 'Исходные данные'], ['pos', 'Позиции'], ['src', 'Источники (5)'], ['mail', 'Запросы SMTP'], ['svod', 'Свод'], ['check', 'Проверка'], ['kp', 'КП'], ['log', 'Журнал']];
  const body = { zayavka: tZayavka, pos: tPos, src: tSrc, mail: tMail, svod: tSvod, check: tCheck, kp: tKP, log: () => `<div class="box">${logList(S.log)}</div>` }[S.tab]();
  return `<div class="box"><div class="box-h"><h2>Заявка №16414 · Geringhoff · ООО «Агро-Юг»</h2>${pill(tone, st)}</div><div class="stepper">${stepper}</div></div>
  <div class="btn-row deal-tabs" style="margin-bottom:12px">${tabs.map(([k, t]) => `<button class="btn sm ${S.tab === k ? 'pri' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
  ${body}`;
}
function tZayavka() {
  return `<div class="box"><div class="box-h"><h2>Источник: сделка Б24 №16414</h2></div><div class="grid2">
    <dl class="kv"><dt>Стадия Б24</dt><dd>${S.kpDone ? 'Готовые КП' : 'В работе у снабжения'}</dd><dt>Приоритет</dt><dd>Обычный</dd>
    <dt>Дедлайн</dt><dd>29.10.2026 17:00</dd><dt>Контрагент</dt><dd>ООО «Агро-Юг»</dd><dt>Менеджер ОП</dt><dd>Иванова А.</dd><dt>Исполнитель</dt><dd>Отдел снабжения</dd></dl>
    <div><div class="quote"><span class="muted small">Комментарий менеджера</span><br><b>«Прошу расценить. Жатка Rota Disc, 2009 г. Можно аналоги.»</b></div>
    <div class="btn-row" style="margin-top:10px"><button class="file" style="margin-top:0" data-act="rawfile">заявка.xlsx · 8 поз.</button><a class="btn sm" href="requests/zayavka_16414.xlsx" download="заявка_16414.xlsx" style="text-decoration:none">↓ Скачать исходник</a></div></div></div></div>`;
}
function tPos() {
  const rows = D.positions.slice(0, S.shown).map((p, i) => {
    const ok = i < S.checked;
    return `<tr class="fresh"><td class="num muted">${i + 1}</td><td class="mono">${p.art}</td><td>${p.name}${ok && p.assembly ? ' ' + pill('yellow', 'Pos. 9–14') : ''}</td><td class="num">${p.qty}</td><td>${p.unit}</td>
      <td>${ok ? pill(p.conf === 'Высокая' ? 'green' : 'yellow', p.conf) : (S.stage >= 2 && i === S.checked ? '<span class="spin"></span>' : '<span class="muted small">ожидание</span>')}</td>
      <td class="small">${ok ? `${esc(p.how)} <button class="link small" data-cat="${i}" data-mode="table">стр. ${p.cat.page}</button>` : ''}</td></tr>`;
  }).join('');
  return `<div class="box"><div class="box-h"><h2>Позиции заявки</h2>${S.shown === 8 ? pill('green', '8/8 поз. · дублей: 0') : pill('blue', `Чтение: ${S.shown}/8`)}</div>
    <div class="tbl"><table><thead><tr><th>№</th><th>Артикул</th><th>Наименование</th><th class="num">Кол-во</th><th>Ед.</th><th>Достоверность</th><th>Источник верификации</th></tr></thead><tbody>${rows || '<tr><td colspan="7" class="muted">Чтение вложения…</td></tr>'}</tbody></table></div></div>`;
}
const maxReqText = `Деталион, запрос КП №2610-04, Geringhoff Rota Disc.\nЗапрос цены и наличия:\n501251 нож подрезающий — 300 шт\n501839 противорежущий нож — 100 шт\n501060 нож — 300 шт\nСрок подачи: до 29.10.`;
const gzIdxs = [0, 1, 3];
function openGerzevModal() {
  const g = S.gerzev || { text: '', items: {} };
  openModal(`<div class="modal-h"><h2>Ввод ответа канала MAX · ИП Герцев И.Н.</h2><button class="x" data-close>×</button></div>
    <label class="field">Сообщение из чата MAX (свободный текст)
      <textarea id="gz-raw" rows="4" placeholder="Вставьте ответ из мессенджера MAX или заполните цены в таблице ниже…">${esc(g.text)}</textarea></label>
    <div class="btn-row" style="margin:8px 0 12px"><button class="btn sm" data-act="gz-sample">Подставить пример ответа</button><button class="btn sm" data-act="gz-parse">Распознать в таблицу ↓</button></div>
    <div class="tbl"><table><thead><tr><th>Артикул</th><th>Наименование</th><th class="num">Кол-во</th><th class="num">Цена без НДС, ₽</th><th class="num">С НДС 22%, ₽</th><th>Срок поставки</th></tr></thead><tbody>
      ${gzIdxs.map(i => { const p = D.positions[i], it = g.items[i] || {};
        return `<tr><td class="mono">${p.art}</td><td>${p.name}</td><td class="num">${p.qty}</td>
        <td class="num"><input class="ctl-in" data-gzp="${i}" value="${it.net ?? ''}" placeholder="нет" inputmode="decimal"></td>
        <td class="num" id="gz-vat-${i}">${it.p ? fmt(it.p) : '—'}</td>
        <td><input class="ctl-in" style="width:110px;text-align:left" data-gzt="${i}" value="${esc(it.term || '3-5 дней')}"></td></tr>`; }).join('')}
    </tbody></table></div>
    <p class="small muted" style="margin:8px 0 0">Контрагент работает без НДС — для сопоставимости в своде автоматически начисляется расчётный НДС 22%.</p>
    <div class="btn-row" style="margin-top:14px"><button class="btn pri" data-act="gz-save">✓ Сохранить в заявку и свод</button>${S.gerzev ? `<button class="btn danger-o" data-act="gz-clear">Удалить ответ</button>` : ''}<button class="btn" data-close>Отмена</button></div>`);
}

function tSrc() {
  const gzCnt = S.gerzev ? Object.keys(S.gerzev.items).length : 0;
  const src = [
    ['Склад 1С (УТ 11)', '✓', 'green', 'Выгрузка 27.10.2026 07:00: свободный остаток 0 шт. по 8 поз.', 'проверено автоматически'],
    ['Цех восстановления', '✓', 'green', 'Прайс цеха: 501059 доступен (2 200 ₽); 501251, 501060 не подлежат восст.', 'проверено автоматически'],
    ['Собственное производство', '⚠', 'yellow', 'Номенклатура цеха: 501251, 501060 (срок 12–15 р.д., цена по запросу мастеру)', 'требуется подтверждение'],
    ['ИП Герцев И.Н. (MAX)', S.gerzev ? '✓' : '✋', S.gerzev ? 'blue' : 'grey', S.gerzev ? `Ответ внесён оператором: получено цен ${gzCnt} из 3 (учтены в своде)` : 'Сформирован текст запроса для мессенджера MAX (ручная отправка)', S.gerzev ? 'проверено сотрудником' : 'не проверено'],
    ['Внешние поставщики', '✓', 'green', 'Отобрано по бренду Geringhoff (5): Ландт, Крамп, Ойл, Армада, Новое звено', 'проверено автоматически'],
  ];
  return `<div class="box"><div class="box-h"><h2>Опрос источников снабжения</h2><span class="small muted">5 обязательных каналов</span></div><div class="src-grid">
  ${src.map((s, k) => `<div class="src ${k === 4 ? 'wide' : ''}"><span class="ic">${k < S.srcDone ? s[1] : '<span class="spin"></span>'}</span><div><b>${s[0]}</b>
    <div class="small muted">${k < S.srcDone ? s[3] : 'Запрос…'}</div>${k < S.srcDone ? `<div class="st2">${pill(s[2], s[4])}</div>` : ''}
    ${k === 3 && k < S.srcDone ? `<details id="max-tpl" ${S.maxOpen ? 'open' : ''} style="margin-top:8px"><summary class="link small">Текст запроса MAX</summary><pre class="letter">${esc(maxReqText)}</pre>
      <div class="btn-row adm" style="margin-top:8px"><button class="btn sm" data-act="gz-copy">Скопировать запрос</button><button class="btn sm pri" data-act="gerzev">${S.gerzev ? '✎ Изменить ответ' : 'Внести ответ вручную'}</button></div></details>` : ''}</div></div>`).join('')}</div></div>`;
}
function tMail() {
  const L = S.letters, stMap = { draft: ['yellow', 'ожидает подтверждения'], sent: ['blue', 'отправлено'], reminder: ['yellow', 'отправлено напоминание'], answered: ['green', 'ответ получен'], silent: ['grey', 'нет ответа'], skip: ['grey', 'исключён'] };
  if (!Object.keys(L).length) return `<div class="empty">Черновики формируются после проверки источников.</div>`;
  return `<div class="box"><div class="box-h"><h2>Запросы внешним поставщикам (SMTP)</h2></div>
  ${S.waiting === 'mail' ? `<div class="callout"><span class="ic">✋</span><div><b>Требуется подтверждение отправки</b><div class="small">Отправитель и BCC: snab@detali-on.ru. Отметьте получателей перед отправкой.</div></div></div>
    <div class="btn-row adm" style="margin-bottom:10px"><button class="btn pri" data-act="mail">✓ Подтвердить рассылку</button><button class="btn danger-o" data-act="reject">Отклонить</button><button class="btn" data-act="regen">Пересобрать</button></div>` : ''}
  <div class="tbl"><table><thead><tr>${S.waiting === 'mail' ? '<th></th>' : ''}<th>Поставщик</th><th>Канал</th><th>Статус</th><th>Напоминание (50% срока)</th><th>Входящее письмо</th><th>Распознано цен</th></tr></thead><tbody>
  ${D.suppliers.map(s => { const st = stMap[L[s.key]] || stMap.draft; const n = D.offers.filter(o => o[s.key] != null).length;
    return `<tr>${S.waiting === 'mail' ? `<td><input type="checkbox" data-rcpt="${s.key}" ${S.recipients[s.key] ? 'checked' : ''} aria-label="Включить ${s.key}"></td>` : ''}
    <td><b>${s.key}</b></td><td>${s.channel}</td><td>${pill(st[0], st[1])}</td>
    <td>${L[s.key] === 'reminder' || L[s.key] === 'silent' ? '28.10 13:00' : '—'}</td>
    <td>${L[s.key] === 'answered' ? `<button class="link" data-act="letter" data-s="${s.key}">27.10 · открыть</button>` : '—'}</td><td>${L[s.key] === 'answered' ? n + ' / 8' : '—'}</td></tr>`; }).join('')}
  </tbody></table></div>
  <details class="box" id="mail-tpl" ${S.mailOpen || S.mailEdit ? 'open' : ''} style="margin-top:12px"><summary>Шаблон исходящего письма ${S.mailEdited ? pill('blue', 'изменён вручную') : ''}</summary>
  ${S.mailEdit ? `<div style="margin-top:10px"><div class="small muted">From: <b>snab@detali-on.ru</b> · BCC: <b>snab@detali-on.ru</b> (зафиксировано регламентом)</div>
    <label class="field" style="margin-top:8px">Тема (Subject)<input id="mail-subj" value="${esc(S.mailSubj)}"></label>
    <label class="field" style="margin-top:8px">Текст запроса<textarea id="mail-body" rows="13">${esc(S.mailBody ?? defMailBody())}</textarea></label>
    <div class="btn-row" style="margin-top:10px"><button class="btn sm pri" data-act="mail-save">✓ Сохранить</button><button class="btn sm" data-act="mail-cancel">Отмена</button></div></div>` :
    `<pre class="letter">From: snab@detali-on.ru   BCC: snab@detali-on.ru
Subject: ${esc(S.mailSubj)}

${esc(S.mailBody ?? defMailBody())}</pre>
    <div class="btn-row adm" style="margin-top:10px">${S.waiting === 'mail' ? `<button class="btn sm" data-act="mail-edit">✎ Редактировать</button>${S.mailEdited ? `<button class="btn sm" data-act="mail-reset">Сбросить к шаблону</button>` : ''}` : `<span class="small muted">Редактирование закрыто: рассылка отправлена</span>`}</div>`}</details></div>`;
}
function tSvod() {
  if (S.stage < 6) return `<div class="empty">Ожидается поступление ответов поставщиков.</div>`;
  const T = totals(), cols = [...D.suppliers.map(s => s.key), ...(S.gerzev ? ['ИП Герцев'] : [])];
  const head = `<tr><th rowspan="2">№</th><th rowspan="2">Артикул</th><th rowspan="2">Наименование</th><th rowspan="2">Кол-во</th><th rowspan="2">Ед.</th>
    <th class="grp" colspan="${cols.length + 2}">Цены поставщиков и вариантов, ₽ с НДС</th><th rowspan="2">Мин. цена</th><th rowspan="2">Коэф.</th><th rowspan="2">Цена продажи</th><th rowspan="2">Сумма</th><th rowspan="2">Срок</th><th rowspan="2">Состояние</th><th rowspan="2">Источник</th></tr>
    <tr>${cols.map(c => `<th>${c}${c === 'ИП Герцев' ? '<br><span class="muted">MAX · досчитан НДС</span>' : S.letters[c] === 'silent' ? '<br><span class="muted">нет ответа</span>' : !S.answers[c] ? '<br><span class="spin"></span>' : c === 'Армада' ? '<br><span class="muted">без НДС, досчитано</span>' : ''}</th>`).join('')}<th>Прайс оригинал<br><span class="muted">€ × ${S.origCoef} × курс</span></th><th>Восст. / Б/у<br><span class="muted">отд. коэф. 1,45 / 1,5</span></th></tr>`;
  const body = T.rows.map((r, i) => {
    const low = r.buy != null && r.sale < r.buy;
    const minP = r.minKey ? r.offers[r.minKey].p : null;
    return `<tr id="svod-r-${i}" class="${low ? 'low' : ''} ${S.hlRow === i ? 'hl-row' : ''}"><td>${i + 1}</td><td class="mono">${r.pos.art}</td><td>${r.pos.name}</td><td class="num">${r.pos.qty}</td><td>${r.pos.unit}</td>
    ${cols.map(c => { const o = r.offers[c]; if (!o) return `<td class="cell na"></td>`;
      const cls = r.pick === c ? (S.chosen[i] ? 'chosen' : 'min') : '';
      return `<td class="cell ${cls}" data-offer="${i}" data-key="${c}">${fmt0(o.p)}${o.text ? '<span class="t">т</span>' : ''}</td>`; }).join('')}
    <td class="cell ${r.pick === 'orig' ? 'chosen' : ''}" data-offer="${i}" data-key="orig">${fmt0(origPrice(i))}</td>
    ${r.alt ? `<td class="cell ${r.pick === 'alt' ? 'chosen' : ''}" data-offer="${i}" data-key="alt">${fmt0(r.alt.p)}<span class="cond">${r.alt.badge}</span></td>` : '<td class="cell na"></td>'}
    <td class="num"><b>${minP != null ? fmt0(minP) : '—'}</b></td><td class="num">${r.coef ?? '—'}</td><td class="num">${r.sale != null ? fmt(r.sale) : '—'}</td><td class="num">${r.sum != null ? fmt(r.sum) : '—'}</td>
    <td>${r.term || '—'}</td><td>${r.kind || '—'}</td><td>${r.src || '—'}</td></tr>`;
  }).join('');
  const foot = `<tr><td colspan="5"><b>Доставка по поставщику, ₽</b><div class="small muted">включается в себестоимость закупки</div></td>
    ${cols.map(c => `<td>${c in S.delivery && S.answers[c] ? `<input class="dl" data-deliv="${c}" value="${S.delivery[c]}" inputmode="decimal" aria-label="Доставка ${c}">` : '<span class="muted small">нет</span>'}</td>`).join('')}<td colspan="9"></td></tr>`;
  return `<div class="box"><div class="box-h"><h2>Свод · заявка №16414</h2>
    <div class="btn-row"><label class="small muted">Коэф. аналогов <input class="ctl-in adm-in" id="coef" type="number" step="0.05" value="${S.coef}"></label>
    <label class="small muted">Курс EUR <input class="ctl-in" id="rate" type="number" step="0.1" value="${S.rate}"></label>
    <button class="btn sm" data-act="xlsx-svod">Экспорт XLSX</button></div></div>
    <div class="tbl" style="overflow:auto"><table class="svod"><thead>${head}</thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>
    <div class="legend"><span><i style="background:var(--g-l);border:1px solid var(--g-b)"></i>мин. цена (новые)</span><span><i style="background:var(--blue-l);border:2px solid var(--blue)"></i>выбор вручную</span><span><span class="t" style="font-size:10px;background:var(--y-l);border:1px solid var(--y-b);color:var(--y);border-radius:3px;padding:0 3px">т</span> приведено из текста</span><span><i style="background:var(--r-l)"></i>продажа &lt; закупки</span></div>
    <div class="totals">
      ${[['Закупка', 'мин. цены × кол-во + доставка', T.buy], ['Продажа', 'цена продажи × кол-во', T.sale], ['НДС в продаже', 'продажа × 22/120', T.vatS], ['НДС в закупке', 'закупка × 22/120', T.vatB],
        ['Разница НДС', 'НДС продажи − НДС закупки', T.vatD], ['Налог на прибыль', '(продажа − закупка) × 25/120', T.tax], ['Валовая прибыль', 'продажа − закупка − разница НДС − налог', T.gross, 'hl'], ['Маржа', 'валовая прибыль / продажа', null, 'hl']]
        .map(([l, f, v, c]) => `<div class="tot ${c || ''}"><div class="l">${l}</div><div class="v">${v == null ? fmt(T.gross / T.sale * 100, 1) + ' %' : fmt(v) + ' ₽'}</div><div class="f">${f}</div></div>`).join('')}
    </div><p class="small muted" style="margin-top:8px">Программный расчёт · шаблон Свод_Geringhoff.xlsx (диапазон G2:L3 защищён).</p></div>`;
}
function tCheck() {
  if (S.stage < 8) return `<div class="empty">Ожидается формирование свода.</div>`;
  const list = checkList(), bad = list.some(c => c.ok === 'err'), done = S.checks >= list.length;
  const warnIdx = list.map((c, k) => c.ok === 'warn' ? k : -1).filter(k => k >= 0);
  const acked = warnIdx.filter(k => S.ackChecks[k]).length;
  return `<div class="grid2 grid-check"><div class="box"><div class="box-h"><h2>Валидация свода</h2>
    <div class="btn-row">${done ? (bad ? pill('red', 'Блокирующая ошибка') : pill('green', 'Ошибок: 0')) + pill(acked === warnIdx.length && warnIdx.length ? 'green' : 'yellow', `предупреждений: ${warnIdx.length}${acked ? ` (проверено ${acked}/${warnIdx.length})` : ''}`) : pill('blue', `Правил: ${S.checks}/${list.length}`)}</div></div>
    <ul class="checks">${list.map((c, k) => {
      const ready = k < S.checks, ack = S.ackChecks[k];
      const icCls = !ready ? 'pend' : ack && c.ok === 'warn' ? 'ok' : c.ok;
      const icSym = !ready ? '' : ack && c.ok === 'warn' ? '✓' : { ok: '✓', warn: '!', err: '×' }[c.ok];
      const actBtn = !ready ? '' : c.ok === 'err' ? `<button class="btn sm danger-o" data-chk="${k}">Исправить →</button>` :
        c.ok === 'warn' ? (ack ? `${pill('green', 'проверено')} <button class="link small" data-chk="${k}">открыть</button>` : `<button class="btn sm warn-b" data-chk="${k}">Проверить →</button>`) :
        `<button class="link small muted" data-chk="${k}">детали</button>`;
      return `<li class="${ready ? 'chk-row' : ''}" ${ready ? `data-chk="${k}"` : ''}><span class="ic ${icCls}">${icSym}</span><div><b>${c.t}</b><span class="d">${ready ? c.d : '…'}</span></div><div class="chk-act">${actBtn}</div></li>`;
    }).join('')}</ul></div>
  <div><div class="box"><div class="box-h"><h2>Выпуск КП</h2></div>
    ${bad ? `<div class="callout red"><span class="ic">×</span><div class="small"><b>Выпуск КП заблокирован.</b> Скорректируйте коэффициент или выбранное предложение в своде.</div></div>` :
      `<p class="small">Критических отклонений нет. При утверждении файлы КП и свода выгружаются в сделку Б24 (стадия «Готовые КП»).</p>`}
    <div class="btn-row adm"><button class="btn pri" data-act="kp" ${!done || bad || S.kpDone ? 'disabled' : ''}>✓ Утвердить КП</button><button class="btn" data-tab="svod">К своду</button></div>
    ${S.kpDone ? `<p class="small" style="margin-top:10px">${pill('green', `КП v${S.kpVersion} утверждено`)}</p>` : ''}</div>
    <div class="box"><h2 style="margin-bottom:8px">Правила расчёта цены</h2><ul class="small" style="margin:0;padding-left:18px">
      <li>Оригинал Geringhoff: EUR прайса × ${S.origCoef} × курс ЦБ (без повторной наценки).</li>
      <li>Новые аналоги: выбранная цена × коэф. ${S.coef}.</li>
      <li>Восст. / Б/у: коэф. 1,45 / 1,50 (выбор вручную).</li>
      <li>Все цены приведены к базе с НДС 22%.</li></ul></div>
    <div class="box"><h2 style="margin-bottom:6px">Условия блокировки КП</h2><p class="small muted" style="margin:0">Продажа ниже закупки (напр., при коэф. &lt; 1,0); позиция без цены; изменение защищённых ячеек шаблона.</p></div></div></div>`;
}
function tKP() {
  if (S.stage < 8) return `<div class="empty">Ожидается прохождение валидации свода.</div>`;
  const T = totals();
  return `<div class="box"><div class="btn-row">${S.kpDone ? pill('green', `Утверждено · v${S.kpVersion} в Б24`) : `<button class="btn pri adm" data-act="kp" ${kpBlocked() || S.checks < checkList().length ? 'disabled' : ''}>✓ Утвердить КП</button>`}
    <span class="small muted">Утверждённая ревизия неизменяема; новые ответы формируют следующую версию.</span>
    <button class="btn sm" data-act="xlsx-kp" style="margin-left:auto">Экспорт XLSX</button></div></div>
  <div class="kp"><div class="kp-h"><div><div class="logo">DETALION</div><div class="small muted">ООО «Деталион», г. Ставрополь</div></div>
    <div style="text-align:right"><b style="font-size:16px">Коммерческое предложение по заявке №16414</b><div class="small">Бренд: Geringhoff<br>Клиент: ООО «Агро-Юг»<br>Дата: 28.10.2026</div>${S.kpDone ? '<div class="stamp" style="margin-top:6px">УТВЕРЖДЕНО</div>' : ''}</div></div>
  <div class="tbl"><table><thead><tr><th>№</th><th>Артикул</th><th>Наименование</th><th class="num">Кол-во</th><th>Ед.</th><th class="num">Цена с НДС, ₽</th><th class="num">Сумма с НДС, ₽</th><th>Срок</th><th>Оригинал / аналог</th></tr></thead><tbody>
  ${T.rows.map((r, i) => `<tr><td>${i + 1}</td><td class="mono">${r.pos.art}</td><td>${r.pos.name}</td><td class="num">${r.pos.qty}</td><td>${r.pos.unit}</td><td class="num">${r.sale != null ? fmt(r.sale) : '—'}</td><td class="num">${r.sum != null ? fmt(r.sum) : '—'}</td><td>${r.term || '—'}</td><td>${r.kind || '—'}</td></tr>`).join('')}</tbody></table></div>
  <div class="sum">Итого с НДС: <b>${fmt(T.sale)} ₽</b> <span class="muted" style="margin-left:14px">в том числе НДС 22%: ${fmt(T.vatS)} ₽</span></div>
  <p class="small" style="margin-top:14px;border-top:1px solid var(--line);padding-top:10px">Предложение действительно 3 дня. Срок поставки указан до склада в г. Ставрополь.</p></div>
  <p class="small muted" style="margin-top:8px">Файл: КП_16414_Geringhoff_Агро-Юг${S.kpVersion ? '_v' + S.kpVersion : ''}.xlsx</p>`;
}
const logList = L => L.length ? `<ul class="log">${L.map(e => `<li><span class="tm">${e.t}</span><div><span class="who ${e.cls}">${e.who}:</span> ${esc(e.text)}<div class="bs">Основание: ${esc(e.basis)}</div></div></li>`).join('')}</ul>` : '<div class="empty">Записей нет.</div>';

function vCatalogs() {
  const scans = CATS.filter(c => c.t / c.p < 0.1), text = CATS.filter(c => c.t / c.p >= 0.1);
  const pages = CATS.reduce((a, c) => a + c.p, 0), scanPages = scans.reduce((a, c) => a + c.p, 0);
  return `<h1>Каталоги Geringhoff</h1><p class="lead">Индекс PDF-документации бренда</p>
  <div class="grid3" style="margin-bottom:14px"><div class="kpi"><div class="v">${CATS.length}</div><div class="l">файлов · ${fmt0(pages)} стр.</div></div>
    <div class="kpi"><div class="v">${text.length}</div><div class="l">текстовый слой (SQL-индекс)</div></div>
    <div class="kpi"><div class="v" style="color:var(--y)">${scans.length}</div><div class="l">сканы без текста (${scanPages} стр., OCR)</div></div></div>
  <div class="tbl"><table><thead><tr><th>Файл</th><th class="num">Страниц</th><th>Текстовый слой</th><th>Режим индексации</th><th>Вхождения №16414</th></tr></thead><tbody>
  ${CATS.map(c => { const share = c.t / c.p; const sc = share < 0.1; const dup = c.f.startsWith('Geringhoff SunLite_');
    return `<tr><td>${esc(c.f)}</td><td class="num">${c.p}</td><td><div style="display:flex;gap:8px;align-items:center"><div class="bar"><i style="width:${Math.round(share * 100)}%"></i></div><span class="small muted">${c.t} стр.</span></div></td>
    <td>${sc ? pill('yellow', 'скан · OCR') : dup ? pill('grey', 'дубликат') : c.p === 1 ? pill('blue', 'кросс-таблица') : pill('green', 'текстовый индекс')}</td>
    <td>${Object.keys(c.hits).map(a => `<span class="art-tag">${a}</span>`).join('') || '<span class="muted small">—</span>'}</td></tr>`; }).join('')}
  </tbody></table></div>
  <p class="small muted" style="margin-top:10px">Листы со взрыв-схемами привязаны по номеру узла. Непроверенные файлы статус проверки не получают.</p>`;
}
function vSuppliers() {
  return `<h1>Реестр поставщиков</h1><p class="lead">Контрагенты и каналы опроса · дедупликация по ИНН / email</p>
  <div class="btn-row adm" style="margin-bottom:10px"><button class="btn sm" data-act="soon">+ Контрагент</button><button class="btn sm" data-act="soon">Импорт прайса остатков</button></div>
  <div class="tbl"><table><thead><tr><th>Код в своде</th><th>Номенклатура</th><th>Канал</th><th>Склад</th><th>НДС</th><th class="num">Отклик</th><th class="num">SLA ответа</th></tr></thead><tbody>
  ${D.suppliers.map(s => `<tr><td><b>${s.key}</b></td><td>${s.brands}</td><td>${s.channel}</td><td>${s.city}</td><td>${s.vat}</td><td class="num">${s.answerRate}</td><td class="num">${s.avgReply}</td></tr>`).join('')}
  <tr><td><b>ИП Герцев И.Н.</b></td><td>Geringhoff, ножи · выделенный канал</td><td>MAX (вручную)</td><td>Ставрополь</td><td>без НДС</td><td class="num">—</td><td class="num">—</td></tr></tbody></table></div>`;
}
function vModels() {
  return `<h1>Модели и лимиты</h1><p class="lead">Конфигурация LLM-шлюза · локализация ЦОД: РФ</p>
  <div class="grid2"><div class="box"><div class="box-h"><h2>Провайдеры</h2></div>
  <div class="tbl"><table><thead><tr><th>Модель</th><th>Провайдер</th><th>ЦОД</th><th>Назначение</th><th>Статус</th></tr></thead><tbody>
  ${D.models.map(m => `<tr><td><b>${m.name}</b><div class="small muted">${m.price}</div></td><td>${m.provider}</td><td>${m.where}</td><td>${m.kind}</td>
    <td>${m.id === S.primary ? pill('blue', 'основная') : m.id === S.reserve ? pill('grey', 'резерв') : m.kind === 'Текст' ? `<span class="adm"><button class="btn sm" data-prim="${m.id}">Назначить основной</button></span>` : pill('green', 'OCR')}</td></tr>`).join('')}</tbody></table></div>
  <div class="btn-row adm" style="margin-top:12px"><button class="btn danger-o" data-act="fail">Тест отказа основной модели</button>${S.failover ? '<button class="btn" data-act="recover">Восстановить основную</button>' : ''}</div></div>
  <div><div class="box"><div class="box-h"><h2>Бюджет API</h2></div>
    <label class="field">Месячный лимит, ₽<input id="limit" type="number" value="${S.limit}" step="1000"></label>
    <div class="bar" style="margin-top:12px;height:10px"><i style="width:${Math.min(100, S.spend / S.limit * 100)}%"></i></div>
    <p class="small muted">Факт: ${fmt(S.spend)} ₽. Порог уведомления: 90%, блокировка приёма новых задач: 100%.</p>
    <dl class="kv" style="margin-top:10px"><dt>Текущая сессия</dt><dd>${fmt(S.spend)} ₽ · ${fmt0(S.tokens)} ток.</dd></dl></div>
    <div class="box"><h2 style="margin-bottom:6px">Отказ обоих провайдеров</h2><p class="small" style="margin:0">Задачи переводятся в статус ожидания провайдера в очереди PostgreSQL; возобновление с последнего завершённого шага. Исходящие письма блокируются.</p></div></div></div>`;
}
function vSettings() {
  const dis = S.role === 'manager' ? 'disabled' : '';
  const cIn = (key, val, ph = '') => `<input class="ctl-in adm-in" type="number" step="0.05" min="0.5" max="10" data-mcoef="${key}" value="${val ?? ''}" placeholder="${ph}" ${dis}>`;
  return `<h1>Коэффициенты и курсы</h1><p class="lead">Приоритет правил: заявка → позиция / порог → состояние → поставщик → бренд</p>
  <div class="grid2"><div class="box"><div class="box-h"><h2>Матрица коэффициентов</h2>
    <div class="btn-row adm"><button class="btn sm" data-act="rule-add">+ Правило</button><button class="btn sm" data-act="rule-reset">Сброс</button></div></div>
    <div class="tbl"><table><thead><tr><th>Уровень</th><th>Условие</th><th class="num">Коэф.</th></tr></thead><tbody>
    <tr><td>Бренд</td><td>Geringhoff · оригинал (прайс EUR)</td><td class="num">${cIn('orig', S.origCoef)}</td></tr>
    <tr><td>Бренд</td><td>Geringhoff · аналоги</td><td class="num">${cIn('analog', S.coef)}</td></tr>
    <tr><td>Состояние</td><td>Восстановленное</td><td class="num">${cIn('restore', S.restoreCoef)}</td></tr>
    <tr><td>Состояние</td><td>Б/у</td><td class="num">${cIn('used', S.usedCoef)}</td></tr>
    <tr><td>Поставщик</td><td>Армада (база без НДС)</td><td class="num">${cIn('armada', S.supCoef['Армада'])}</td></tr>
    <tr><td>Порог цены</td><td><label style="display:inline-flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" data-mcoef="lowOn" ${S.lowTierOn ? 'checked' : ''} ${dis}>Закупка ≤ ${S.lowTierMax} ₽ (мелкие РТИ)</label></td><td class="num">${cIn('lowCoef', S.lowTierCoef)}</td></tr>
    <tr><td>Заявка</td><td>№16414 — спец. правило</td><td class="num">${cIn('deal', S.dealCoef, 'нет')}</td></tr>
    ${S.customRules.map((r, idx) => `<tr><td>${r.kind === 'art' ? 'Позиция' : 'Поставщик'}</td><td>${esc(r.label)} <button class="link small adm" data-rdel="${idx}" style="margin-left:6px">удалить</button></td><td class="num"><input class="ctl-in adm-in" type="number" step="0.05" data-rcoef="${idx}" value="${r.coef}" ${dis}></td></tr>`).join('')}
    </tbody></table></div>
    <p class="small muted" style="margin:8px 0 0">Изменение любого правила автоматически пересчитывает открытый свод и КП.</p></div>
  <div><div class="box"><div class="box-h"><h2>Курсы ЦБ РФ</h2><span class="small muted">синхронизация 08:00 МСК</span></div><div class="tbl"><table><thead><tr><th>Валюта</th><th class="num">Курс ЦБ</th><th class="num">Надбавка, %</th><th class="num">Расчётный</th><th>Дата</th></tr></thead><tbody>
    ${Object.entries(S.rates).map(([cur, r]) => {
      const eff = Math.round(r.cbr * (1 + r.markup / 100) * 100) / 100;
      return `<tr><td><b>${cur}</b></td>
        <td class="num"><input class="ctl-in adm-in" type="number" step="0.1" data-rcbr="${cur}" value="${r.cbr}" ${dis}></td>
        <td class="num"><input class="ctl-in adm-in" style="width:58px" type="number" step="0.5" data-rmkp="${cur}" value="${r.markup}" ${dis}></td>
        <td class="num"><b>${fmt(eff)}</b></td><td>28.10.2026</td></tr>`;
    }).join('')}
    </tbody></table></div></div>
  <div class="box adm"><div class="box-h"><h2>Контроль идемпотентности</h2></div><p class="small">Состояние шагов фиксируется в PostgreSQL (transactional outbox). Повторная отправка SMTP по существующему ключу события исключена.</p>
    <button class="btn" data-act="crash">Тест рестарта воркера</button></div></div></div>`;
}
function vAnalytics() {
  return `<h1>Показатели эксплуатации</h1><p class="lead">Период: 7 дней · контур Geringhoff</p>
  <div class="grid3 kpi-4" style="margin-bottom:14px">
    <div class="kpi"><div class="v">38 мин</div><div class="l">медиана цикла до свода</div></div>
    <div class="kpi"><div class="v">97,6%</div><div class="l">позиций без ручной правки</div></div>
    <div class="kpi"><div class="v">0</div><div class="l">дублей SMTP · потерь задач</div></div>
    <div class="kpi"><div class="v">142 ₽</div><div class="l">расход API на заявку</div></div></div>
  <div class="grid2"><div class="box"><div class="box-h"><h2>Причины ручных остановок</h2></div><div class="tbl"><table><tbody>
    <tr><td>Ожидание подтверждения рассылки</td><td class="num">14</td></tr><tr><td>Низкая уверенность OCR — запрос менеджеру</td><td class="num">6</td></tr>
    <tr><td>Признак узла в сборе</td><td class="num">3</td></tr><tr><td>Блокировка: продажа &lt; закупки</td><td class="num">2</td></tr><tr><td>Таймаут ответа поставщиков</td><td class="num">2</td></tr></tbody></table></div></div>
  <div class="box"><div class="box-h"><h2>Статистика поставщиков</h2></div><div class="tbl"><table><thead><tr><th>Поставщик</th><th class="num">Отклик</th><th class="num">Доля мин. цен</th></tr></thead><tbody>
    ${D.suppliers.map((s, k) => `<tr><td>${s.key}</td><td class="num">${s.answerRate}</td><td class="num">${['4%', '41%', '38%', '12%', '5%'][k]}</td></tr>`).join('')}</tbody></table></div></div></div>`;
}
function vJournal() { return `<h1>Журнал аудита</h1><p class="lead">Реестр операций системы и действий пользователей</p><div class="box">${logList(S.log)}</div>`; }

/* ---------- XLSX ---------- */
function download(kind) {
  if (!window.XLSX) { toast('Библиотека XLSX не загрузилась — нужен интернет', 'r'); return; }
  const T = totals(), wb = XLSX.utils.book_new();
  if (kind === 'kp') {
    const aoa = [['ООО «Деталион», г. Ставрополь'], [`Коммерческое предложение по заявке №16414`], ['Бренд: Geringhoff', '', 'Клиент: ООО «Агро-Юг»', '', 'Дата: 28.10.2026'], [],
      ['№', 'Артикул', 'Наименование', 'Кол-во', 'Ед.', 'Цена с НДС, руб.', 'Сумма с НДС, руб.', 'Срок', 'Оригинал / аналог'],
      ...T.rows.map((r, i) => [i + 1, r.pos.art, r.pos.name, r.pos.qty, r.pos.unit, r.sale, { f: `D${i + 6}*F${i + 6}` }, r.term, r.kind]),
      [], ['', '', '', '', '', 'Итого с НДС:', { f: `SUM(G6:G${5 + T.rows.length})` }], ['', '', '', '', '', 'в т.ч. НДС 22%:', { f: `G${7 + T.rows.length}*22/120` }]];
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 4 }, { wch: 10 }, { wch: 22 }, { wch: 8 }, { wch: 5 }, { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws, 'КП'); XLSX.writeFile(wb, `КП_16414_Geringhoff_Агро-Юг${S.kpVersion ? '_v' + S.kpVersion : ''}.xlsx`);
  } else {
    const cols = D.suppliers.map(s => s.key);
    const aoa = [['Свод по заявке №16414 · Geringhoff · ООО «Агро-Юг»'], [], ['№', 'Артикул', 'Наименование', 'Кол-во', 'Ед.', ...cols, 'Оригинал', 'Мин. цена', 'Коэф.', 'Цена продажи', 'Сумма', 'Срок', 'Ори/аналог', 'Источник'],
      ...T.rows.map((r, i) => [i + 1, r.pos.art, r.pos.name, r.pos.qty, r.pos.unit, ...cols.map(c => r.offers[c]?.p ?? ''), origPrice(i), r.minKey ? r.offers[r.minKey].p : '', r.coef ?? '', r.sale, r.sum, r.term, r.kind, r.src])];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Свод'); XLSX.writeFile(wb, 'Свод_16414_Geringhoff.xlsx');
  }
  log('Экспорт', `Выгружен файл ${kind === 'kp' ? 'КП' : 'свода'} (.xlsx)`, 'Шаблон XLSX');
}

function closeMobNav() {
  document.body.classList.remove('nav-open');
  const bd = $('#nav-bd'); if (bd) bd.hidden = true;
}
function openView(v) {
  closeMobNav();
  if ((v === 'deal' || v === 'deal2') && !S.openTabs.includes(v)) S.openTabs.push(v);
  S.view = v;
  if (v === 'deal' && S.stage < 0) start();
  else if (v === 'deal2' && window.EXTRA_START2 && S.d2?.stage < 0) window.EXTRA_START2();
  else render();
  $('#main').scrollTop = 0;
}

/* ---------- События ---------- */
document.addEventListener('click', e => {
  const xt = e.target.closest('[data-xtab]');
  if (xt) {
    e.stopPropagation();
    const k = xt.dataset.xtab;
    S.openTabs = S.openTabs.filter(x => x !== k);
    if (S.view === k) S.view = 'queue';
    render(); return;
  }
  const t = e.target.closest('[data-view],[data-open],[data-tab],[data-tabk],[data-act],[data-cat],[data-offer],[data-pick],[data-prim],[data-speed],[data-chk],[data-ack],[data-svodrow],[data-rdel],#btn-pause,#btn-stop,#b-unstop,#b-unpause,#btn-reset,#btn-menu,#nav-bd,#btn-ctl');
  if (!t) return;
  if (t.id === 'btn-menu') { const on = document.body.classList.toggle('nav-open'); const bd = $('#nav-bd'); if (bd) bd.hidden = !on; return; }
  if (t.id === 'nav-bd') { closeMobNav(); return; }
  if (t.id === 'btn-ctl') { document.body.classList.toggle('ctl-open'); return; }
  const d = t.dataset;
  if (d.rdel != null) {
    const removed = S.customRules.splice(+d.rdel, 1)[0];
    if (removed) log('Администратор', `Удалено правило наценки: ${removed.label}`, 'Матрица коэффициентов', 'u');
    if (S.kpDone) { S.kpDone = false; S.waiting = 'kp'; }
    render(); return;
  }
  if (d.svodrow != null) {
    S.hlRow = +d.svodrow; S.tab = 'svod'; closeModal(); render();
    requestAnimationFrame(() => $('#svod-r-' + S.hlRow)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    return;
  }
  if (d.ack != null) {
    const k = +d.ack, c = checkList()[k];
    S.ackChecks[k] = !S.ackChecks[k];
    log('Администратор', `${S.ackChecks[k] ? 'Подтвердил вручную предупреждение' : 'Снял отметку ручной проверки'}: «${c.t}»`, 'Валидация свода №16414', 'u');
    closeModal(); render(); return;
  }
  if (d.chk != null && !e.target.closest('[data-cat]')) { showCheck(+d.chk); return; }
  if (d.view) { openView(d.view); return; }
  if (d.open) {
    const id = +d.open;
    if (id === 16414) openView('deal');
    else if (id === 16431) openView('deal2');
    else if (id === 16429) {
      openModal(`<div class="modal-h"><h2>Заявка №16429 · Пакетная обработка (284 поз.)</h2><button class="x" data-close>×</button></div>
        <p class="lead">Размер пакета: 50 строк · контрагент: АО «АгроХолдинг Кубань»</p>
        <div class="tbl"><table><thead><tr><th>Пакет</th><th>Диапазон строк</th><th>Статус</th><th>Контроль полноты</th></tr></thead><tbody>
        <tr><td><b>Пакет 1</b></td><td>1–50</td><td>${pill('green', 'записан в БД')}</td><td>50 / 50 · порядок сохранён</td></tr>
        <tr><td><b>Пакет 2</b></td><td>51–100</td><td>${pill('green', 'записан в БД')}</td><td>50 / 50 · 2 дубля связаны</td></tr>
        <tr><td><b>Пакет 3</b></td><td>101–150</td><td>${pill('green', 'записан в БД')}</td><td>50 / 50 · порядок сохранён</td></tr>
        <tr><td><b>Пакет 4</b></td><td>151–200</td><td>${pill('green', 'записан в БД')}</td><td>49 / 50 · 1 запрос ОП</td></tr>
        <tr><td><b>Пакет 5</b></td><td>201–250</td><td>${pill('blue', 'верификация…')} <span class="spin"></span></td><td>50 / 50 прочитано</td></tr>
        <tr><td><b>Пакет 6</b></td><td>251–284</td><td>${pill('grey', 'в очереди')}</td><td>ожидание (34 поз.)</td></tr></tbody></table></div>
        <div class="callout green" style="margin-top:12px"><span class="ic">✓</span><div class="small"><b>Сверка контрольной суммы:</b> исходный файл — 284 строки; сумма пакетов 50×5 + 34 = <b>284</b>. Завершённые пакеты 1–4 зафиксированы в PostgreSQL.</div></div>`);
    } else toast(`Заявка №${id}: детальная карточка недоступна в тестовом контуре`);
    return;
  }
  if (d.tab) { S.hlRow = null; S.tab = d.tab; render(); return; }
  if (d.tabk) { const map = ['zayavka', 'pos', 'pos', 'src', 'mail', 'mail', 'mail', 'svod', 'check', 'kp']; S.hlRow = null; S.tab = map[+d.tabk]; render(); return; }
  if (d.cat != null) { showCatalog(+d.cat, d.mode || 'table'); return; }
  if (d.offer != null) { showOffer(+d.offer, d.key); return; }
  if (d.pick != null) {
    if (d.key) S.chosen[+d.pick] = d.key; else delete S.chosen[+d.pick];
    const p = D.positions[+d.pick], alt = D.altOffers && D.altOffers[+d.pick];
    const pickLabel = d.key === 'orig' ? 'Оригинал Geringhoff' : d.key === 'alt' && alt ? `${alt.kind} (${alt.src})` : d.key;
    log('Администратор', d.key ? `Выбрано предложение для ${p.art}: ${pickLabel}` : `Сброшен ручной выбор для ${p.art} (возврат к мин. цене)`, 'Свод №16414', 'u');
    if (S.kpDone) { S.kpDone = false; S.waiting = 'kp'; toast('Создан черновик новой ревизии КП (требуется утверждение)'); }
    closeModal(); render(); return;
  }
  if (d.prim) { S.reserve = S.primary; S.primary = d.prim; S.active = d.prim; S.failover = false; log('Администратор', `Основная модель изменена на ${model().name}`, 'Конфигурация LLM-шлюза', 'u'); toast(`Основная модель: ${model().name}`, 'g'); render(); return; }
  if (d.speed) { S.speed = +d.speed; render(); return; }
  if (t.id === 'btn-pause' || t.id === 'b-unpause') { S.paused = !S.paused; log('Администратор', S.paused ? 'Включена пауза исходящих рассылок' : 'Снята пауза исходящих рассылок', 'Управление очередью', 'u'); render(); return; }
  if (t.id === 'btn-stop' || t.id === 'b-unstop') { S.stopped = !S.stopped; log('Администратор', S.stopped ? 'Активирован общий стоп обработки и отправок' : 'Общий стоп снят · обработка возобновлена', 'Аварийная блокировка', 's'); toast(S.stopped ? 'Общий стоп активирован' : 'Обработка возобновлена', S.stopped ? 'r' : 'g'); render(); return; }
  if (t.id === 'btn-reset') { resetAll(); toast('Состояние стенда сброшено'); return; }
  switch (d.act) {
    case 'start': start(); break;
    case 'mail': confirmMail(); break;
    case 'reject': log('Администратор', 'Отправка запросов отклонена', 'Заявка №16414', 'u'); toast('Отправка отклонена'); render(); break;
    case 'regen': S.mailSubj = defMailSubj; S.mailBody = null; S.mailEdited = false; S.mailEdit = false; later(900, () => { tick(1); log('Система', 'Черновики запросов пересобраны по шаблону', 'Команда оператора'); toast('Черновики пересобраны'); render(); }); toast('Пересборка черновиков…'); break;
    case 'mail-edit': S.mailEdit = true; S.mailOpen = true; render(); break;
    case 'mail-cancel': S.mailEdit = false; render(); break;
    case 'mail-save': {
      const sj = ($('#mail-subj')?.value || '').trim() || defMailSubj;
      const bd = $('#mail-body')?.value ?? defMailBody();
      S.mailSubj = sj; S.mailBody = bd; S.mailEdit = false; S.mailOpen = true;
      S.mailEdited = (sj !== defMailSubj || bd !== defMailBody());
      log('Администратор', 'Изменён текст исходящего письма поставщикам', 'Ручная правка перед отправкой · №16414', 'u');
      toast('Текст письма сохранён', 'g'); render(); break;
    }
    case 'mail-reset': S.mailSubj = defMailSubj; S.mailBody = null; S.mailEdited = false; S.mailOpen = true; log('Администратор', 'Восстановлен исходный шаблон письма', 'Заявка №16414', 'u'); render(); break;
    case 'kp': confirmKP(); break;
    case 'letter': showOffer(D.offers.findIndex(o => o[d.s] != null), d.s); break;
    case 'gz-copy': navigator.clipboard?.writeText(maxReqText); toast('Текст запроса скопирован в буфер', 'g'); break;
    case 'gerzev': openGerzevModal(); break;
    case 'gz-sample': {
      const ta = $('#gz-raw');
      if (ta) ta.value = '501251 есть в наличии 300 шт по 640 руб без НДС (2-3 дня)\n501839 нет\n501060 сделаем по 1180 руб без НДС, 5 дней';
      break;
    }
    case 'gz-parse': {
      const txt = $('#gz-raw')?.value || '';
      gzIdxs.forEach(i => {
        const art = D.positions[i].art;
        const m = txt.match(new RegExp(art + '[^\\n]*?(?:по\\s+|—\\s*|-\\s*)(\\d+[.,]?\\d*)', 'i')) || txt.match(new RegExp(art + '(?!\\s*нет)[^\\n]*?(\\d{3,5}(?:[.,]\\d+)?)\\s*(?:р|руб)', 'i'));
        const inp = $(`[data-gzp="${i}"]`), vatEl = $(`#gz-vat-${i}`);
        if (m && inp) {
          const net = parseFloat(m[1].replace(',', '.'));
          inp.value = net; if (vatEl) vatEl.textContent = fmt(Math.round(net * 1.22 * 100) / 100);
        } else if (inp) { inp.value = ''; if (vatEl) vatEl.textContent = '—'; }
        const tm = txt.match(new RegExp(art + '[^\\n]*?(\\d+(?:\\s*-\\s*\\d+)?\\s*дн[а-я]*)', 'i'));
        if (tm && $(`[data-gzt="${i}"]`)) $(`[data-gzt="${i}"]`).value = tm[1];
      });
      toast('Цены извлечены в таблицу'); break;
    }
    case 'gz-save': {
      const items = {};
      gzIdxs.forEach(i => {
        const net = parseFloat(String($(`[data-gzp="${i}"]`)?.value || '').replace(',', '.'));
        const term = ($(`[data-gzt="${i}"]`)?.value || '').trim() || '3-5 дней';
        if (net > 0) items[i] = { net, p: Math.round(net * 1.22 * 100) / 100, term, kind: 'Аналог РФ' };
      });
      if (!Object.keys(items).length) { toast('Укажите хотя бы одну цену (или нажмите «Распознать в таблицу»)', 'r'); break; }
      S.gerzev = { text: ($('#gz-raw')?.value || '').trim(), items };
      log('Администратор', `Внесён ответ канала MAX (ИП Герцев И.Н.): цен ${Object.keys(items).length}/3 (досчитан НДС 22%)`, 'Ручной ввод · заявка №16414', 'u');
      if (S.kpDone) { S.kpDone = false; S.waiting = 'kp'; }
      closeModal(); render(); toast('Ответ ИП Герцева сохранён и учтён в своде', 'g'); break;
    }
    case 'gz-clear': S.gerzev = null; log('Администратор', 'Удалён ответ канала MAX (ИП Герцев И.Н.)', 'Заявка №16414', 'u'); closeModal(); render(); break;
    case 'rule-add':
      openModal(`<div class="modal-h"><h2>Новое правило коэффициента</h2><button class="x" data-close>×</button></div>
        <div class="grid3" style="margin-top:8px">
          <label class="field">Уровень<select id="nr-kind"><option value="art">Позиция (артикул)</option><option value="sup">Поставщик</option></select></label>
          <label class="field">Артикул или поставщик<input id="nr-cond" placeholder="напр. 501251 или Крамп"></label>
          <label class="field">Коэффициент<input id="nr-coef" type="number" step="0.05" value="1.35"></label>
        </div>
        <div class="btn-row" style="margin-top:14px"><button class="btn pri" data-act="rule-save">✓ Добавить правило</button><button class="btn" data-close>Отмена</button></div>`);
      break;
    case 'rule-save': {
      const kind = $('#nr-kind')?.value || 'art';
      const cond = ($('#nr-cond')?.value || '').trim();
      const coef = parseFloat(String($('#nr-coef')?.value || '').replace(',', '.'));
      if (!cond || !(coef > 0)) { toast('Заполните условие и коэффициент (> 0)', 'r'); break; }
      const label = kind === 'art' ? `Арт. ${cond}` : cond;
      S.customRules.push({ kind, cond, label, coef });
      log('Администратор', `Добавлено правило наценки: ${label} → коэф. ${coef}`, 'Матрица коэффициентов', 'u');
      if (S.kpDone) { S.kpDone = false; S.waiting = 'kp'; }
      closeModal(); render(); toast('Правило добавлено и учтено в расчёте', 'g'); break;
    }
    case 'rule-reset':
      S.coef = 1.3; S.origCoef = 1.285; S.restoreCoef = 1.45; S.usedCoef = 1.5;
      S.supCoef = { 'Армада': 1.3 }; S.dealCoef = null;
      S.lowTierOn = false; S.lowTierMax = 100; S.lowTierCoef = 3.0; S.customRules = [];
      S.rates = { EUR: { cbr: D.eurRate, markup: 0 }, USD: { cbr: 81.4, markup: 0 }, CNY: { cbr: 11.32, markup: 1 } };
      S.rate = D.eurRate;
      log('Администратор', 'Восстановлены эталонные коэффициенты и курсы', 'Матрица коэффициентов', 'u');
      render(); toast('Матрица коэффициентов сброшена к эталону'); break;
    case 'soon': toast('Раздел справочника доступен в рабочем контуре'); break;
    case 'xlsx-kp': download('kp'); break;
    case 'xlsx-svod': download('svod'); break;
    case 'xlsx-raw': {
      if (!window.XLSX) { toast('Модуль XLSX недоступен (нет сети)', 'r'); break; }
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([[1, '501251 нож подрез.', 300, 'шт'], [2, 'противорежущий нож 501839', 100, 'шт.'], [3, 'Сальник 041193 (17х40)', 150, 'шт'], [4, 'Нож 501060', 300, 'штук'], [5, '501059 втулка', 50, 'шт'], [6, 'манжета 041197', 50, 'шт'], [7, 'Кольцо резин. 041227', 50, 'шт'], [8, 'Кольцо резин. 041196', 50, 'шт']]);
      XLSX.utils.book_append_sheet(wb, ws, 'Заявка'); XLSX.writeFile(wb, 'заявка_16414.xlsx'); break;
    }
    case 'rawfile': openModal(`<div class="modal-h"><h2>Вложение · заявка.xlsx (Лист «Заявка»)</h2><div class="btn-row"><a class="btn sm pri" href="requests/zayavka_16414.xlsx" download="заявка_16414.xlsx" style="text-decoration:none">↓ Скачать исходник</a><button class="x" data-close>×</button></div></div>
      <div class="tbl"><table><thead><tr><th>A</th><th>B</th><th>C</th><th>D</th></tr></thead><tbody>
      <tr><td>1</td><td>501251 нож подрез.</td><td>300</td><td>шт</td></tr><tr><td>2</td><td>противорежущий нож 501839</td><td>100</td><td>шт.</td></tr>
      <tr><td>3</td><td>Сальник 041193 (17х40)</td><td>150</td><td>шт</td></tr><tr><td>4</td><td>Нож 501060</td><td>300</td><td>штук</td></tr>
      <tr><td>5</td><td>501059 втулка</td><td>50</td><td>шт</td></tr><tr><td>6</td><td>манжета 041197</td><td>50</td><td>шт</td></tr>
      <tr><td>7</td><td>Кольцо резин. 041227</td><td>50</td><td>шт</td></tr><tr><td>8</td><td>Кольцо резин. 041196</td><td>50</td><td>шт</td></tr></tbody></table></div>`); break;
    case 'fail':
      S.active = S.reserve; S.failover = true;
      log('Шлюз LLM', `Таймаут основного провайдера (3/3) → переключение на резерв ${model().name}`, 'Автоматический failover', 's');
      toast(`Переключено на резерв: ${model().name}`, 'r'); render(); break;
    case 'recover': S.active = S.primary; S.failover = false; log('Шлюз LLM', `Основной провайдер восстановлен → ${model().name}`, 'Healthcheck'); render(); break;
    case 'crash':
      openModal(`<div class="modal-h"><h2>Рестарт воркера</h2><button class="x" data-close>×</button></div><div id="crash-out"><p><span class="spin"></span> Перезапуск процесса…</p></div>`);
      setTimeout(() => { const o = $('#crash-out'); if (o) o.innerHTML = `<div class="callout green"><span class="ic">✓</span><div><b>Состояние восстановлено (14 с)</b><div class="small">Заявка №16414: шаг «${S.stage >= 0 ? D.steps[S.stage] : 'Новая'}». Повторных отправок SMTP: 0. Потерь очереди: 0.</div></div></div><button class="btn" data-close>Закрыть</button>`;
        log('Система', `Рестарт воркера: состояние №16414 восстановлено с шага «${S.stage >= 0 ? D.steps[S.stage] : 'Новая'}», дублей SMTP: 0`, 'PostgreSQL transactional outbox'); render(); }, 1800); break;
  }
});
document.addEventListener('toggle', e => {
  if (e.target.id === 'mail-tpl') S.mailOpen = e.target.open;
  if (e.target.id === 'max-tpl') S.maxOpen = e.target.open;
}, true);
document.addEventListener('input', e => {
  const gp = e.target.dataset?.gzp;
  if (gp != null) {
    const net = parseFloat(String(e.target.value).replace(',', '.')), el = $('#gz-vat-' + gp);
    if (el) el.textContent = net > 0 ? fmt(Math.round(net * 1.22 * 100) / 100) : '—';
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.rcpt) { S.recipients[t.dataset.rcpt] = t.checked; return; }
  if (t.id === 'role') {
    S.role = t.value;
    const allowed = S.role === 'manager' ? ['queue', 'deal', 'deal2'] : S.role === 'admin' ? ['queue', 'deal', 'deal2', 'catalogs', 'suppliers', 'settings', 'models'] : hashViews;
    if (t.value === 'head') S.view = 'analytics';
    else if (!allowed.includes(S.view)) S.view = 'queue';
    render();
    toast({ admin: 'Администратор: рабочая панель снабжения', manager: 'Менеджер: чтение статуса заявок', head: 'Руководитель: показатели и журнал аудита' }[t.value]);
    return;
  }
  if (t.id === 'coef') { const v = parseFloat(String(t.value).replace(',', '.')); if (v > 0) { if (S.supCoef['Армада'] === S.coef) S.supCoef['Армада'] = v; S.coef = v; log('Администратор', `Изменил коэффициент аналогов на ${v}`, 'Свод заявки №16414', 'u'); if (S.kpDone) { S.kpDone = false; S.waiting = 'kp'; } render(); } return; }
  if (t.id === 'rate') { const v = parseFloat(String(t.value).replace(',', '.')); if (v > 0) { S.rate = v; S.rates.EUR.cbr = v; S.rates.EUR.markup = 0; log('Администратор', `Задал курс € ${v}`, 'Свод заявки №16414', 'u'); render(); } return; }
  if (t.dataset.mcoef) {
    const k = t.dataset.mcoef;
    if (k === 'lowOn') { S.lowTierOn = t.checked; log('Администратор', `${t.checked ? 'Включён' : 'Отключён'} порог наценки мелких позиций (≤ ${S.lowTierMax} ₽ → ×${S.lowTierCoef})`, 'Матрица коэффициентов', 'u'); }
    else if (k === 'deal') {
      const raw = String(t.value).trim();
      const v = parseFloat(raw.replace(',', '.'));
      S.dealCoef = raw === '' ? null : (v > 0 ? v : S.dealCoef);
      log('Администратор', S.dealCoef != null ? `Задан спец. коэффициент ${S.dealCoef} для заявки №16414` : 'Снят спец. коэффициент заявки №16414', 'Матрица коэффициентов', 'u');
    } else {
      const v = parseFloat(String(t.value).replace(',', '.'));
      if (v > 0) {
        if (k === 'orig') S.origCoef = v;
        else if (k === 'analog') { if (S.supCoef['Армада'] === S.coef) S.supCoef['Армада'] = v; S.coef = v; }
        else if (k === 'restore') S.restoreCoef = v;
        else if (k === 'used') S.usedCoef = v;
        else if (k === 'armada') S.supCoef['Армада'] = v;
        else if (k === 'lowCoef') S.lowTierCoef = v;
        log('Администратор', `Обновлён коэффициент (${k}) → ${v}`, 'Матрица коэффициентов', 'u');
      }
    }
    if (S.kpDone) { S.kpDone = false; S.waiting = 'kp'; }
    render(); return;
  }
  if (t.dataset.rcoef != null) {
    const v = parseFloat(String(t.value).replace(',', '.')), r = S.customRules[+t.dataset.rcoef];
    if (r && v > 0) { r.coef = v; log('Администратор', `Изменён коэффициент правила ${r.label} → ${v}`, 'Матрица коэффициентов', 'u'); if (S.kpDone) { S.kpDone = false; S.waiting = 'kp'; } render(); }
    return;
  }
  if (t.dataset.rcbr || t.dataset.rmkp) {
    const cur = t.dataset.rcbr || t.dataset.rmkp, r = S.rates[cur];
    const v = parseFloat(String(t.value).replace(',', '.'));
    if (r && !isNaN(v)) {
      if (t.dataset.rcbr && v > 0) r.cbr = v;
      if (t.dataset.rmkp) r.markup = v;
      if (cur === 'EUR') S.rate = Math.round(r.cbr * (1 + r.markup / 100) * 100) / 100;
      log('Администратор', `Обновлён курс ${cur}: ЦБ ${r.cbr}, надбавка ${r.markup}%`, 'Курсы валют', 'u');
      render();
    }
    return;
  }
  if (t.id === 'limit') { S.limit = +t.value || S.limit; render(); return; }
  if (t.dataset.deliv) { S.delivery[t.dataset.deliv] = parseFloat(String(t.value).replace(',', '.')) || 0; render(); return; }
});

const hashViews = ['queue', 'deal', 'deal2', 'catalogs', 'suppliers', 'models', 'settings', 'analytics', 'journal'];
function applyHash() {
  const h = location.hash.replace('#', '');
  if (h === 'arch' || h === 'modeltest') { location.replace('kp.html#' + h); return; }
  if (h === 'analytics' || h === 'journal') S.role = 'head';
  if (hashViews.includes(h)) openView(h);
}
function resetAll() {
  S = fresh(); tasks = []; closeZoom(); closeModal(); render();
  if (window.ON_DEMO_RESET) window.ON_DEMO_RESET();
}
window.addEventListener('hashchange', applyHash);
window.APP = { get S() { return S; }, D, later, tick, log, spend, model, toast, openModal, closeModal, pill, fmt, fmt0, esc, render, openView, start, showCatalog, showOffer, showCheck, openGerzevModal, confirmMail, sendMail, confirmKP, checkList, defMailBody, defMailSubj, resetAll };
if (hashViews.includes(location.hash.replace('#', ''))) applyHash(); else render();
})();
