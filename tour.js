/* Приветственный экран и управляемая авто-презентация сквозного цикла заявок №16414 и №16431. */
(() => {
const A = window.APP;
if (!A) return;
const $ = (s, r = document) => r.querySelector(s);

/* ---------- Разметка приветствия, панели субтитров и виртуального курсора ---------- */
const wlc = document.createElement('div');
wlc.className = 'wlc-wrap';
wlc.id = 'wlc';
wlc.hidden = true;
wlc.innerHTML = `<div class="wlc-card" role="dialog" aria-modal="true" aria-labelledby="wlc-h">
  <div class="wlc-kicker">Интерактивная демонстрация · ООО «Деталион»</div>
  <h1 id="wlc-h">Рабочее место отдела снабжения</h1>
  <p class="wlc-lead">Посмотрите в режиме живой презентации оба ключевых сценария: полный цикл расценки заявки <b>№16414 (Excel → КП)</b> и разбор рукописной фото-заявки <b>№16431 (маскирование ПД и неразборчивый почерк)</b> — а затем управляйте системой вручную.</p>
  <div class="wlc-steps">
    <div class="wlc-st"><b>1. Заявка №16414 · Каталог и каналы</b>Разбор Excel, переход в PDF-каталог и на схему узла, ответ из MAX и ручная правка email поставщикам.</div>
    <div class="wlc-st"><b>2. Свод, проверка и выпуск КП</b>Сверка цен с НДС, ручное закрытие всех 3 предупреждений валидатора и утверждение КП.</div>
    <div class="wlc-st"><b>3. Заявка №16431 · Фото и 152-ФЗ</b>Скрытие телефона и подписи на фото, запрет догадок при низком OCR и уточнение артикула у ОП.</div>
  </div>
  <div class="wlc-actions">
    <button class="btn pri lg" id="wlc-play">▶ Показать рабочий процесс (~2 мин)</button>
    <button class="btn lg" id="wlc-skip">Перейти сразу в ручной режим →</button>
  </div>
</div>`;
document.body.append(wlc);

const hud = document.createElement('div');
hud.className = 'tour-hud';
hud.id = 'tour-hud';
hud.hidden = true;
hud.innerHTML = `<div class="tour-prog"><i id="tour-bar" style="width:0%"></i></div>
  <div class="tour-body">
    <div class="tour-txt">
      <div class="tour-top">
        <span class="tour-step" id="tour-step">Шаг 1 / 13</span>
        <span class="tour-gate" id="tour-gate" hidden>✋ Контроль человека</span>
        <span class="tour-title" id="tour-title"></span>
      </div>
      <div class="tour-desc" id="tour-desc"></div>
    </div>
    <div class="tour-ctl" id="tour-ctl">
      <button class="tour-btn" id="tour-pause">❚❚ Пауза</button>
      <button class="tour-btn" id="tour-next">Далее →</button>
      <button class="tour-btn pri" id="tour-stop">В ручной режим</button>
    </div>
  </div>`;
document.body.append(hud);

const cur = document.createElement('div');
cur.className = 'tour-cur';
cur.id = 'tour-cur';
cur.hidden = true;
cur.innerHTML = `<svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5.5 3.5L22.5 13.2L14.2 15.3L10.8 23.5L5.5 3.5Z" fill="#FFFFFF" stroke="#1E3A8A" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
document.body.append(cur);

/* ---------- Движок авто-презентации ---------- */
let runId = 0, active = false, paused = false, skipStep = false, internalReset = false, finished = false;
let hlEl = null;

function clearHl() {
  if (hlEl) { hlEl.classList.remove('tour-hl'); hlEl = null; }
}
function setHud(step, total, title, desc, gate = false) {
  $('#tour-bar').style.width = Math.round(step / total * 100) + '%';
  $('#tour-step').textContent = `Шаг ${step} / ${total}`;
  $('#tour-gate').hidden = !gate;
  $('#tour-title').textContent = title;
  $('#tour-desc').textContent = desc;
  hud.hidden = false;
  document.body.classList.add('tour-on');
}

function checkRun(id) { if (id !== runId) throw 'TOUR_ABORT'; }

function sleep(ms, id) {
  return new Promise((resolve, reject) => {
    let left = ms;
    const iv = setInterval(() => {
      if (id !== runId) { clearInterval(iv); reject('TOUR_ABORT'); return; }
      if (skipStep) { skipStep = false; clearInterval(iv); resolve(); return; }
      if (paused) return;
      left -= 80;
      if (left <= 0) { clearInterval(iv); resolve(); }
    }, 80);
  });
}

function waitUntil(pred, id) {
  return new Promise((resolve, reject) => {
    let prevSpeed = null;
    const iv = setInterval(() => {
      if (id !== runId) { clearInterval(iv); reject('TOUR_ABORT'); return; }
      if (paused) return;
      if (skipStep && prevSpeed == null) { skipStep = false; prevSpeed = A.S.speed; A.S.speed = 12; }
      if (pred()) {
        if (prevSpeed != null) A.S.speed = prevSpeed;
        clearInterval(iv);
        resolve();
      }
    }, 80);
  });
}

async function pointTo(selector, id, holdMs = 680) {
  checkRun(id);
  const el = $(selector);
  if (!el) return null;
  el.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
  await sleep(120, id);
  clearHl();
  hlEl = el;
  el.classList.add('tour-hl');
  const r = el.getBoundingClientRect();
  cur.hidden = false;
  cur.style.left = Math.round(r.left + Math.min(Math.max(r.width * 0.5, 10), 96)) + 'px';
  cur.style.top = Math.round(r.top + r.height * 0.55) + 'px';
  await sleep(holdMs, id);
  cur.classList.remove('clk');
  void cur.offsetWidth;
  cur.classList.add('clk');
  await sleep(230, id);
  return el;
}

async function clickEl(selector, id, holdMs = 680) {
  const el = await pointTo(selector, id, holdMs);
  if (el) el.click();
  clearHl();
  return el;
}

async function typeInto(selector, text, id, charMs = 22) {
  const el = $(selector);
  if (!el) return;
  el.focus();
  const base = el.value;
  for (let k = 1; k <= text.length; k++) {
    checkRun(id);
    if (skipStep) { skipStep = false; el.value = base + text; el.scrollTop = el.scrollHeight; return; }
    while (paused) await sleep(80, id);
    el.value = base + text.slice(0, k);
    el.scrollTop = el.scrollHeight;
    await new Promise(r => setTimeout(r, charMs));
  }
}

function stopTour(silent = false) {
  runId++;
  active = false; paused = false; skipStep = false; finished = false;
  clearHl();
  cur.hidden = true;
  hud.hidden = true;
  document.body.classList.remove('tour-on');
  if (A.S) { A.S.tourHold = false; A.S.tourManualNav = false; A.S.speed = 1; A.render(); }
  if (!silent) A.toast('Включён режим ручного управления');
}

window.ON_DEMO_RESET = () => { if (!internalReset && (active || finished)) stopTour(true); };

async function startTour() {
  sessionStorage.setItem('detalion_welcomed', '1');
  wlc.hidden = true;
  const id = ++runId;
  active = true; paused = false; skipStep = false; finished = false;
  $('#tour-ctl').innerHTML = `<button class="tour-btn" id="tour-pause">❚❚ Пауза</button><button class="tour-btn" id="tour-next">Далее →</button><button class="tour-btn pri" id="tour-stop">В ручной режим</button>`;

  internalReset = true;
  A.resetAll();
  internalReset = false;
  A.S.tourManualNav = true;
  A.S.speed = 3;
  A.render();

  const TOTAL = 13;
  try {
    /* 1. Очередь заявок → клик по строке 16414 */
    setHud(1, TOTAL, 'Поступление заявки из Битрикс24', 'В очереди отдела снабжения — новая заявка №16414 от ООО «Агро-Юг» (Excel-файл, 8 позиций Geringhoff). Открываем карточку.');
    await sleep(1200, id);
    await clickEl('tr[data-open="16414"]', id, 850);
    A.S.tourHold = true;
    A.render();

    /* 2. Исходные данные → просмотр заявка.xlsx → закрытие × → клик на вкладку «Позиции» */
    setHud(2, TOTAL, 'Чтение исходного файла и разбор строк', 'Открываем исходный Excel-файл клиента, закрываем превью и переходим во вкладку «Позиции» для разбора и сверки артикулов.');
    await sleep(700, id);
    await clickEl('[data-act="rawfile"]', id, 750);
    await sleep(1900, id);
    await clickEl('#modal [data-close]', id, 620);
    await sleep(350, id);
    await clickEl('button[data-tab="pos"]', id, 700);
    A.S.tourHold = false;
    await waitUntil(() => A.S.stage >= 3, id);
    A.S.tourHold = true;

    /* 3. Провал в PDF-каталог → переключение на «Схема узла» → закрытие × */
    setHud(3, TOTAL, 'Верификация по 22 PDF-каталогам и схема узла', 'Все 8 артикулов найдены, а у втулки 501059 выявлен признак сборки Pos. 9–14. Открываем страницу каталога Rota Disc 2008 и схему узла.');
    await sleep(900, id);
    await clickEl('button[data-cat="0"][data-mode="table"]', id, 800);
    await sleep(2300, id);
    await clickEl('#modal button[data-cat="0"][data-mode="diagram"]', id, 750);
    await sleep(2200, id);
    await clickEl('#modal [data-close]', id, 620);

    /* 4. Клик на «Источники (5)» → раскрытие MAX → ввод ответа из чата */
    setHud(4, TOTAL, 'Опрос 5 каналов снабжения и ответ из MAX', 'Переходим во вкладку «Источники (5)». Раскрываем канал мессенджера MAX и распознаём свободный текст ответа поставщика в таблицу с НДС 22%.');
    await sleep(350, id);
    await clickEl('button[data-tab="src"]', id, 700);
    A.S.tourHold = false;
    await waitUntil(() => A.S.waiting === 'mail', id);
    await sleep(500, id);
    if (!$('#max-tpl')?.open) await clickEl('#max-tpl > summary', id, 650);
    await sleep(350, id);
    await clickEl('[data-act="gerzev"]', id, 700);
    await sleep(450, id);
    await clickEl('[data-act="gz-sample"]', id, 650);
    await sleep(950, id);
    await clickEl('[data-act="gz-parse"]', id, 650);
    await sleep(1250, id);
    await clickEl('[data-act="gz-save"]', id, 700);

    /* 5. Клик на «Запросы SMTP» → раскрытие шаблона → правка email → сохранение */
    setHud(5, TOTAL, 'Редактирование черновика письма поставщикам', 'Переходим в «Запросы SMTP», раскрываем шаблон письма и дописываем уточнение по комплектности спорной втулки 501059.', true);
    await sleep(400, id);
    await clickEl('button[data-tab="mail"]', id, 700);
    await sleep(450, id);
    if (!$('#mail-tpl')?.open) await clickEl('#mail-tpl > summary', id, 650);
    await sleep(400, id);
    await clickEl('[data-act="mail-edit"]', id, 750);
    await sleep(350, id);
    await pointTo('#mail-body', id, 450);
    await typeInto('#mail-body', '\n\nПримечание снабжения: по поз. 501059 просим уточнить комплектность (втулка отдельно или ремкомплект Pos. 9–14).', id, 22);
    clearHl();
    await sleep(750, id);
    await clickEl('[data-act="mail-save"]', id, 700);

    /* 6. Подтверждение списка получателей → отправка → приём ответов */
    setHud(6, TOTAL, 'Подтверждение получателей и сбор ответов SMTP', 'Без человека ни одно письмо не уходит наружу. Подтверждаем список получателей и отслеживаем поступление ответов поставщиков.', true);
    await sleep(600, id);
    await clickEl('[data-act="mail"]', id, 800);
    await sleep(1400, id);
    await clickEl('#m-send', id, 750);
    await waitUntil(() => A.S.stage >= 7, id);
    A.S.tourHold = true;

    /* 7. Клик на вкладку «Свод» → карточка письма поставщика → закрытие × */
    setHud(7, TOTAL, 'Свод цен поставщиков, аналогов и оригинала', 'Открываем «Свод»: цены приведены к базе с НДС 22%, учтён ответ из MAX, раздельно показаны б/у и цех восстановления. Проверим письмо поставщика.');
    await sleep(500, id);
    await clickEl('button[data-tab="svod"]', id, 750);
    await sleep(1600, id);
    await clickEl('td[data-offer="1"][data-key="Армада"]', id, 800);
    await sleep(2300, id);
    await clickEl('#modal [data-close]', id, 620);

    /* 8. Клик на вкладку «Проверка» → ручная верификация всех 3 предупреждений */
    setHud(8, TOTAL, 'Ручная верификация всех предупреждений', 'Переходим во вкладку «Проверка» и вручную проверяем каждое из 3 замечаний: сборку Pos. 9–14 в каталоге, текстовые цены и резерв склада 1С.', true);
    await sleep(400, id);
    await clickEl('button[data-tab="check"]', id, 750);
    A.S.tourHold = false;
    await waitUntil(() => A.S.waiting === 'kp', id);
    await sleep(650, id);
    for (const [chkIdx, waitModal] of [[2, 2100], [3, 1800], [5, 1600]]) {
      await clickEl(`button[data-chk="${chkIdx}"]`, id, 650);
      await sleep(waitModal, id);
      await clickEl(`button[data-ack="${chkIdx}"]`, id, 650);
      await sleep(400, id);
    }
    await sleep(750, id);

    /* 9. Клик на вкладку «КП» → утверждение и выгрузка КП */
    setHud(9, TOTAL, 'Финальное утверждение КП и выгрузка в Битрикс24', 'Открываем вкладку «КП» и утверждаем коммерческое предложение — готовые файлы КП и свода автоматически выгружаются в Битрикс24.', true);
    await clickEl('button[data-tab="kp"]', id, 750);
    await sleep(1300, id);
    await clickEl('[data-act="kp"]', id, 850);
    await sleep(1900, id);

    /* 10. Клик в меню по «Заявка №16431» → показ маски ПД и оригинала */
    setHud(10, TOTAL, 'Заявка №16431: рукописное фото и скрытие ПД (152-ФЗ)', 'Кликаем в меню по второй заявке — фото листа с телефоном и подписью. Локальный шлюз маскирует ПД перед отправкой кадра в OCR.');
    if (window.innerWidth <= 900) await clickEl('#btn-menu', id, 600);
    await clickEl('a[data-view="deal2"]', id, 800);
    await waitUntil(() => A.S.d2 && A.S.d2.stage >= 1, id);
    A.S.tourHold = true;
    A.render();
    await sleep(1100, id);
    await clickEl('button[data-x2="d2mask"][data-v="1"]', id, 720);
    await sleep(1700, id);
    await clickEl('button[data-x2="d2mask"][data-v="0"]', id, 720);
    await sleep(1000, id);

    /* 11. Неразборчивый почерк (OCR 41%) → клик в каталог кандидата → закрытие × */
    setHud(11, TOTAL, 'Неразборчивый почерк (OCR 41%) — запрет догадок ИИ', 'В строке 3 цифра исправлена ручкой (02510?, OCR 41% < 85%). Агент не гадает: проверяем по каталогу кандидата 025104 из узла 51/045.');
    A.S.tourHold = false;
    await waitUntil(() => A.S.d2 && A.S.d2.stage >= 3 && A.S.d2.checked >= 4, id);
    await sleep(1000, id);
    if ($('.thread tbody tr:nth-child(2) button[data-xcat]')) {
      await clickEl('.thread tbody tr:nth-child(2) button[data-xcat]', id, 750);
      await sleep(2100, id);
      await clickEl('#modal [data-close]', id, 620);
    }

    /* 12. Ответ менеджера ОП и завершение разбора 5/5 */
    setHud(12, TOTAL, 'Подтверждение артикула менеджером ОП в Битрикс24', 'Менеджер уточняет у механика: он перебирает узел 51/045 и черкнул 5 поверх 4 — подтверждаем пылезащищённый 025104 (2RS). Все 5/5 строк закрыты.', true);
    await sleep(800, id);
    await clickEl('button[data-x2="d2ans"][data-v="025104"]', id, 850);
    cur.hidden = true;
    await waitUntil(() => A.S.d2 && A.S.d2.stage >= 5, id);
    await sleep(2400, id);

    /* 13. Переход в ручной режим */
    active = false;
    finished = true;
    A.S.tourManualNav = false;
    A.S.tourHold = false;
    A.S.speed = 1;
    A.render();
    setHud(13, TOTAL, 'Презентация завершена — стенд в ручном режиме', 'Оба сценария пройдены (№16414 до КП и №16431 с фото). Теперь стенд полностью в вашем управлении: изучайте свод, меняйте коэффициенты или переключайте роли.');
    $('#tour-ctl').innerHTML = `<button class="tour-btn" id="tour-replay">↻ Повторить</button><button class="tour-btn pri" id="tour-done">Понятно, работать вручную ✓</button>`;
  } catch (err) {
    if (err !== 'TOUR_ABORT') console.error(err);
  }
}

/* ---------- Обработчики кнопок приветствия и панели ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('#wlc-play,#wlc-skip,#btn-tour,#tour-pause,#tour-next,#tour-stop,#tour-done,#tour-replay');
  if (!t) return;
  if (t.id === 'wlc-play' || t.id === 'btn-tour' || t.id === 'tour-replay') { startTour(); return; }
  if (t.id === 'wlc-skip') {
    sessionStorage.setItem('detalion_welcomed', '1');
    wlc.hidden = true;
    return;
  }
  if (t.id === 'tour-pause') {
    paused = !paused;
    A.S.tourHold = paused;
    t.textContent = paused ? '▶ Продолжить' : '❚❚ Пауза';
    return;
  }
  if (t.id === 'tour-next') { skipStep = true; if (paused) { paused = false; A.S.tourHold = false; const pb = $('#tour-pause'); if (pb) pb.textContent = '❚❚ Пауза'; } return; }
  if (t.id === 'tour-stop') { stopTour(false); return; }
  if (t.id === 'tour-done') { finished = false; hud.hidden = true; document.body.classList.remove('tour-on'); return; }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !wlc.hidden) { sessionStorage.setItem('detalion_welcomed', '1'); wlc.hidden = true; }
});

/* Показываем приветственный экран при первом входе без хеш-якоря */
if (!location.hash && !sessionStorage.getItem('detalion_welcomed')) {
  wlc.hidden = false;
}
})();
