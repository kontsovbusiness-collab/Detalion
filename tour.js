/* Приветственный экран и управляемая авто-презентация сквозного цикла заявки №16414. */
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
        <span class="tour-step" id="tour-step">Шаг 1 / 10</span>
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

async function pointTo(selector, id, holdMs = 700) {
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
  cur.style.left = Math.round(r.left + Math.min(r.width * 0.52, 90)) + 'px';
  cur.style.top = Math.round(r.top + r.height * 0.55) + 'px';
  await sleep(holdMs, id);
  cur.classList.remove('clk');
  void cur.offsetWidth;
  cur.classList.add('clk');
  await sleep(240, id);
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
  if (A.S) { A.S.tourHold = false; A.S.speed = 1; A.render(); }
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
  A.S.speed = 3;
  A.render();

  const TOTAL = 13;
  try {
    /* 1. Очередь заявок */
    setHud(1, TOTAL, 'Поступление заявки из Битрикс24', 'В очереди отдела снабжения — новая заявка №16414 от ООО «Агро-Юг» (Excel-файл, 8 позиций Geringhoff). Открываем карточку.');
    await sleep(1400, id);
    await pointTo('tr[data-open="16414"]', id, 850);
    A.openView('deal');
    A.S.tourHold = true;
    A.render();

    /* 2. Исходные данные и чтение вложения */
    setHud(2, TOTAL, 'Чтение исходного файла и разбор строк', 'Проверяем комментарий менеджера и исходный Excel-файл клиента, после чего агент разбирает строки и сверяет артикулы.');
    await sleep(900, id);
    await pointTo('[data-act="rawfile"]', id, 750);
    $('[data-act="rawfile"]')?.click();
    await sleep(2100, id);
    A.closeModal();
    clearHl();
    A.S.tourHold = false;
    await waitUntil(() => A.S.stage >= 3, id);
    A.S.tourHold = true;
    A.S.tab = 'pos';
    A.render();

    /* 3. Провал в PDF-каталог и схему узла */
    setHud(3, TOTAL, 'Верификация по 22 PDF-каталогам и схема узла', 'Все 8 артикулов найдены, а у втулки 501059 выявлен признак сборки Pos. 9–14. Открываем первоисточник — страницу каталога Rota Disc 2008.');
    await sleep(1100, id);
    await pointTo('button[data-cat="0"][data-mode="table"]', id, 850);
    A.showCatalog(0, 'table');
    await sleep(2500, id);
    await pointTo('#modal button[data-cat="0"][data-mode="diagram"]', id, 800);
    A.showCatalog(0, 'diagram');
    await sleep(2400, id);
    A.closeModal();
    clearHl();

    /* 4. Пять источников и ручной ввод из MAX */
    setHud(4, TOTAL, 'Опрос 5 каналов снабжения и ответ из MAX', 'Агент проверил склад 1С, цеха и реестр поставщиков. Вносим текстовый ответ из чата мессенджера MAX — цены и НДС 22% распознаются в таблицу.');
    A.S.tab = 'src';
    A.S.tourHold = false;
    A.render();
    await waitUntil(() => A.S.waiting === 'mail', id);
    A.S.tab = 'src';
    A.S.maxOpen = true;
    A.render();
    await sleep(800, id);
    await pointTo('[data-act="gerzev"]', id, 750);
    A.openGerzevModal();
    await sleep(600, id);
    await pointTo('[data-act="gz-sample"]', id, 650);
    $('[data-act="gz-sample"]')?.click();
    await sleep(1000, id);
    await pointTo('[data-act="gz-parse"]', id, 650);
    $('[data-act="gz-parse"]')?.click();
    await sleep(1300, id);
    await pointTo('[data-act="gz-save"]', id, 700);
    $('[data-act="gz-save"]')?.click();
    clearHl();

    /* 5. Ручная правка email перед рассылкой */
    setHud(5, TOTAL, 'Редактирование черновика письма поставщикам', 'Перед отправкой снабженец раскрывает шаблон запроса и дописывает уточнение по комплектности спорной втулки 501059.', true);
    A.S.tab = 'mail';
    A.S.mailOpen = true;
    A.render();
    await sleep(900, id);
    await pointTo('[data-act="mail-edit"]', id, 800);
    $('[data-act="mail-edit"]')?.click();
    await sleep(400, id);
    await typeInto('#mail-body', '\n\nПримечание снабжения: по поз. 501059 просим уточнить комплектность (втулка отдельно или ремкомплект Pos. 9–14).', id, 22);
    await sleep(900, id);
    await pointTo('[data-act="mail-save"]', id, 750);
    $('[data-act="mail-save"]')?.click();
    clearHl();

    /* 6. Подтверждение рассылки и приём ответов */
    setHud(6, TOTAL, 'Подтверждение получателей и сбор ответов SMTP', 'Без человека ни одно письмо не уходит наружу. Подтверждаем список поставщиков и принимаем входящие коммерческие ответы.', true);
    $('#main').scrollTop = 0;
    await sleep(800, id);
    await pointTo('[data-act="mail"]', id, 850);
    A.confirmMail();
    await sleep(1600, id);
    await pointTo('#m-send', id, 800);
    $('#m-send')?.click();
    clearHl();
    cur.hidden = true;
    await waitUntil(() => A.S.stage >= 7, id);
    A.S.tourHold = true;
    A.S.tab = 'svod';
    A.render();

    /* 7. Свод предложений и карточка письма */
    setHud(7, TOTAL, 'Свод цен поставщиков, аналогов и оригинала', 'Все цены приведены к единой базе с НДС 22%, учтён ответ из MAX, раздельно показаны б/у и цех восстановления. Откроем исходное письмо поставщика.');
    await sleep(1800, id);
    await pointTo('td[data-offer="1"][data-key="Армада"]', id, 850);
    A.showOffer(1, 'Армада');
    await sleep(2500, id);
    A.closeModal();
    clearHl();

    /* 8. Автопроверка и ручное закрытие предупреждений */
    setHud(8, TOTAL, 'Ручная верификация всех предупреждений', 'Критических ошибок нет, но 3 некритичных замечания требуют внимания снабженца: проверяем узел Pos. 9–14, текстовые цены и резерв склада 1С.', true);
    A.S.tourHold = false;
    await waitUntil(() => A.S.waiting === 'kp', id);
    await sleep(700, id);
    for (const [chkIdx, waitModal] of [[2, 2200], [3, 1900], [5, 1700]]) {
      await pointTo(`button[data-chk="${chkIdx}"]`, id, 650);
      A.showCheck(chkIdx);
      await sleep(waitModal, id);
      await pointTo(`button[data-ack="${chkIdx}"]`, id, 650);
      $(`button[data-ack="${chkIdx}"]`)?.click();
      await sleep(450, id);
    }
    clearHl();
    await sleep(900, id);

    /* 9. Утверждение и выгрузка КП */
    setHud(9, TOTAL, 'Финальное утверждение КП и выгрузка в Битрикс24', 'Все 3 предупреждения проверены вручную. Сотрудник утверждает итоговое коммерческое предложение — файлы КП и свода уходят в Битрикс24.', true);
    A.S.tab = 'kp';
    A.render();
    await sleep(1500, id);
    await pointTo('[data-act="kp"]', id, 900);
    A.confirmKP();
    clearHl();
    await sleep(2000, id);

    /* 10. Заявка №16431: рукописное фото и маскирование ПД (152-ФЗ) */
    setHud(10, TOTAL, 'Заявка №16431: рукописное фото и скрытие ПД (152-ФЗ)', 'Переходим ко второй заявке — фото тетрадного листа с телефоном и подписью. Локальный шлюз автоматически маскирует персональные данные перед отправкой в OCR.');
    if (window.innerWidth > 900 && $('a[data-view="deal2"]')) {
      await pointTo('a[data-view="deal2"]', id, 800);
    }
    A.openView('deal2');
    await waitUntil(() => A.S.d2 && A.S.d2.stage >= 1, id);
    A.S.tourHold = true;
    A.render();
    await sleep(1300, id);
    await pointTo('button[data-x2="d2mask"][data-v="1"]', id, 750);
    $('button[data-x2="d2mask"][data-v="1"]')?.click();
    await sleep(1800, id);
    await pointTo('button[data-x2="d2mask"][data-v="0"]', id, 750);
    $('button[data-x2="d2mask"][data-v="0"]')?.click();
    clearHl();
    await sleep(1100, id);

    /* 11. Неразборчивая строка (OCR 41%) и подбор кандидатов по каталогу */
    setHud(11, TOTAL, 'Неразборчивый почерк (OCR 41%) — запрет догадок ИИ', 'В строке 3 последняя цифра исправлена ручкой (02510?, OCR 41% < порога 85%). Агент не гадает: отсеивает 025103 по размеру и отбирает 2 кандидата по каталогу.');
    A.S.tourHold = false;
    await waitUntil(() => A.S.d2 && A.S.d2.stage >= 3 && A.S.d2.checked >= 4, id);
    await sleep(1200, id);
    const candCatBtn = $('.thread tbody tr:nth-child(2) button[data-xcat]');
    if (candCatBtn) {
      await pointTo('.thread tbody tr:nth-child(2) button[data-xcat]', id, 750);
      candCatBtn.click();
      await sleep(2200, id);
      A.closeModal();
      clearHl();
    }

    /* 12. Ответ менеджера ОП и завершение разбора 5/5 */
    setHud(12, TOTAL, 'Подтверждение артикула менеджером ОП в Битрикс24', 'Менеджер уточняет у клиента исполнение уплотнения подшипника и выбирает 025104 (2RS) — все 5 из 5 позиций заявки верифицированы.', true);
    await sleep(900, id);
    await pointTo('button[data-x2="d2ans"][data-v="025104"]', id, 850);
    $('button[data-x2="d2ans"][data-v="025104"]')?.click();
    clearHl();
    cur.hidden = true;
    await waitUntil(() => A.S.d2 && A.S.d2.stage >= 5, id);
    await sleep(2200, id);

    /* 13. Переход в ручной режим */
    active = false;
    finished = true;
    A.S.speed = 1;
    A.S.tourHold = false;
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
