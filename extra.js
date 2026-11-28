/* Дополнительные экраны демо: заявка-фото (сделка 16431), протокол теста моделей, архитектура и потоки данных.
   Работает через window.APP, который публикует app.js. */
(() => {
const A = () => window.APP;
const S = () => window.APP.S;

/* ---------- Данные: сделка 16431, рукописная заявка на фото ---------- */
// Координаты строк на фото в % кадра (см. генератор фото), координаты строк каталога — по текстовому слою PDF.
const PHOTO = {
  img: 'requests/zayavka_16431.jpg', file: 'IMG_2041.jpg',
  lines: [{ x: 20.7, y: 19.14, w: 42.54, h: 6.68 }, { x: 20.28, y: 27.35, w: 57.53, h: 6.9 }, { x: 19.85, y: 35.03, w: 64.01, h: 7.47 }, { x: 19.43, y: 43.2, w: 47.09, h: 6.68 }, { x: 19.01, y: 51.27, w: 59.13, h: 6.88 }],
  pd: { x: 18.44, y: 63.38, w: 44.78, h: 5.03 }, sign: { x: 61.86, y: 69.85, w: 18.9, h: 6.32 },
};
const L2 = [
  { raw: '501250 нож / 4 шт', art: '501250', name: 'Нож', qty: 4, ocr: 97, cat: { page: 53, node: '51/045', posn: 16, spec: '2 шт. в узле', y: 33.88 } },
  { raw: '041194 кольцо стоп. — 10 шт', art: '041194', name: 'Кольцо стопорное', qty: 10, ocr: 95, cat: { page: 53, node: '51/045', posn: 22, spec: '40x1,75 - DIN 472', y: 42.69 } },
  { raw: '02510? подшипник 3203 — 6 шт', art: null, name: 'Подшипник 3203', qty: 6, ocr: 41, ask: true },
  { raw: '501105 гайка — 6 шт', art: '501105', name: 'Гайка', qty: 6, ocr: 96, cat: { page: 53, node: '51/045', posn: 25, spec: 'M17x1', y: 47.09 } },
  { raw: '041200 кольцо 30×2 — 10 шт', art: '041200', name: 'Кольцо', qty: 10, ocr: 93, cat: { page: 53, node: '51/045', posn: 29, spec: '30x2', y: 52.96 } },
];
const CAND = [
  { art: '025103', spec: '6202 2RS-C3', fit: false, why: 'типоразмер 6202, а в заявке 3203 — отброшен', cat: { page: 53, node: '51/045', posn: 27, spec: '6202 2RS-C3', y: 50.03 } },
  { art: '025104', spec: '3203 2RS-C3', fit: true, why: '3203, резиновые уплотнения 2RS', cat: { page: 53, node: '51/045', posn: 24, spec: '3203 2RS-C3', y: 45.62 } },
  { art: '025105', spec: '3203 Z-C3', fit: true, why: '3203, металлическая шайба Z', cat: { page: 55, node: '51/061', posn: 16, spec: '3203 Z-C3', y: 33.88 } },
];

/* ---------- Данные: тест моделей (иллюстративные цифры) ---------- */
const MT_SET = [['XLSX', 8], ['PDF с текстом', 4], ['Скан / фото', 4], ['Рукопись', 2], ['300 строк, частями', 1], ['Смешанная', 1]];
const MT = [
  { id: 'ygpt', rows: 97.8, arts: 96.1, falseOk: 0, manual: 6.5, asks: 4, sec: 41, rub: 128, by: [100, 99.1, 95.2, 88.0, 98.7, 96.0] },
  { id: 'alice', rows: 96.4, arts: 94.8, falseOk: 0, manual: 8.0, asks: 5, sec: 33, rub: 96, by: [100, 98.4, 92.6, 84.0, 97.3, 95.0] },
  { id: 'qwen', rows: 98.3, arts: 96.9, falseOk: 1, manual: 5.9, asks: 3, sec: 58, rub: 142, by: [100, 99.4, 96.1, 90.0, 99.0, 97.0] },
  { id: 'kimi', rows: 97.1, arts: 95.5, falseOk: 0, manual: 7.2, asks: 4, sec: 64, rub: 151, by: [100, 98.9, 94.0, 86.0, 98.0, 96.0] },
];
const MT_TOTAL = 20 * MT.length;

window.EXTRA_STATE = () => ({
  d2: { stage: -1, ocr: 0, checked: 0, answer: null, orig: false },
  mt: { prog: 0, run: false, thr: { rows: '', arts: '', manual: '' } },
  flow: null,
});

/* ---------- Сделка 16431: сценарий ---------- */
function d2Status() {
  const d = S().d2;
  if (S().stopped && d.stage >= 0 && d.stage < 5) return ['red', 'Остановлено: общий стоп'];
  if (d.stage < 0) return ['grey', 'Новая'];
  if (d.stage <= 2) return ['blue', 'Разбор фото…'];
  if (d.stage === 3) return ['yellow', 'Ждёт ответа менеджера'];
  if (d.stage === 4) return ['blue', 'Артикулы…'];
  return ['blue', 'Разобрана → источники'];
}
window.EXTRA_QUEUE = id => id === 16431 ? d2Status() : null;
window.EXTRA_WAITING = () => S().d2.stage === 3 ? 1 : 0;

function d2Start() {
  const d = S().d2, { log, later, render, tick } = A();
  if (d.stage >= 0) return;
  d.stage = 0; S().view = 'deal2';
  log('Агент', 'Забрал сделку 16431 (срочно). Вложение — фото с телефона IMG_2041.jpg, текста в сделке нет', 'Стадия «Отправлено в снабжение» в Битрикс24');
  render();
  later(1000, () => {
    tick(1); d.stage = 1;
    log('Агент', 'Нашёл на фото персональные данные: имя, телефон и подпись. Закрасил их до отправки в OCR и модель', 'Маскирование ПД в LLM-шлюзе: поиск телефонов и ФИО, область подписи. ТЗ п. 12');
    render(); later(1200, d2Ocr);
  });
}
function d2Ocr() {
  const d = S().d2, { log, later, render, tick, spend, toast } = A();
  d.stage = 2;
  if (d.ocr < L2.length) { d.ocr++; spend(0.9, 600); render(); later(750, d2Ocr); return; }
  tick(1);
  log('Агент', 'Распознал фото: 5 строк. В строке 3 последняя цифра артикула неразборчива — «4» или «5», уверенность 41%', `Yandex Vision OCR + ${A().model().name}`);
  log('Агент', 'Строку 3 не угадывает. По шаблону 02510? в каталогах 3 артикула, описанию «подшипник 3203» подходят два: 025104 и 025105. Задал вопрос менеджеру в сделке', 'ТЗ п. 3: неразборчивую строку не угадывать, а спросить ответственного');
  d.stage = 3; render(); toast('Агент задал вопрос менеджеру по строке 3 — остальные строки проверяет');
  later(600, d2Check);
}
function d2Check() {
  const d = S().d2, { later, render, spend, log, tick } = A();
  const need = d.answer ? L2.length : L2.length - 1;
  if (d.checked < need) { d.checked++; spend(1.8, 1100); render(); later(600, d2Check); return; }
  if (!d.answer) { tick(3); log('Агент', 'Проверил 4 разборчивые строки по каталогу Rota Disc 2008 (узел 51/045). Ждёт ответа по строке 3', 'Каталог «Rota Disc 2008 і старше», стр. 53'); render(); return; }
  tick(2); d.stage = 5;
  log('Агент', '5 из 5 строк учтены: 4 распознаны с фото, 1 уточнена менеджером. Дальше — пять источников и письма, как в сделке 16414', 'Сверка полноты: строк на фото 5, в разборе 5');
  render(); A().toast('Сделка 16431 разобрана полностью', 'g');
}
function d2Answer(art) {
  const d = S().d2, { log, render, later, tick, toast } = A();
  if (d.stage !== 3) return;
  if (!art) { toast('Агент напомнит менеджеру через 2 часа. Строка 3 остаётся «на уточнении» и в запрос не попадёт'); log('Менеджер', 'Ответил: «уточню у клиента позже»', 'Комментарий в сделке Б24', 'u'); render(); return; }
  d.answer = art; tick(12);
  log('Менеджер', `Ответил в сделке: «${art}, ${art === '025104' ? 'с резиновыми уплотнениями, как в прошлый раз' : 'с металлической шайбой'}»`, 'Комментарий в сделке Б24 · ответ сотрудника', 'u');
  d.stage = 4; render(); later(500, d2Check);
}

/* ---------- Отрисовка: сделка 16431 ---------- */
function catBtn(c, art, label) { return `<button class="link small" data-xcat='${JSON.stringify({ ...c, art })}'>${label || 'открыть стр. ' + c.page}</button>`; }
function vDeal2() {
  const { pill, esc } = A(), d = S().d2, [tone, st] = d2Status();
  const head = `<div class="box"><div class="box-h"><h2>Сделка 16431 · Geringhoff · ООО «Агро-Степь»</h2><div class="btn-row">${pill('red', 'Срочно')}${pill(tone, st)}</div></div>
    <p class="small muted" style="margin:0">Вторая демонстрационная заявка: не таблица, а фото рукописного листа. Показывает разбор фото, скрытие персональных данных и вопрос менеджеру вместо угадывания.</p></div>`;
  if (d.stage < 0) return head + `<div class="empty">Менеджер прислал в сделку только фото. <button class="btn pri adm" data-x2="d2start" style="margin-left:8px">Взять в работу</button></div>`;

  const box = (b, cls, n) => `<div class="bx ${cls}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%">${n ? `<span class="n">${n}</span>` : ''}</div>`;
  const masked = d.stage >= 1 && !d.orig;
  const overlays = PHOTO.lines.map((b, i) => {
    if (i < d.ocr) return box(b, L2[i].ask && !d.answer ? 'ask' : 'ok', i + 1);
    if (d.stage === 2 && i === d.ocr) return box(b, 'scan', '');
    return '';
  }).join('') + (masked ? `<div class="mask" style="left:${PHOTO.pd.x}%;top:${PHOTO.pd.y}%;width:${PHOTO.pd.w}%;height:${PHOTO.pd.h}%">ПД скрыты</div><div class="mask" style="left:${PHOTO.sign.x}%;top:${PHOTO.sign.y}%;width:${PHOTO.sign.w}%;height:${PHOTO.sign.h}%">подпись</div>` : '');
  const photo = `<div class="box"><div class="box-h"><h2>Вложение: ${PHOTO.file}</h2>
      ${d.stage >= 1 ? `<button class="btn sm" data-x2="d2orig">${d.orig ? 'Как видит модель' : 'Показать оригинал'}</button>` : ''}</div>
    <div class="ph"><img src="${PHOTO.img}" alt="Фото рукописной заявки">${overlays}</div>
    ${d.stage >= 1 ? `<p class="small muted" style="margin:8px 0 0">${d.orig ? 'Оригинал виден только в панели сотрудникам с доступом к сделке.' : 'В OCR и модель уходит кадр с закрашенными именем, телефоном и подписью. Оригинал хранится на сервере.'}</p>` : ''}</div>`;

  const rows = L2.slice(0, d.ocr).map((l, i) => {
    let art = l.art, status, how = '';
    if (l.ask) {
      if (d.answer) { art = d.answer; const c = CAND.find(x => x.art === d.answer); status = d.checked >= L2.length ? pill('green', 'уточнено менеджером') : '<span class="spin"></span>'; how = `ответ менеджера в Б24 · узел ${c.cat.node}, поз. ${c.cat.posn} (${c.spec}) ${catBtn(c.cat, c.art)}`; }
      else { art = '02510<b style="color:var(--y)">?</b>'; status = d.stage >= 3 ? pill('yellow', 'вопрос менеджеру') : '<span class="spin"></span>'; how = 'последняя цифра неразборчива — артикул не угадывается'; }
    } else {
      const idx = [0, 1, 3, 4].indexOf(i), done = idx < d.checked;
      status = done ? pill('green', 'найден в каталоге') : d.stage >= 3 ? '<span class="spin"></span>' : '<span class="muted small">ждёт проверки</span>';
      if (done) how = `Rota Disc 2008, узел ${l.cat.node}, поз. ${l.cat.posn}${l.cat.spec && !l.cat.spec.includes('узле') ? ' (' + l.cat.spec + ')' : ''} ${catBtn(l.cat, l.art)}`;
    }
    return `<tr class="fresh"><td class="num muted">${i + 1}</td><td class="small" style="font-style:italic">«${esc(l.raw)}»</td><td class="mono">${art}</td><td>${l.name}</td><td class="num">${l.qty}</td>
      <td>${pill(l.ocr >= 90 ? 'green' : 'yellow', l.ocr + '%')}</td><td>${status}</td><td class="small">${how}</td></tr>`;
  }).join('');
  const table = `<div class="box"><div class="box-h"><h2>Распознанные строки</h2>${d.ocr === 5 ? pill(d.answer ? 'green' : 'yellow', d.answer ? '5 из 5 строк учтены' : '4 строки разобраны · 1 на уточнении') : pill('blue', `Распознаётся: ${d.ocr} из 5`)}</div>
    <p class="lead" style="margin-bottom:10px">Порядок и количество — как на листе. Уверенность OCR ниже порога → строка не идёт дальше без человека.</p>
    <div class="tbl" style="overflow:auto"><table><thead><tr><th>№</th><th>Как написано</th><th>Артикул</th><th>Наименование</th><th class="num">Кол-во</th><th>OCR</th><th>Статус</th><th>Как проверено</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="8" class="muted">${d.stage === 0 ? 'Агент открывает вложение…' : 'Скрывает персональные данные перед распознаванием…'}</td></tr>`}</tbody></table></div></div>`;

  let ask = '';
  if (d.stage >= 3) {
    ask = `<div class="box"><div class="box-h"><h2>Вопрос менеджеру в сделке Б24</h2>${d.answer ? pill('green', 'ответ получен') : pill('yellow', 'ждём ответ')}</div>
      <div class="thread"><div class="msg"><div class="who">Агент снабжения · комментарий в сделке 16431</div>
        По строке 3 на фото последняя цифра артикула неразборчива: <b>02510?</b>, «подшипник 3203». В каталогах Geringhoff подходят два артикула — какой нужен клиенту?
        <div class="tbl" style="margin-top:8px"><table><thead><tr><th>Артикул</th><th>Обозначение</th><th>Где в каталоге</th><th>Вывод агента</th></tr></thead><tbody>
        ${CAND.map(c => `<tr class="${c.fit ? '' : 'muted'}"><td class="mono">${c.art}</td><td>${c.spec}</td><td class="small">Rota Disc 2008, узел ${c.cat.node}, поз. ${c.cat.posn} ${catBtn(c.cat, c.art)}</td><td class="small">${c.fit ? pill('blue', 'подходит') : pill('grey', 'не подходит')} ${c.why}</td></tr>`).join('')}
        </tbody></table></div></div>
        ${d.answer ? `<div class="msg me"><div class="who">Менеджер Петрова Е. · ответ в сделке</div>${d.answer}, ${d.answer === '025104' ? 'с резиновыми уплотнениями, как в прошлый раз' : 'с металлической шайбой'}.</div>` :
        `<div class="btn-row" style="margin-top:10px"><span class="small muted">Ответить как менеджер:</span><button class="btn sm pri" data-x2="d2ans" data-v="025104">025104 (2RS)</button><button class="btn sm" data-x2="d2ans" data-v="025105">025105 (Z)</button><button class="btn sm" data-x2="d2ans" data-v="">Уточню у клиента позже</button></div>`}
      </div></div>`;
  }
  const done = d.stage >= 5 ? `<div class="callout green"><span class="ic">✓</span><div><b>Заявка с фото разобрана полностью: 5 из 5 строк</b><div class="small">4 строки распознаны и проверены по каталогу автоматически, 1 уточнена менеджером. Дальше — пять источников, письма поставщикам, свод и КП, как в сделке 16414.</div></div><button class="btn sm" data-view="deal" style="margin-left:auto">Открыть сделку 16414</button></div>` : '';
  return head + done + `<div class="grid2" style="grid-template-columns:minmax(250px,0.68fr) minmax(0,1.32fr);align-items:start"><div>${photo}</div><div>${table}${ask}</div></div>`;
}

function openCat(c) {
  const { openModal, pill } = A(), CATS = window.CATALOGS || [];
  openModal(`<div class="modal-h"><h2>Источник: каталог Rota Disc 2008, узел ${c.node}</h2><button class="x" data-close>×</button></div>
    <div class="cat-side"><div class="cat-view"><img src="catalog/rd2008_p${c.page}.png" alt="Страница каталога ${c.page}">
      <div class="cat-hl" style="left:5.7%;top:${c.y - .3}%;width:65%;height:1.8%"></div></div>
    <div style="min-width:240px"><dl class="kv" style="grid-template-columns:110px 1fr"><dt>Артикул</dt><dd class="mono">${c.art}</dd>
      <dt>Файл</dt><dd>Geringhoff Rota Disc 2008 і старше.pdf</dd><dt>Страница</dt><dd>${c.page} из 443</dd><dt>Узел</dt><dd>${c.node}</dd><dt>Позиция</dt><dd>${c.posn}</dd><dt>Примечание</dt><dd>${c.spec || '—'}</dd>
      <dt>Встречается</dt><dd class="small">в ${CATS.filter(k => k.hits[c.art]).length || 'нескольких'} каталогах</dd></dl>
      <p class="small muted" style="margin-top:12px">Точная страница и строка таблицы — источник проверки. ${pill('green', 'найден в текстовом слое PDF')}</p></div></div>`, true);
}

/* ---------- Тест моделей (этап 0) ---------- */
function mtRun() {
  const m = S().mt, { later, render, log } = A();
  if (m.run) return;
  m.run = true; m.prog = 0;
  log('Агент', 'Запущен тест моделей: 20 одинаковых исторических заявок × 4 модели, OCR — Yandex Vision', 'Этап 0, ТЗ п. 2 и п. 11');
  const step = () => { if (m.prog < MT_TOTAL) { m.prog = Math.min(MT_TOTAL, m.prog + 2); render(); later(160, step); } else { m.run = false; log('Агент', 'Тест моделей завершён, протокол сформирован. Выбор основной и резервной модели — за заказчиком', 'Протокол теста, этап 0'); render(); A().toast('Протокол теста готов', 'g'); } };
  render(); later(200, step);
}
function vModelTest() {
  const { pill, fmt, D } = A(), m = S().mt, done = m.prog >= MT_TOTAL && !m.run;
  const name = id => D.models.find(x => x.id === id);
  const progress = MT.map((r, k) => {
    const filled = Math.min(20, Math.max(0, Math.floor(m.prog / MT.length) + (m.prog % MT.length > k ? 1 : 0)));
    return `<tr><td><b>${name(r.id).name}</b><div class="small muted">${name(r.id).provider}</div></td><td><div class="cells">${Array.from({ length: 20 }, (_, i) => `<i class="${i < filled ? (r.falseOk && i === 13 ? 'bad' : 'on') : ''}"></i>`).join('')}</div></td><td class="num">${filled} из 20</td></tr>`;
  }).join('');
  const best = (key, low) => { const v = MT.map(r => r[key]); return low ? Math.min(...v) : Math.max(...v); };
  const cell = (r, key, suf, low) => `<td class="num ${r[key] === best(key, low) ? 'bestc' : ''}">${String(r[key]).replace('.', ',')}${suf}</td>`;
  const results = done ? `<div class="box"><div class="box-h"><h2>Результаты</h2>${pill('yellow', 'цифры иллюстративные')}</div>
    <div class="tbl" style="overflow:auto"><table><thead><tr><th>Модель</th><th class="num">Строк без ошибки</th><th class="num">Артикулов верно</th><th class="num">Ложно «найдено»</th><th class="num">Ручных правок</th><th class="num">Вопросов менеджеру</th><th class="num">Время на заявку</th><th class="num">₽ за заявку</th><th>Где обработка</th><th></th></tr></thead><tbody>
    ${MT.map(r => `<tr class="${r.falseOk ? 'low' : ''}"><td><b>${name(r.id).name}</b>${r.id === S().primary ? ' ' + pill('blue', 'основная') : r.id === S().reserve ? ' ' + pill('grey', 'резервная') : ''}</td>
      ${cell(r, 'rows', '%')}${cell(r, 'arts', '%')}<td class="num">${r.falseOk ? `<b style="color:var(--r)">${r.falseOk}</b>` : '0'}</td>${cell(r, 'manual', '%', true)}<td class="num">${r.asks}</td>${cell(r, 'sec', ' с', true)}${cell(r, 'rub', ' ₽', true)}
      <td class="small">${name(r.id).where}</td><td class="adm"><div class="btn-row"><button class="btn sm" data-x2="mtprim" data-v="${r.id}">Основная</button><button class="btn sm" data-x2="mtres" data-v="${r.id}">Резерв</button></div></td></tr>`).join('')}
    </tbody></table></div>
    <div class="callout red" style="margin-top:12px"><span class="ic">!</span><div class="small"><b>Самая точная модель не обязательно лучшая.</b> У Qwen3-235B выше точность, но 1 ложно подтверждённый артикул: в заявке был несуществующий номер, а модель отметила его как найденный. Для приёмки (0 неподтверждённых позиций в КП) это критичнее, чем 1–2% точности.</div></div>
    <h2 style="margin:14px 0 8px">Точность строк по типу заявки</h2>
    <div class="tbl" style="overflow:auto"><table><thead><tr><th>Модель</th>${MT_SET.map(([t, n]) => `<th class="num">${t}<div class="small muted">${n} шт.</div></th>`).join('')}</tr></thead><tbody>
    ${MT.map(r => `<tr><td><b>${name(r.id).name}</b></td>${r.by.map(v => `<td class="num ${v < 90 ? 'warnc' : ''}">${fmt(v, 1)}%</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="small muted" style="margin-top:8px">Рукопись — самое слабое место у всех моделей. Поэтому для неё порог уверенности выше, а спорные строки уходят менеджеру (см. сделку 16431).</p></div>` : '';
  const thr = m.thr;
  return `<h1>Тест моделей · этап 0</h1><p class="lead">Как будет выглядеть письменный протокол (ТЗ п. 2 и 11, вопросы 1.5 и 5.2). Одинаковые 20 исторических заявок для каждой модели. Цифры ниже — пример формы, реальные будут после прогона на ваших заявках.</p>
  <div class="grid2" style="align-items:start"><div class="box"><div class="box-h"><h2>Набор: 20 исторических заявок</h2></div>
    <div class="tbl"><table><tbody>${MT_SET.map(([t, n]) => `<tr><td>${t}</td><td class="num">${n}</td></tr>`).join('')}</tbody></table></div>
    <p class="small muted" style="margin:8px 0 0">Эталон для каждой заявки — ваш фактический разбор и расчёт. Реальные письма не отправляются.</p></div>
  <div class="box"><div class="box-h"><h2>Метрики протокола</h2></div><ul class="small" style="margin:0;padding-left:18px">
    <li><b>Строк без ошибки</b> — артикул, количество, единица и порядок совпали с эталоном</li>
    <li><b>Артикулов верно</b> — найден правильный артикул с источником</li>
    <li><b>Ложно «найдено»</b> — модель подтвердила то, чего нет в источниках. Должно быть 0</li>
    <li><b>Ручных правок</b> — доля строк, которые пришлось исправить сотруднику</li>
    <li><b>Время и ₽ за заявку</b> — по фактическим счетам провайдеров</li>
    <li><b>Где обработка</b> — страна и провайдер по договору</li></ul></div></div>
  <div class="box"><div class="box-h"><h2>Прогон</h2><div class="btn-row">${m.prog ? pill(done ? 'green' : 'blue', done ? 'завершён' : `идёт: ${m.prog} из ${MT_TOTAL}`) : ''}<button class="btn pri adm" data-x2="mtrun" ${m.run ? 'disabled' : ''}>${done ? 'Прогнать заново' : '▶ Запустить тест'}</button></div></div>
    <div class="tbl"><table><tbody>${progress}</tbody></table></div></div>
  ${results}
  <div class="box"><div class="box-h"><h2>Пороги приёмки</h2><span class="small muted">заполняет заказчик после протокола — ТЗ п. 11: «точные пороги не выдумываются заранее»</span></div>
    <div class="grid3"><label class="field">Строк без ошибки, не ниже, %<input data-thr="rows" value="${thr.rows}" placeholder="согласует заказчик"></label>
    <label class="field">Артикулов верно, не ниже, %<input data-thr="arts" value="${thr.arts}" placeholder="согласует заказчик"></label>
    <label class="field">Ручных правок, не выше, %<input data-thr="manual" value="${thr.manual}" placeholder="согласует заказчик"></label></div>
    <p class="small muted" style="margin:10px 0 0">Ложно «найдено» — всегда 0, это не обсуждается. Основную и резервную модель выбирает заказчик: кнопки в таблице результатов сразу меняют модель на экране «Модели и лимиты».</p></div>`;
}

/* ---------- Архитектура и потоки данных ---------- */
const N = {
  b24: [30, 60, 190, 'Битрикс24', 'сделки, файлы, стадии'], mail: [30, 150, 190, 'Почта snab@detali-on.ru', 'IMAP / SMTP · BCC'], c1: [30, 240, 190, '1С УТ 11', 'утренняя выгрузка XLSX'],
  sup: [30, 330, 190, 'Поставщики', 'переписка через snab@'], users: [30, 420, 190, 'Сотрудники Деталиона', 'браузер, HTTPS, 3 роли'],
  integ: [290, 70, 230, 'Интеграции', 'Б24 REST · IMAP/SMTP · XLSX'], orch: [290, 160, 230, 'Оркестратор', 'очередь, состояния, без дублей'],
  db: [290, 250, 230, 'PostgreSQL', 'заявки, источники, история цен'], audit: [290, 340, 230, 'Журнал аудита', 'действие, время, основание'], panel: [290, 420, 230, 'Веб-панель', 'очередь, подтверждения, стоп'],
  gw: [545, 70, 225, 'LLM-шлюз', 'скрытие ПД, резерв, лимиты'], fin: [545, 160, 225, 'Финансы и проверка', 'наценки, НДС, курсы — код'],
  xlsx: [545, 250, 225, 'XLSX по шаблонам', 'защищённые ячейки, хеш'], sec: [545, 340, 225, 'Секреты', 'ключи и пароли в Lockbox'], bak: [545, 420, 225, 'Резервное копирование', 'ночью, с шифрованием'],
  yai: [850, 50, 230, 'Yandex AI Studio', 'основная модель · РФ'], cru: [850, 130, 230, 'Cloud.ru Models', 'резервная модель · РФ'], ocr: [850, 210, 230, 'Yandex Vision OCR', 'фото и сканы · РФ'],
  disk: [850, 290, 230, 'Яндекс Диск', 'папки сделок, без ПД физлиц'], s3: [850, 370, 230, 'Object Storage', 'бэкапы 30 дней · РФ'], cbr: [850, 450, 230, 'ЦБ РФ', 'курсы EUR, USD, CNY'],
};
const FLOWS = [
  { n: 1, a: 'b24', b: 'integ', p: [[220, 88], [290, 92]], t: 'Битрикс24 ⇄ сервер', data: 'Сделка: номер, клиент, бренд, срочность, комментарии, вложения. Обратно — стадии, комментарии, подтверждённое КП', pd: 'Да: контакты клиента в карточке и вложениях', geo: 'РФ: Б24 → сервер в Yandex Cloud', keep: 'На сервере — пока сделка в работе + 12 мес. (предложение, срок утверждает заказчик)' },
  { n: 2, a: 'mail', b: 'integ', p: [[220, 178], [290, 104]], t: 'Почта ⇄ сервер', data: 'Запросы поставщикам (From и BCC snab@), ответы и вложения-прайсы', pd: 'Да: ФИО и контакты представителей поставщиков', geo: 'РФ: почтовый сервер заказчика → сервер', keep: 'Письма остаются в ящике; на сервере — извлечённые цены и ссылка на письмо' },
  { n: 3, a: 'c1', b: 'integ', p: [[220, 268], [290, 116]], t: '1С → сервер', data: 'XLSX свободных остатков: артикул, количество, склад, дата', pd: 'Нет', geo: 'РФ', keep: 'Последние 30 выгрузок' },
  { n: 4, a: 'sup', b: 'mail', p: [[30, 358], [14, 358], [14, 178], [30, 178]], t: 'Поставщики ⇄ почта', data: 'Обычная деловая переписка отдела снабжения', pd: 'Да', geo: 'Почта заказчика', keep: 'По регламенту почты заказчика' },
  { n: 5, a: 'users', b: 'panel', p: [[220, 448], [290, 448]], t: 'Сотрудники ⇄ панель', data: 'Очередь, карточки, подтверждения рассылки и КП, журнал', pd: 'Да, по ролям', geo: 'РФ, HTTPS', keep: 'Журнал действий — 3 года (предложение)' },
  { n: 6, a: 'gw', b: 'yai', p: [[770, 90], [850, 78]], t: 'LLM-шлюз → Yandex AI Studio', data: 'Строки заявки и тексты ответов поставщиков после скрытия ФИО, телефонов, email и подписей', pd: 'Нет: скрываются до отправки', geo: 'РФ, Yandex Cloud', keep: 'Логирование запросов у провайдера отключается флагом запроса; подтвердить в договоре' },
  { n: 7, a: 'gw', b: 'cru', p: [[770, 100], [850, 158]], t: 'LLM-шлюз → Cloud.ru (резерв)', data: 'То же, что поток 6, только при сбое основной модели', pd: 'Нет: скрываются до отправки', geo: 'РФ, Cloud.ru', keep: 'Подключается после проверки условий обработки (ТЗ п. 2)' },
  { n: 8, a: 'gw', b: 'ocr', p: [[770, 114], [850, 238]], t: 'LLM-шлюз → Vision OCR', data: 'Изображения заявок: кадр обрезан по таблице, подпись и найденные телефоны закрашены', pd: 'Возможен остаточный риск: ПД на фото (ТЗ п. 12)', geo: 'РФ, Yandex Cloud', keep: 'Синхронный вызов, без хранения у провайдера; подтвердить в договоре' },
  { n: 9, a: 'xlsx', b: 'disk', p: [[770, 278], [850, 318]], t: 'Сервер → Яндекс Диск', data: 'Свод и КП по папкам сделок', pd: 'Нет ПД физлиц; полные КП с контактами — в Б24', geo: 'РФ', keep: 'По регламенту заказчика' },
  { n: 10, a: 'bak', b: 's3', p: [[770, 448], [850, 398]], t: 'Резервные копии → Object Storage', data: 'Дамп базы и файлы, зашифрованные до отправки', pd: 'Да, только в зашифрованном виде', geo: 'РФ, Yandex Cloud', keep: '30 дней, затем удаляются автоматически' },
  { n: 11, a: 'cbr', b: 'fin', p: [[850, 478], [810, 478], [810, 188], [770, 188]], t: 'ЦБ РФ → финансы', data: 'Официальные курсы EUR, USD, CNY с датой', pd: 'Нет', geo: 'РФ, публичный сервис cbr.ru', keep: 'История курсов хранится для пересчёта версий КП' },
];
const INNER = [[[405, 126], [405, 160]], [[405, 216], [405, 250]], [[405, 306], [405, 340]], [[405, 396], [405, 420]], [[520, 188], [545, 188]], [[520, 172], [545, 112]], [[657, 216], [657, 250]], [[520, 290], [532, 290], [532, 448], [545, 448]]];

function vArch() {
  const f = S().flow, fl = FLOWS.find(x => x.n === f);
  const on = id => fl && (fl.a === id || fl.b === id);
  const node = (id, [x, y, w, t, s]) => `<g class="nd ${on(id) ? 'on' : ''}" ${['yai', 'cru', 'ocr', 'disk', 's3', 'cbr'].includes(id) ? 'data-ext="1"' : ''}><rect x="${x}" y="${y}" width="${w}" height="56" rx="8"/><text x="${x + 12}" y="${y + 23}" class="t1">${t}</text><text x="${x + 12}" y="${y + 42}" class="t2">${s}</text></g>`;
  const pts = p => p.map(q => q.join(',')).join(' ');
  const mid = p => { const a = p[Math.floor((p.length - 1) / 2)], b = p[Math.floor((p.length - 1) / 2) + 1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const svg = `<svg class="arch" viewBox="0 0 1100 610" role="img" aria-label="Схема архитектуры и потоков данных">
    <defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#7A8496"/></marker>
    <marker id="ar2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#2453A0"/></marker></defs>
    <text x="20" y="40" class="grp">Системы Деталиона</text>
    <rect x="270" y="30" width="520" height="476" rx="12" class="frame"/><text x="290" y="54" class="grp">Сервер агента · Yandex Cloud, РФ · аккаунт ООО «Деталион»</text>
    <text x="850" y="36" class="grp">Сервисы в РФ · аккаунты Деталиона</text>
    ${INNER.map(p => `<polyline points="${pts(p)}" class="in"/>`).join('')}
    ${Object.entries(N).map(([id, v]) => node(id, v)).join('')}
    ${FLOWS.map(x => { const [mx, my] = mid(x.p); return `<g class="fl ${f === x.n ? 'on' : ''}" data-xflow="${x.n}"><polyline points="${pts(x.p)}" marker-end="url(#${f === x.n ? 'ar2' : 'ar'})" ${[1, 2, 4, 5].includes(x.n) ? `marker-start="url(#${f === x.n ? 'ar2' : 'ar'})"` : ''}/><circle cx="${mx}" cy="${my}" r="11"/><text x="${mx}" y="${my + 4}" text-anchor="middle">${x.n}</text></g>`; }).join('')}
    <rect x="20" y="530" width="770" height="60" rx="10" class="off"/><text x="40" y="556" class="t1">Не затрагиваем</text><text x="40" y="576" class="t2">ИИ-аудитор продаж (Google Apps Script → OpenAI) и действующий Google Drive — без изменений и без подключения (ТЗ п. 12)</text>
    <text x="850" y="545" class="t2">Нажмите на номер потока или строку</text><text x="850" y="563" class="t2">таблицы — подсветятся участники</text>
  </svg>`;
  const rows = FLOWS.map(x => `<tr class="click ${f === x.n ? 'sel' : ''}" data-xflow="${x.n}"><td class="num"><b>${x.n}</b></td><td><b>${x.t}</b></td><td class="small">${x.data}</td><td class="small">${x.pd}</td><td class="small">${x.geo}</td><td class="small">${x.keep}</td></tr>`).join('');
  return `<div class="box-h" style="margin-bottom:4px"><h1>Архитектура и потоки данных</h1><button class="btn sm noprint" data-x2="print">Распечатать / сохранить в PDF</button></div>
  <p class="lead">Ответ на вопросы 1.1, 1.4 и 2.1: где обрабатываются данные, что уходит в модель и что хранится. Схема для приложения к предложению.</p>
  <div class="box">${svg}</div>
  <div class="box"><div class="box-h"><h2>Потоки данных</h2><span class="small muted">состав, персональные данные, страна, срок хранения</span></div>
  <div class="tbl" style="overflow:auto"><table><thead><tr><th>№</th><th>Поток</th><th>Какие данные</th><th>Персональные данные</th><th>Где обработка</th><th>Хранение</th></tr></thead><tbody>${rows}</tbody></table></div></div>
  <div class="grid3 print-keep">
    <div class="box"><h2 style="margin-bottom:6px">Что делает ИИ, а что код</h2><p class="small" style="margin:0"><b>ИИ:</b> чтение заявок и фото, сопоставление артикулов с каталогами, разбор писем поставщиков, подбор колонок в файлах остатков.<br><b>Код:</b> цены, наценки, НДС, курсы, итоги, проверки перед КП, запись XLSX, отправка писем, переходы стадий.</p></div>
    <div class="box"><h2 style="margin-bottom:6px">Переключение моделей</h2><p class="small" style="margin:0">Бизнес-логика вызывает только шлюз. Основная модель не ответила 3 раза подряд — шлюз переходит на резервную и пишет это в журнал. Если недоступны обе, заявки ждут в очереди и продолжаются с того же шага. Внешние письма без модели не формируются.</p></div>
    <div class="box"><h2 style="margin-bottom:6px">Владение и доступы</h2><p class="small" style="margin:0">Сервер, ключи моделей и OCR, хранилище — на аккаунтах ООО «Деталион». У агента отдельные технические учётные записи с минимальными правами. Код, база, инструкции и схема передаются заказчику.</p></div>
  </div>`;
}

window.EXTRA_VIEWS = { deal2: vDeal2, modeltest: vModelTest, arch: vArch };

/* ---------- События ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-x2],[data-xcat],[data-xflow]');
  if (!t || !window.APP) return;
  const d = t.dataset, { render, log, toast, model } = A();
  if (d.xcat) { openCat(JSON.parse(d.xcat)); return; }
  if (d.xflow) { const n = +d.xflow; S().flow = S().flow === n ? null : n; render(); return; }
  switch (d.x2) {
    case 'd2start': d2Start(); break;
    case 'd2orig': S().d2.orig = !S().d2.orig; render(); break;
    case 'd2ans': d2Answer(d.v); break;
    case 'mtrun': mtRun(); break;
    case 'mtprim': { const s = S(); if (s.reserve === d.v) s.reserve = s.primary; s.primary = d.v; s.active = d.v; s.failover = false; log('Администратор', `По итогам теста назначил основной моделью ${model().name}`, 'Протокол теста моделей', 'u'); toast(`Основная модель: ${model().name}`, 'g'); render(); break; }
    case 'mtres': { const s = S(); if (s.primary === d.v) { toast('Эта модель уже основная', 'r'); break; } s.reserve = d.v; log('Администратор', `Назначил резервной моделью ${A().D.models.find(m => m.id === d.v).name}`, 'Протокол теста моделей', 'u'); render(); break; }
    case 'print': window.print(); break;
  }
});
document.addEventListener('input', e => { const t = e.target; if (t.dataset && t.dataset.thr && window.APP) S().mt.thr[t.dataset.thr] = t.value; });
})();
