// Демо-данные. Сделка 16414 и цены — из прототипа заказчика; каталожные ссылки — реальные (Rota Disc 2008).
window.DATA = {
  steps: ['Заявка', 'Разбор', 'Артикулы', 'Источники', 'Письма', 'Рассылка', 'Ответы', 'Свод', 'Проверка', 'КП'],

  queue: [
    { id: 16431, client: 'ООО «Агро-Степь»', pos: 5, deadline: '29.10.2026 17:00', urgent: true, status: 'Новая', tone: 'grey', tag: 'Фото' },
    { id: 16429, client: 'АО «АгроХолдинг Кубань»', pos: 284, deadline: '30.10.2026 17:00', urgent: false, status: 'Разбор: пакет 5 из 6', tone: 'blue', progress: [5, 6], tag: 'Пакеты', chunked: true },
    { id: 16427, client: 'ООО «АгроНива»', pos: 12, deadline: '30.10.2026 17:00', urgent: false, status: 'Разбор', tone: 'blue' },
    { id: 16422, client: 'ООО «Агро-Альянс»', pos: 21, deadline: '29.10.2026 17:00', urgent: true, status: 'Ждём поставщиков 3 из 5', tone: 'blue', progress: [3, 5] },
    { id: 16419, client: 'ООО «АгроПоле»', pos: 3, deadline: '29.10.2026 17:00', urgent: false, status: 'Свод готов — на проверке', tone: 'blue' },
    { id: 16414, client: 'ООО «Агро-Юг»', pos: 8, deadline: '29.10.2026 17:00', urgent: false, status: '', tone: '', tag: 'XLSX' },
    { id: 16411, client: 'ООО «Агро-Тех»', pos: 6, deadline: '29.10.2026 17:00', urgent: true, status: 'Ждёт подтверждения КП', tone: 'yellow' },
    { id: 16408, client: 'ООО «АгроНива»', pos: 7, deadline: '28.10.2026 17:00', urgent: false, status: 'КП в Б24', tone: 'green' },
    { id: 16403, client: 'ООО «Агро-Степь»', pos: 9, deadline: '28.10.2026 17:00', urgent: true, status: 'Ошибка проверки', tone: 'red' },
  ],

  // cat: страница каталога Rota Disc 2008 с таблицей, diagram: страница со схемой, box: координаты строки в % страницы
  positions: [
    { art: '501251', name: 'Нож подрезающий', qty: 300, unit: 'шт', conf: 'Высокая', how: 'прайс Geringhoff 2026 · каталог Rota Disc 2008, узел 51/045, поз. 34',
      cat: { page: 53, diagram: 52, node: '51/045', posn: 34, spec: '—', box: { x: 17.7, y: 60.3, w: 5.04, h: 1.19 } } },
    { art: '501839', name: 'Противореж. нож', qty: 100, unit: 'шт', conf: 'Высокая', how: 'прайс Geringhoff 2026 · каталог Rota Disc 2008, узел 51/045, поз. 30',
      cat: { page: 53, diagram: 52, node: '51/045', posn: 30, spec: '—', box: { x: 17.7, y: 54.43, w: 5.04, h: 1.19 } } },
    { art: '041193', name: 'Сальник', qty: 150, unit: 'шт', conf: 'Средняя', how: 'каталог Rota Disc 2008, узел 51/045, поз. 23 (17×40 LSTO); в прайсе 2026 нет',
      cat: { page: 53, diagram: 52, node: '51/045', posn: 23, spec: '17x40 LSTO', box: { x: 17.7, y: 44.15, w: 5.04, h: 1.19 } } },
    { art: '501060', name: 'Нож', qty: 300, unit: 'шт', conf: 'Высокая', how: 'прайс Geringhoff 2026 · каталог Rota Disc 2008, узел 51/061, поз. 6',
      cat: { page: 55, diagram: 54, node: '51/061', posn: 6, spec: '14 шт. в узле', box: { x: 17.7, y: 19.2, w: 5.04, h: 1.19 } } },
    { art: '501059', name: 'Втулка', qty: 50, unit: 'шт', conf: 'Средняя', how: 'каталог Rota Disc 2008, узел 51/061, пометка «Pos. 9–14» (требует проверки состава)', assembly: true,
      cat: { page: 55, diagram: 54, node: '51/061', posn: '9–14', spec: 'Pos. 9-14', box: { x: 17.7, y: 39.75, w: 5.04, h: 1.19 } } },
    { art: '041197', name: 'Манжета', qty: 50, unit: 'шт', conf: 'Высокая', how: 'прайс Geringhoff 2026 · каталог Rota Disc 2008, узел 51/061, поз. 12',
      cat: { page: 55, diagram: 54, node: '51/061', posn: 12, spec: '22', box: { x: 17.7, y: 28.01, w: 5.04, h: 1.19 } } },
    { art: '041227', name: 'Резиновые кольца', qty: 50, unit: 'шт', conf: 'Высокая', how: 'каталог Rota Disc 2008, узел 51/061, поз. 15 (35×2)',
      cat: { page: 55, diagram: 54, node: '51/061', posn: 15, spec: '35x2', box: { x: 17.7, y: 32.41, w: 5.04, h: 1.19 } } },
    { art: '041196', name: 'Резиновые кольца', qty: 50, unit: 'шт', conf: 'Высокая', how: 'каталог Rota Disc 2008, узел 51/061, поз. 10 (20×2)',
      cat: { page: 55, diagram: 54, node: '51/061', posn: 10, spec: '20x2', box: { x: 17.7, y: 25.07, w: 5.04, h: 1.19 } } },
  ],

  suppliers: [
    { key: 'Ландт', channel: 'Почта', brands: 'Geringhoff, Claas', city: 'Краснодар', vat: 'с НДС', answerRate: '62%', avgReply: '1,8 дня', delay: null },
    { key: 'Крамп', channel: 'Почта', brands: 'Geringhoff, Kemper, Claas', city: 'Москва', vat: 'с НДС', answerRate: '91%', avgReply: '4 ч', delay: 2200 },
    { key: 'Ойл', channel: 'Почта', brands: 'Geringhoff, РТИ, сальники', city: 'Ростов-на-Дону', vat: 'с НДС', answerRate: '84%', avgReply: '6 ч', delay: 3800 },
    { key: 'Армада', channel: 'Почта', brands: 'Geringhoff, ножи, сегменты', city: 'Воронеж', vat: 'без НДС', answerRate: '77%', avgReply: '1 день', delay: 5400 },
    { key: 'Новое звено', channel: 'Почта', brands: 'Geringhoff, подшипники', city: 'Ставрополь', vat: 'с НДС', answerRate: '70%', avgReply: '1 день', delay: 7000 },
  ],

  // Прайс оригинала задаётся в евро; клиентская цена = евро × 1,285 × курс
  eurPrice: [23.24, 45.44, 9.45, 27.94, 87.04, 2.74, 0.40, 0.40],
  eurRate: 94.5,

  // Предложения поставщиков по строкам (руб. с НДС после приведения)
  offers: [
    { 'Крамп': 1400, 'Ойл': { p: 800, text: '800.', term: 'до 30 дней', kind: 'Аналог РФ' }, 'Армада': 1700, 'Новое звено': 800 },
    { 'Крамп': 2450, 'Ойл': 1500, 'Армада': { p: 1260, net: 1032.79 }, 'Новое звено': 1500 },
    { 'Крамп': 1450, 'Ойл': { p: 250, text: '250.' } },
    { 'Крамп': 1550 },
    { 'Крамп': 3650, 'Ойл': 5500 },
    { 'Крамп': 170, 'Ойл': 150, 'Армада': 226 },
    { 'Крамп': 14.5, 'Ойл': 15, 'Армада': 45, 'Новое звено': 20 },
    { 'Крамп': 15.5, 'Ойл': 15, 'Армада': 40, 'Новое звено': 20 },
  ],
  supplierDefaults: {
    'Крамп': { term: '7-10 дней', kind: 'Аналог РФ', date: '27.10.2026' },
    'Ойл': { term: '3-5 дней', kind: 'Аналог', date: '27.10.2026' },
    'Армада': { term: '3-5 дней', kind: 'Аналог', date: '28.10.2026' },
    'Новое звено': { term: '5-7 дней', kind: 'Аналог', date: '27.10.2026' },
    'ИП Герцев': { term: '3-5 дней', kind: 'Аналог РФ', date: '28.10.2026' },
  },

  // Варианты «восстановленное» и «б/у» (ТЗ п. 6: не сворачиваются автоматически с новыми аналогами, свой коэффициент)
  altOffers: {
    1: { p: 850, badge: 'б/у', kind: 'Б/у', coef: 1.5, term: '1-2 дня', src: 'Новое звено (разбор)', date: '27.10.2026', note: 'С разбора жатки 2016 г., остаточный ресурс ~80%, с НДС' },
    4: { p: 2200, badge: 'восст.', kind: 'Восстановленное', coef: 1.45, term: '5-7 дней', src: 'Цех восстановления Деталиона', date: '27.10.2026', note: 'Прайс цеха восстановления, гарантия 6 мес., подтверждено мастером' },
  },

  // Аудит каталогов из комплекта (реальный прогон по 22 PDF)
  catalogs: [
    ['Geringhoff Horizon Star 2006 (de).pdf', 390, 205, ['501060', '501059', '041197', '041227', '041196', '041193']],
    ['Geringhoff Horizon Star II 2012 (de).pdf', 405, 212, ['501059', '041197', '041227', '041196', '041193', '501060']],
    ['Geringhoff Horizon Star II-HS 2012 (de).pdf', 14, 7, ['501059', '041197', '041227', '041196', '041193']],
    ['Geringhoff Mais Star - MS 2004.pdf', 257, 155, ['041193']],
    ['Geringhoff Mais Star - Mais Star Horizon (de).pdf', 456, 231, ['041193']],
    ['Geringhoff Mais Star_ SC 2006 (de).pdf', 391, 203, ['041193']],
    ['Geringhoff North Star.pdf', 54, 52, []],
    ['Geringhoff PC 1995(de).pdf', 40, 0, []],
    ['Geringhoff PCA 2001 (de).pdf', 160, 0, []],
    ['Geringhoff PCA 2003.pdf', 233, 140, []],
    ['Geringhoff PCA 94-98 (de).pdf', 76, 0, []],
    ['Geringhoff Rota Disc 1998.pdf', 158, 0, []],
    ['Geringhoff Rota Disc 1999 (de).pdf', 228, 0, []],
    ['Geringhoff Rota Disc 2003 і старше.pdf', 261, 159, ['501251', '041193', '501060', '501059', '041197', '041227', '041196']],
    ['Geringhoff Rota Disc 2008 і старше.pdf', 443, 226, ['501251', '501839', '041193', '501060', '501059', '041197', '041227', '041196']],
    ['Geringhoff Rota Disc 2012 (de).pdf', 310, 195, ['501251', '041193', '501059', '041197', '041227', '041196']],
    ['Geringhoff Rota Disc з 2005.pdf', 346, 182, ['501251', '041193', '501060', '501059', '041197', '041227', '041196']],
    ['Geringhoff Sun Star SF 2007 сонях.pdf', 12, 1, []],
    ['Geringhoff SunLite 2011 (de).pdf', 22, 13, []],
    ['Geringhoff SunLite_ - 2011... сонях.pdf', 22, 13, [], 'Дубль SunLite 2011'],
    ['PCA 2004.pdf', 238, 142, []],
    ['ножі герінгоф.pdf', 1, 1, [], 'Таблица ножей, кросс-номера'],
  ],

  models: [
    { id: 'ygpt', provider: 'Yandex AI Studio', name: 'YandexGPT Pro 5.1', where: 'РФ, Yandex Cloud', price: 'по тарифу провайдера', kind: 'Текст' },
    { id: 'alice', provider: 'Yandex AI Studio', name: 'Alice AI LLM', where: 'РФ, Yandex Cloud', price: 'по тарифу провайдера', kind: 'Текст' },
    { id: 'qwen', provider: 'Cloud.ru Foundation Models', name: 'Qwen3-235B', where: 'РФ, Cloud.ru', price: 'по тарифу провайдера', kind: 'Текст' },
    { id: 'kimi', provider: 'Cloud.ru Foundation Models', name: 'Kimi K2', where: 'РФ, Cloud.ru', price: 'по тарифу провайдера', kind: 'Текст' },
    { id: 'ocr', provider: 'Yandex Vision', name: 'Vision OCR', where: 'РФ, Yandex Cloud', price: 'за страницу', kind: 'OCR / фото' },
  ],
};
