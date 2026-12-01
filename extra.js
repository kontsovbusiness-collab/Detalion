/* Дополнительные экраны демо: заявка-фото (сделка 16431), протокол теста моделей, архитектура и потоки данных.
   Работает через window.APP, который публикует app.js. */
(() => {
const A = () => window.APP || KP_A;
const S = () => (window.APP ? window.APP.S : KP_S);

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
  { art: '025103', spec: '6202 2RS-C3', fit: false, why: 'типоразмер 6202 ≠ 3203', cat: { page: 53, node: '51/045', posn: 27, spec: '6202 2RS-C3', y: 50.03 } },
  { art: '025104', spec: '3203 2RS-C3', fit: true, why: 'уплотнение 2RS (резиноармированное)', cat: { page: 53, node: '51/045', posn: 24, spec: '3203 2RS-C3', y: 45.62 } },
  { art: '025105', spec: '3203 Z-C3', fit: true, why: 'защитная шайба Z (металл)', cat: { page: 55, node: '51/061', posn: 16, spec: '3203 Z-C3', y: 33.88 } },
];

/* ---------- Данные: тест моделей (иллюстративные цифры) ---------- */
const MT_SET = [['XLSX', 8], ['PDF с текстом', 4], ['Скан / фото', 4], ['Рукопись', 2], ['300 строк, частями', 1], ['Смешанная', 1]];
const MT = [
  { id: 'ygpt', rows: 97.8, arts: 96.1, falseOk: 0, manual: 6.5, asks: 4, sec: 41, rub: 9.8, by: [100, 99.1, 95.2, 88.0, 98.7, 96.0] },
  { id: 'alice', rows: 96.4, arts: 94.8, falseOk: 0, manual: 8.0, asks: 5, sec: 33, rub: 6.4, by: [100, 98.4, 92.6, 84.0, 97.3, 95.0] },
  { id: 'qwen', rows: 98.3, arts: 96.9, falseOk: 1, manual: 5.9, asks: 3, sec: 58, rub: 11.5, by: [100, 99.4, 96.1, 90.0, 99.0, 97.0] },
  { id: 'kimi', rows: 97.1, arts: 95.5, falseOk: 0, manual: 7.2, asks: 4, sec: 64, rub: 12.8, by: [100, 98.9, 94.0, 86.0, 98.0, 96.0] },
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

window.EXTRA_START2 = d2Start;
function d2Start() {
  const d = S().d2, { log, later, render, tick } = A();
  if (d.stage >= 0) return;
  d.stage = 0; S().view = 'deal2';
  log('Система', 'Б24: сделка №16431 принята в обработку (приоритет: срочно, вложение IMG_2041.jpg)', 'Опрос Б24 REST');
  render();
  later(1000, () => {
    tick(1); d.stage = 1;
    log('Шлюз ПД', 'Маскирование изображения: скрыты телефон, ФИО, подпись (2 области)', 'Предобработка перед OCR / LLM · 152-ФЗ');
    render(); later(1200, d2Ocr);
  });
}
function d2Ocr() {
  const d = S().d2, { log, later, render, tick, spend, toast } = A();
  d.stage = 2;
  if (d.ocr < L2.length) { d.ocr++; spend(0.9, 600); render(); later(750, d2Ocr); return; }
  tick(1);
  log('OCR', 'Распознано 5 строк. Стр. 3: достоверность 41% (< порога 85%)', `Vision OCR + ${A().model().name}`);
  log('Каталог', 'Стр. 3 (шаблон 02510*, «подшипник 3203»): кандидаты 025104, 025105 (025103 отклонён: 6202). Отправлен запрос менеджеру в Б24', 'Запрет автоподстановки при низкой достоверности');
  d.stage = 3; render(); toast('Заявка №16431: запрос уточнения менеджеру (стр. 3)');
  later(600, d2Check);
}
function d2Check() {
  const d = S().d2, { later, render, spend, log, tick } = A();
  const need = d.answer ? L2.length : L2.length - 1;
  if (d.checked < need) { d.checked++; spend(1.8, 1100); render(); later(600, d2Check); return; }
  if (!d.answer) { tick(3); log('Каталог', 'Верифицировано 4/5 строк (Rota Disc 2008, узел 51/045). Ожидание ответа по стр. 3', 'Rota Disc 2008, стр. 53'); render(); return; }
  tick(2); d.stage = 5;
  log('Парсер', 'Разбор №16431 завершён: 5/5 позиций (4 авто, 1 подтверждена менеджером)', 'Контроль полноты: 5/5');
  render(); A().toast('Заявка №16431: 5/5 позиций верифицировано', 'g');
}
function d2Answer(art) {
  const d = S().d2, { log, render, later, tick, toast } = A();
  if (d.stage !== 3) return;
  if (!art) { toast('Стр. 3 оставлена в статусе «На уточнении», повторное уведомление через 2 ч'); log('Менеджер ОП', 'Комментарий Б24: «уточню у клиента»', 'Сделка Б24 №16431', 'u'); render(); return; }
  d.answer = art; tick(12);
  log('Менеджер ОП', `Подтверждён артикул ${art} (${art === '025104' ? '3203 2RS-C3' : '3203 Z-C3'})`, 'Комментарий в сделке Б24 №16431', 'u');
  d.stage = 4; render(); later(500, d2Check);
}

/* ---------- Отрисовка: заявка 16431 ---------- */
function catBtn(c, art, label) { return `<button class="link small" data-xcat='${JSON.stringify({ ...c, art })}'>${label || 'стр. ' + c.page}</button>`; }
function vDeal2() {
  const { pill, esc } = A(), d = S().d2, [tone, st] = d2Status();
  const head = `<div class="box"><div class="box-h"><h2>Заявка №16431 · Geringhoff · ООО «Агро-Степь»</h2><div class="btn-row">${pill('red', 'Срочно')}${pill(tone, st)}</div></div>
    <p class="small muted" style="margin:0">Источник: сделка Б24 №16431 (${PHOTO.file}) · текстовое описание отсутствует · порог OCR: 85%</p></div>`;

  const box = (b, cls, n) => `<div class="bx ${cls}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%">${n ? `<span class="n">${n}</span>` : ''}</div>`;
  const masked = d.stage >= 1 && !d.orig;
  const overlays = PHOTO.lines.map((b, i) => {
    if (i < d.ocr) return box(b, L2[i].ask && !d.answer ? 'ask' : 'ok', i + 1);
    if (d.stage === 2 && i === d.ocr) return box(b, 'scan', '');
    return '';
  }).join('') + (masked ? `<div class="mask" style="left:${PHOTO.pd.x}%;top:${PHOTO.pd.y}%;width:${PHOTO.pd.w}%;height:${PHOTO.pd.h}%">ПД скрыты</div><div class="mask" style="left:${PHOTO.sign.x}%;top:${PHOTO.sign.y}%;width:${PHOTO.sign.w}%;height:${PHOTO.sign.h}%">подпись</div>` : '');
  const photo = `<div class="box"><div class="box-h"><h2>Вложение: ${PHOTO.file}</h2>
      ${d.stage >= 1 ? `<div class="mode-sw" style="margin-left:0" role="group" aria-label="Режим просмотра вложения"><button type="button" class="${!d.orig ? 'on' : ''}" data-x2="d2mask" data-v="0">ПД скрыты</button><button type="button" class="${d.orig ? 'on' : ''}" data-x2="d2mask" data-v="1">Оригинал</button></div>` : ''}</div>
    <div class="ph"><img src="${PHOTO.img}" alt="Вложение заявки">${overlays}</div>
    ${d.stage >= 1 ? `<p class="small muted" style="margin:8px 0 0">${d.orig ? 'Оригинал файла (доступен только внутри контура Б24 / сервера).' : 'ПД скрыты локально перед передачей кадра в OCR / LLM (152-ФЗ).'}</p>` : ''}</div>`;

  const rows = L2.slice(0, d.ocr).map((l, i) => {
    let art = l.art, status, how = '';
    if (l.ask) {
      if (d.answer) { art = d.answer; const c = CAND.find(x => x.art === d.answer); status = d.checked >= L2.length ? pill('green', 'подтверждён ОП') : '<span class="spin"></span>'; how = `ответ ОП · узел ${c.cat.node}, поз. ${c.cat.posn} (${c.spec}) ${catBtn(c.cat, c.art)}`; }
      else { art = '02510<b style="color:var(--y)">?</b>'; status = d.stage >= 3 ? pill('yellow', 'на уточнении') : '<span class="spin"></span>'; how = 'OCR &lt; 85% — автоподстановка запрещена'; }
    } else {
      const idx = [0, 1, 3, 4].indexOf(i), done = idx < d.checked;
      status = done ? pill('green', 'верифицирован') : d.stage >= 3 ? '<span class="spin"></span>' : '<span class="muted small">ожидание</span>';
      if (done) how = `Rota Disc 2008, узел ${l.cat.node}, поз. ${l.cat.posn}${l.cat.spec && !l.cat.spec.includes('узле') ? ' (' + l.cat.spec + ')' : ''} ${catBtn(l.cat, l.art)}`;
    }
    return `<tr class="fresh"><td class="num muted">${i + 1}</td><td class="small">${esc(l.raw)}</td><td class="mono">${art}</td><td>${l.name}</td><td class="num">${l.qty}</td>
      <td>${pill(l.ocr >= 90 ? 'green' : 'yellow', l.ocr + '%')}</td><td>${status}</td><td class="small">${how}</td></tr>`;
  }).join('');
  const table = `<div class="box"><div class="box-h"><h2>Результат распознавания</h2>${d.ocr === 5 ? pill(d.answer ? 'green' : 'yellow', d.answer ? '5/5 верифицировано' : '4/5 верифицировано · 1 запрос') : pill('blue', `OCR: ${d.ocr}/5`)}</div>
    <div class="tbl" style="overflow:auto"><table><thead><tr><th>№</th><th>Исходная строка</th><th>Артикул</th><th>Наименование</th><th class="num">Кол-во</th><th>OCR</th><th>Статус</th><th>Основание</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="8" class="muted">${d.stage === 0 ? 'Загрузка файла…' : 'Предобработка и маскирование ПД…'}</td></tr>`}</tbody></table></div></div>`;

  let ask = '';
  if (d.stage >= 3) {
    ask = `<div class="box"><div class="box-h"><h2>Запрос уточнения в Б24</h2>${d.answer ? pill('green', 'закрыт') : pill('yellow', 'ожидает ответа')}</div>
      <div class="thread"><div class="msg"><div class="who">Система · комментарий в сделке Б24 №16431</div>
        Строка 3: низкая достоверность чтения последнего символа (<b>02510?</b>, «подшипник 3203»). Укажите требуемый артикул:
        <div class="tbl" style="margin-top:8px"><table><thead><tr><th>Артикул</th><th>Спецификация</th><th>Каталог</th><th>Статус отбора</th></tr></thead><tbody>
        ${CAND.map(c => `<tr class="${c.fit ? '' : 'muted'}"><td class="mono">${c.art}</td><td>${c.spec}</td><td class="small">узел ${c.cat.node}, поз. ${c.cat.posn} ${catBtn(c.cat, c.art)}</td><td class="small">${c.fit ? pill('blue', 'кандидат') : pill('grey', 'отклонён')} ${c.why}</td></tr>`).join('')}
        </tbody></table></div></div>
        ${d.answer ? `<div class="msg me"><div class="who">Менеджер ОП Петрова Е. · Б24</div>${d.answer === '025104' ? 'Уточнила у механика: он перебирает узел 51/045 и ошибочно черкнул 5 поверх 4 — подтверждаю пылезащищённый <b>025104 (3203 2RS-C3)</b>.' : `Подтверждаю <b>${d.answer} (3203 Z-C3)</b>.`}</div>` :
        `<div class="btn-row" style="margin-top:10px"><span class="small muted">Ответ ОП:</span><button class="btn sm pri" data-x2="d2ans" data-v="025104">025104 (2RS)</button><button class="btn sm" data-x2="d2ans" data-v="025105">025105 (Z)</button><button class="btn sm" data-x2="d2ans" data-v="">Отложить</button></div>`}
      </div></div>`;
  }
  const done = d.stage >= 5 ? `<div class="callout green"><span class="ic">✓</span><div><b>Верификация завершена (5/5 поз.)</b><div class="small">4 позиции распознаны автоматически, 1 подтверждена менеджером ОП. Следующий шаг — опрос источников.</div></div><button class="btn sm" data-view="deal" style="margin-left:auto">К заявке №16414</button></div>` : '';
  return head + done + `<div class="grid2 grid-d2"><div>${photo}</div><div>${table}${ask}</div></div>`;
}

function openCat(c) {
  const { openModal, pill } = A(), CATS = window.CATALOGS || [];
  const hits = CATS.filter(k => k.hits[c.art]).length;
  openModal(`<div class="modal-h"><h2>Источник: каталог Rota Disc 2008, узел ${c.node}</h2><button class="x" data-close>×</button></div>
    <div class="cat-side"><div class="cat-view"><img src="catalog/rd2008_p${c.page}.png" alt="Страница каталога ${c.page}">
      <div class="cat-hl" style="left:5.7%;top:${c.y - .3}%;width:65%;height:1.8%"></div></div>
    <div style="min-width:240px"><dl class="kv" style="grid-template-columns:110px 1fr"><dt>Артикул</dt><dd class="mono">${c.art}</dd>
      <dt>Файл</dt><dd>Geringhoff Rota Disc 2008 і старше.pdf</dd><dt>Страница</dt><dd>${c.page} из 443</dd><dt>Узел</dt><dd>${c.node}</dd><dt>Позиция</dt><dd>${c.posn}</dd><dt>Параметр</dt><dd>${c.spec || '—'}</dd>
      <dt>Вхождения</dt><dd class="small">${hits ? `в ${hits} из 22 каталогов` : 'Rota Disc 2008'}</dd>
      <dt>Индекс</dt><dd>${pill('green', 'текстовый слой PDF')}</dd></dl></div></div>`, true);
}

/* ---------- Тест моделей (этап 0) ---------- */
function mtRun() {
  const m = S().mt, { later, render, log } = A();
  if (m.run) return;
  m.run = true; m.prog = 0;
  log('Стенд LLM', 'Запущен сравнительный прогон: 20 эталонных заявок × 4 модели', 'Этап 0');
  const step = () => { if (m.prog < MT_TOTAL) { m.prog = Math.min(MT_TOTAL, m.prog + 2); render(); later(160, step); } else { m.run = false; log('Стенд LLM', 'Прогон завершён, сводный протокол сформирован', 'Этап 0'); render(); A().toast('Протокол испытаний сформирован', 'g'); } };
  render(); later(200, step);
}
function vModelTest(embed = false) {
  const { pill, fmt, D } = A(), m = S().mt, done = m.prog >= MT_TOTAL && !m.run;
  const name = id => D.models.find(x => x.id === id);
  const progress = MT.map((r, k) => {
    const filled = Math.min(20, Math.max(0, Math.floor(m.prog / MT.length) + (m.prog % MT.length > k ? 1 : 0)));
    return `<tr><td><b>${name(r.id).name}</b><div class="small muted">${name(r.id).provider}</div></td><td><div class="cells">${Array.from({ length: 20 }, (_, i) => `<i class="${i < filled ? (r.falseOk && i === 13 ? 'bad' : 'on') : ''}"></i>`).join('')}</div></td><td class="num">${filled} из 20</td></tr>`;
  }).join('');
  const best = (key, low) => { const v = MT.map(r => r[key]); return low ? Math.min(...v) : Math.max(...v); };
  const cell = (r, key, suf, low) => `<td class="num ${r[key] === best(key, low) ? 'bestc' : ''}">${String(r[key]).replace('.', ',')}${suf}</td>`;
  const results = done ? `<div class="box"><div class="box-h"><h2>Сводный протокол (макет отчёта)</h2>${pill('grey', 'иллюстративные цифры · замер на ваших данных на Этапе 0')}</div>
    <div class="tbl" style="overflow:auto"><table><thead><tr><th>Модель</th><th class="num">Строк верно</th><th class="num">Артикулов верно</th><th class="num">Ложные совп.</th><th class="num">Ручн. правки</th><th class="num">Запросов ОП</th><th class="num">Латентность</th><th class="num">₽ / заявка</th><th>ЦОД</th><th class="noprint"></th></tr></thead><tbody>
    ${MT.map(r => `<tr class="${r.falseOk ? 'low' : ''}"><td><b>${name(r.id).name}</b>${r.id === S().primary ? ' ' + pill('blue', 'основная') : r.id === S().reserve ? ' ' + pill('grey', 'резерв') : ''}</td>
      ${cell(r, 'rows', '%')}${cell(r, 'arts', '%')}<td class="num">${r.falseOk ? `<b style="color:var(--r)">${r.falseOk}</b>` : '0'}</td>${cell(r, 'manual', '%', true)}<td class="num">${r.asks}</td>${cell(r, 'sec', ' с', true)}${cell(r, 'rub', ' ₽', true)}
      <td class="small">${name(r.id).where}</td><td class="adm noprint"><div class="btn-row"><button class="btn sm" data-x2="mtprim" data-v="${r.id}">Основная</button><button class="btn sm" data-x2="mtres" data-v="${r.id}">Резерв</button></div></td></tr>`).join('')}
    </tbody></table></div>
    <div class="callout red" style="margin-top:12px"><span class="ic">!</span><div class="small"><b>Отклонение по критерию 0 ложных совпадений:</b> Qwen3-235B — 1 ложноположительный артикул (при допустимом пороге 0 для выпуска КП).</div></div>
    <h2 style="margin:14px 0 8px">Точность по типам входных файлов</h2>
    <div class="tbl" style="overflow:auto"><table><thead><tr><th>Модель</th>${MT_SET.map(([t, n]) => `<th class="num">${t}<div class="small muted">${n} шт.</div></th>`).join('')}</tr></thead><tbody>
    ${MT.map(r => `<tr><td><b>${name(r.id).name}</b></td>${r.by.map(v => `<td class="num ${v < 90 ? 'warnc' : ''}">${fmt(v, 1)}%</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>` : '';
  const thr = m.thr;
  const hdr = embed ? '' : `<h1>Протокол испытаний моделей · этап 0</h1><p class="lead">Стенд сравнительного тестирования на 20 эталонных заявках</p>`;
  return `${hdr}
  <div class="grid2" style="align-items:start"><div class="box"><div class="box-h"><h2>Структура выборки (20 заявок)</h2></div>
    <div class="tbl"><table><tbody>${MT_SET.map(([t, n]) => `<tr><td>${t}</td><td class="num">${n}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="box"><div class="box-h"><h2>Контролируемые метрики</h2></div><ul class="small" style="margin:0;padding-left:18px">
    <li><b>Строк верно</b> — совпадение артикула, количества, ед. изм. и порядка</li>
    <li><b>Артикулов верно</b> — корректная привязка к источнику</li>
    <li><b>Ложные совпадения</b> — подтверждение отсутствующего артикула (норматив: 0)</li>
    <li><b>Ручные правки</b> — доля корректировок оператором</li>
    <li><b>Латентность и ₽ / заявка</b> — по биллингу провайдера</li></ul></div></div>
  <div class="box"><div class="box-h"><h2>Выполнение стенда</h2><div class="btn-row">${m.prog ? pill(done ? 'green' : 'blue', done ? 'выполнено' : `${m.prog} / ${MT_TOTAL}`) : ''}<button class="btn pri adm noprint" data-x2="mtrun" ${m.run ? 'disabled' : ''}>${done ? 'Повторить прогон' : '▶ Запустить стенд'}</button></div></div>
    <div class="tbl"><table><tbody>${progress}</tbody></table></div></div>
  ${results}
  <div class="box"><div class="box-h"><h2>Пороги приёмки</h2><span class="small muted">фиксируются заказчиком по итогам этапа 0</span></div>
    <div class="grid3"><label class="field">Строк верно, мин. %<input data-thr="rows" value="${thr.rows}" placeholder="не задано"></label>
    <label class="field">Артикулов верно, мин. %<input data-thr="arts" value="${thr.arts}" placeholder="не задано"></label>
    <label class="field">Ручных правок, макс. %<input data-thr="manual" value="${thr.manual}" placeholder="не задано"></label></div></div>`;
}

/* ---------- Архитектура и потоки данных ---------- */
const N = {
  b24: [30, 60, 190, 'Битрикс24', 'сделки, файлы, стадии'], mail: [30, 150, 190, 'Почта snab@detali-on.ru', 'IMAP / SMTP · BCC'], c1: [30, 240, 190, '1С УТ 11', 'выгрузка остатков XLSX'],
  sup: [30, 330, 190, 'Поставщики', 'переписка через snab@'], users: [30, 420, 190, 'Сотрудники Деталиона', 'браузер, HTTPS, 3 роли'],
  integ: [290, 70, 230, 'Интеграции', 'Б24 REST · IMAP/SMTP · XLSX'], orch: [290, 160, 230, 'Оркестратор', 'очередь, состояния, без дублей'],
  db: [290, 250, 230, 'PostgreSQL', 'заявки, источники, история цен'], audit: [290, 340, 230, 'Журнал аудита', 'действие, время, основание'], panel: [290, 420, 230, 'Веб-панель', 'очередь, подтверждения, стоп'],
  gw: [545, 70, 225, 'LLM-шлюз', 'скрытие ПД, резерв, лимиты'], fin: [545, 160, 225, 'Финансы и проверка', 'наценки, НДС, курсы — код'],
  xlsx: [545, 250, 225, 'XLSX по шаблонам', 'защищённые ячейки, хеш'], sec: [545, 340, 225, 'Секреты', 'ключи и пароли вне Git'], bak: [545, 420, 225, 'Резервное копирование', 'ночью, с шифрованием'],
  yai: [850, 50, 230, 'Yandex AI Studio', 'основная модель · РФ'], cru: [850, 130, 230, 'Cloud.ru Models', 'резервная модель · РФ'], ocr: [850, 210, 230, 'Yandex Vision OCR', 'фото и сканы · РФ'],
  disk: [850, 290, 230, 'Яндекс Диск', 'папки сделок, без ПД физлиц'], s3: [850, 370, 230, 'S3 Object Storage', 'бэкапы 30 дней · РФ'], cbr: [850, 450, 230, 'ЦБ РФ', 'курсы EUR, USD, CNY'],
};
const FLOWS = [
  { n: 1, a: 'b24', b: 'integ', p: [[220, 88], [290, 92]], t: 'Битрикс24 ⇄ сервер', data: 'Сделка, комментарии, вложения; обратно — стадии, комментарии, утверждённое КП', pd: 'Да (контакты контрагента)', geo: 'РФ · VDS заказчика', keep: 'На период работы + 12 мес.' },
  { n: 2, a: 'mail', b: 'integ', p: [[220, 178], [290, 104]], t: 'Почта ⇄ сервер', data: 'Исходящие запросы (From/BCC snab@), входящие ответы и прайс-листы', pd: 'Да (подписи поставщиков)', geo: 'РФ · почта заказчика → сервер', keep: 'Оригиналы в IMAP; в БД — цены и Message-ID' },
  { n: 3, a: 'c1', b: 'integ', p: [[220, 268], [290, 116]], t: '1С → сервер', data: 'Выгрузка свободных остатков XLSX: артикул, количество, склад, дата', pd: 'Нет', geo: 'РФ', keep: 'Ротация 30 выгрузок' },
  { n: 4, a: 'sup', b: 'mail', p: [[30, 358], [14, 358], [14, 178], [30, 178]], t: 'Поставщики ⇄ почта', data: 'Штатная электронная переписка отдела снабжения', pd: 'Да', geo: 'Почтовый сервер заказчика', keep: 'По регламенту почты' },
  { n: 5, a: 'users', b: 'panel', p: [[220, 448], [290, 448]], t: 'Сотрудники ⇄ панель', data: 'Очередь, карточки сделок, подтверждения, журнал аудита', pd: 'Да (ролевой доступ)', geo: 'РФ · HTTPS (TLS 1.3)', keep: 'Журнал аудита — 3 года' },
  { n: 6, a: 'gw', b: 'yai', p: [[770, 90], [850, 78]], t: 'LLM-шлюз → Yandex AI Studio', data: 'Обезличенные строки заявок и ответов поставщиков', pd: 'Нет (удалены в шлюзе)', geo: 'РФ · Yandex Cloud', keep: 'Без логирования промптов у провайдера' },
  { n: 7, a: 'gw', b: 'cru', p: [[770, 100], [850, 158]], t: 'LLM-шлюз → Cloud.ru (резерв)', data: 'Аналогично потоку 6 (активируется при failover)', pd: 'Нет (удалены в шлюзе)', geo: 'РФ · Cloud.ru', keep: 'По договору обработки ЦОД РФ' },
  { n: 8, a: 'gw', b: 'ocr', p: [[770, 114], [850, 238]], t: 'LLM-шлюз → Vision OCR', data: 'Изображения вложений после локального маскирования рамок ПД', pd: 'Минимизировано (маска)', geo: 'РФ · Yandex Cloud', keep: 'Синхронный запрос без хранения' },
  { n: 9, a: 'xlsx', b: 'disk', p: [[770, 278], [850, 318]], t: 'Сервер → Яндекс Диск', data: 'Файлы свода и КП в директориях сделок', pd: 'Нет ПД физлиц', geo: 'РФ', keep: 'По регламенту хранилища' },
  { n: 10, a: 'bak', b: 's3', p: [[770, 448], [850, 398]], t: 'Бэкапы → S3 хранилище', data: 'Шифрованные дампы PostgreSQL и шаблонов (AES-256)', pd: 'Да (зашифровано)', geo: 'РФ · S3', keep: 'Автоудаление через 30 суток' },
  { n: 11, a: 'cbr', b: 'fin', p: [[850, 478], [810, 478], [810, 188], [770, 188]], t: 'ЦБ РФ → финансы', data: 'Котировки EUR, USD, CNY на дату расчёта', pd: 'Нет', geo: 'РФ · cbr.ru', keep: 'Архив курсов в БД' },
];
const INNER = [[[405, 126], [405, 160]], [[405, 216], [405, 250]], [[405, 306], [405, 340]], [[405, 396], [405, 420]], [[520, 188], [545, 188]], [[520, 172], [545, 112]], [[657, 216], [657, 250]], [[520, 290], [532, 290], [532, 448], [545, 448]]];

function vArch(embed = false) {
  const f = S().flow, fl = FLOWS.find(x => x.n === f);
  const on = id => fl && (fl.a === id || fl.b === id);
  const node = (id, [x, y, w, t, s]) => `<g class="nd ${on(id) ? 'on' : ''}" ${['yai', 'cru', 'ocr', 'disk', 's3', 'cbr'].includes(id) ? 'data-ext="1"' : ''}><rect x="${x}" y="${y}" width="${w}" height="56" rx="8"/><text x="${x + 12}" y="${y + 23}" class="t1">${t}</text><text x="${x + 12}" y="${y + 42}" class="t2">${s}</text></g>`;
  const pts = p => p.map(q => q.join(',')).join(' ');
  const mid = p => { const a = p[Math.floor((p.length - 1) / 2)], b = p[Math.floor((p.length - 1) / 2) + 1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const svg = `<svg class="arch" viewBox="0 0 1100 610" role="img" aria-label="Схема архитектуры и потоков данных">
    <defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#7A8496"/></marker>
    <marker id="ar2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#2453A0"/></marker></defs>
    <text x="20" y="40" class="grp">Системы Деталиона</text>
    <rect x="270" y="30" width="520" height="476" rx="12" class="frame"/><text x="290" y="54" class="grp">Сервер агента · Облачный VDS в РФ · аккаунт ООО «Деталион»</text>
    <text x="850" y="36" class="grp">Сервисы в РФ · аккаунты Деталиона</text>
    ${INNER.map(p => `<polyline points="${pts(p)}" class="in"/>`).join('')}
    ${Object.entries(N).map(([id, v]) => node(id, v)).join('')}
    ${FLOWS.map(x => { const [mx, my] = mid(x.p); return `<g class="fl ${f === x.n ? 'on' : ''}" data-xflow="${x.n}"><polyline points="${pts(x.p)}" marker-end="url(#${f === x.n ? 'ar2' : 'ar'})" ${[1, 2, 4, 5].includes(x.n) ? `marker-start="url(#${f === x.n ? 'ar2' : 'ar'})"` : ''}/><circle cx="${mx}" cy="${my}" r="11"/><text x="${mx}" y="${my + 4}" text-anchor="middle">${x.n}</text></g>`; }).join('')}
    <rect x="20" y="530" width="770" height="60" rx="10" class="off"/><text x="40" y="556" class="t1">Изолированный внешний контур</text><text x="40" y="576" class="t2">Действующий ИИ-аудитор продаж (Google Apps Script → OpenAI) и Google Drive — без интеграции и изменений</text>
    <text x="850" y="545" class="t2">Выбор номера маршрута</text><text x="850" y="563" class="t2">подсвечивает связанные узлы</text>
  </svg>`;
  const rows = FLOWS.map(x => `<tr class="click ${f === x.n ? 'sel' : ''}" data-xflow="${x.n}"><td class="num"><b>${x.n}</b></td><td><b>${x.t}</b></td><td class="small">${x.data}</td><td class="small">${x.pd}</td><td class="small">${x.geo}</td><td class="small">${x.keep}</td></tr>`).join('');
  const hdr = embed ? '' : `<div class="box-h" style="margin-bottom:4px"><h1>Архитектура и потоки данных</h1><button class="btn sm noprint" data-x2="print">Печать / PDF</button></div><p class="lead">Схема контура и реестр передачи данных (152-ФЗ)</p>`;
  return `${hdr}
  <div class="box arch-wrap">${svg}</div>
  <div class="box"><div class="box-h"><h2>Реестр потоков данных (клик по строке подсвечивает маршрут)</h2><span class="small muted">состав · ПД · локализация · хранение</span></div>
  <div class="tbl" style="overflow:auto"><table><thead><tr><th>№</th><th>Маршрут</th><th>Состав данных</th><th>Наличие ПД</th><th>Локализация</th><th>Регламент хранения</th></tr></thead><tbody>${rows}</tbody></table></div></div>${embed ? '' : `
  <div class="grid3 print-keep">
    <div class="box"><h2 style="margin-bottom:6px">Граница ИИ / код</h2><p class="small" style="margin:0"><b>ИИ:</b> парсинг вложений, OCR, извлечение цен из ответов, маппинг колонок прайсов.<br><b>Код:</b> SQL-поиск каталогов, расчёт цен/НДС/курсов, валидация, запись XLSX, SMTP, Б24.</p></div>
    <div class="box"><h2 style="margin-bottom:6px">Отказоустойчивость LLM</h2><p class="small" style="margin:0">Таймаут основной модели (3 попытки) → автопереключение на резервный провайдер. При отказе обоих провайдеров задачи удерживаются в очереди БД без потери шага.</p></div>
    <div class="box"><h2 style="margin-bottom:6px">Контур владения</h2><p class="small" style="margin:0">Инфраструктура, ключи API и хранилища оформляются на ООО «Деталион». Раздельные сервисные УЗ с минимальными правами. Полное отчуждение кода и схемы БД.</p></div>
  </div>`}`;
}

window.EXTRA_VIEWS = { deal2: vDeal2, modeltest: vModelTest, arch: vArch };

const KP_S = { primary: 'ygpt', reserve: 'qwen', active: 'ygpt', failover: false, mt: { prog: MT_TOTAL, run: false, thr: { rows: '97', arts: '96', manual: '8' } }, flow: null };
function renderKP() {
  const mtEl = document.getElementById('kp-modeltest');
  const arEl = document.getElementById('kp-arch');
  if (mtEl) mtEl.innerHTML = vModelTest(true);
  if (arEl) arEl.innerHTML = vArch(true);
}
const KP_A = {
  get S() { return KP_S; },
  get D() { return window.DATA; },
  pill: (tone, text) => `<span class="pill ${tone}">${text}</span>`,
  fmt: (n, d = 2) => Number(n).toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d }),
  later: (ms, fn) => setTimeout(fn, ms),
  log: () => {},
  toast: () => {},
  model: () => window.DATA.models.find(m => m.id === KP_S.primary),
  render: renderKP,
};
if (!window.APP && (document.getElementById('kp-modeltest') || document.getElementById('kp-arch'))) renderKP();

/* ---------- События ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-x2],[data-xcat],[data-xflow]');
  if (!t || (!window.APP && !document.getElementById('kp-arch'))) return;
  const d = t.dataset, { render, log, toast, model } = A();
  if (d.xcat) { if (window.APP) openCat(JSON.parse(d.xcat)); return; }
  if (d.xflow) { const n = +d.xflow; S().flow = S().flow === n ? null : n; render(); return; }
  switch (d.x2) {
    case 'd2start': d2Start(); break;
    case 'd2orig': S().d2.orig = !S().d2.orig; render(); break;
    case 'd2mask': S().d2.orig = d.v === '1'; render(); break;
    case 'd2ans': d2Answer(d.v); break;
    case 'mtrun': mtRun(); break;
    case 'mtprim': { const s = S(); if (s.reserve === d.v) s.reserve = s.primary; s.primary = d.v; s.active = d.v; s.failover = false; log('Администратор', `По итогам теста назначил основной моделью ${model().name}`, 'Протокол теста моделей', 'u'); toast(`Основная модель: ${model().name}`, 'g'); render(); break; }
    case 'mtres': { const s = S(); if (s.primary === d.v) { toast('Эта модель уже основная', 'r'); break; } s.reserve = d.v; log('Администратор', `Назначил резервной моделью ${A().D.models.find(m => m.id === d.v).name}`, 'Протокол теста моделей', 'u'); render(); break; }
    case 'print': window.print(); break;
  }
});
document.addEventListener('input', e => { const t = e.target; if (t.dataset && t.dataset.thr && (window.APP || document.getElementById('kp-modeltest'))) S().mt.thr[t.dataset.thr] = t.value; });
})();
