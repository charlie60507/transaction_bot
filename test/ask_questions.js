'use strict';
/*
 * Made-up questions for the AI page and how each should be read (#129). ask_accuracy.js sends them to the
 * real Gemini; dashboard_ask_accuracy.js checks offline that the server accepts every expected query.
 *
 * All of it is invented: no question, amount, account or merchant of the owner. The date is fixed.
 *
 * An entry: { group, q, want, marks, previous, or }
 *   want      the checked query, or { refused: reason }
 *   marks     how it was read: assumed, recent, word (absent: not assumed, not 最近, no word)
 *   previous  the query of the question before, or null
 *   or        other queries that are as right, where the question leaves that open
 */
const TODAY = { year: 2027, month: 1, day: 5 };   // a Tuesday
const CATEGORIES = ['未分類', '飲食', '交通', '汽車', '重機', '房屋', '家居', '娛樂', '醫療', '服飾', '薪水'];
const PROJECTS = ['婚禮', '北海道旅行'];
const ACCOUNTS = ['藍鯨銀行', '小島銀行', '現金'];

const ALL = { unit: 'all' };
const month = ym => ({ unit: 'month', start: ym + '-01', end: new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).toISOString().slice(0, 10) });
const year = y => ({ unit: 'year', start: y + '-01-01', end: y + '-12-31' });
const range = (start, end) => ({ unit: 'range', start, end });
const NOW = month('2027-01'), LAST = month('2026-12'), WEEK = { unit: 'week', start: '2026-12-28', end: '2027-01-03' };
const query = (kind, period, more) => Object.assign({ kind, unit: null, start: null, end: null, categories: [], merchant: null, account: null, projects: false, count: null }, period, more);
const total = (period, more) => query('total', period, more);
const cats = (...categories) => ({ categories });
const GUESS = { assumed: true }, CAR = ['汽車', '重機', '交通'], REFUSED = { refused: 'unsupported' };

const QUESTIONS = [];
function group(name, list) { list.forEach(([q, want, marks, more]) => QUESTIONS.push(Object.assign({ group: name, q, want, marks: marks || {}, previous: null, or: [] }, more))); }

group('whole period', [
  ['總共花了多少？', total(ALL)],
  ['飲食全部花了多少？', total(ALL, cats('飲食'))],
  ['到目前為止娛樂一共花多少？', total(ALL, cats('娛樂'))],
  ['歷年收入有多少？', query('income', ALL)],
  ['這個月總共花多少？', total(NOW)],
  ['去年一共花了多少？', total(year(2026))]
]);
group('no period', [
  ['娛樂花了多少？', total(NOW, cats('娛樂')), GUESS],
  ['哪一類花最多？', query('top_category', NOW), GUESS],
  ['最大的五筆是什麼？', query('largest', NOW, { count: 5 }), GUESS],
  ['會超過預算嗎？', query('pace', NOW), GUESS]
]);
group('最近', [
  ['最近花了多少？', total(range('2026-12-07', '2027-01-05')), { recent: true }],
  ['最近飲食花多少？', total(range('2026-12-07', '2027-01-05'), cats('飲食')), { recent: true }],
  ['最近 7 天花多少？', total(range('2026-12-30', '2027-01-05'))],
  ['最近三個月交通花多少？', total(range('2026-10-06', '2027-01-05'), cats('交通')), {}, { or: [total(range('2026-10-05', '2027-01-05'), cats('交通'))] }]
]);
group('month without a year', [
  ['12 月花了多少？', total(LAST)],
  ['十月的飲食花多少？', total(month('2026-10'), cats('飲食'))],
  ['1 月花了多少？', total(NOW)]
]);
group('last week, month, year', [
  ['上週花多少？', total(WEEK)],
  ['上個月花多少？', total(LAST)],
  ['去年娛樂花多少？', total(year(2026), cats('娛樂'))]
]);
group('several categories', [
  ['車子總共花多少？', total(ALL, cats(...CAR)), { word: '車子' }],
  ['這個月飲食和娛樂花多少？', total(NOW, cats('飲食', '娛樂'))],
  ['上個月汽車跟重機花多少？', total(LAST, cats('汽車', '重機'))],
  ['今年車子和吃飯花多少？', total(year(2027), cats(...CAR, '飲食'))]
]);
group('one category by another word', [
  ['上個月吃飯花多少？', total(LAST, cats('飲食'))],
  ['去年看醫生花多少？', total(year(2026), cats('醫療'))],
  ['這個月還沒分類的有多少？', total(NOW, cats('未分類'))]
]);
group('category boundaries', [
  ['去年加油花多少？', total(year(2026), cats('交通'))],
  ['去年水電費花多少？', total(year(2026), cats('家居'))],
  ['去年買家具花多少？', total(year(2026), cats('房屋'))]
]);
group('merchants', [
  ['上個月在月光咖啡花多少？', total(LAST, { merchant: '月光咖啡' })]
]);
group('accounts', [
  ['這個月用藍鯨銀行花多少？', total(NOW, { account: '藍鯨銀行' })],
  ['上個月小島銀行哪一類花最多？', query('top_category', LAST, { account: '小島銀行' })]
]);
group('projects', [
  ['婚禮總共花多少？', total(ALL, cats('婚禮'))],
  ['去年所有專案花多少？', total(year(2026), { projects: true })]
]);
group('rankings', [
  ['上個月飲食都花在哪幾家？', query('top_merchant', LAST, cats('飲食'))]
]);
group('comparisons', [
  ['這個月比上個月花得多嗎？', query('compare', NOW)]
]);
group('follow-ups', [
  ['那這個月呢？', total(NOW, cats('飲食')), {}, { previous: total(LAST, cats('飲食')) }],
  ['都花在哪幾家？', query('top_merchant', LAST, cats('飲食')), {}, { previous: total(LAST, cats('飲食')) }],
  ['不含交通呢？', total(ALL, cats('汽車', '重機')), {}, { previous: total(ALL, cats(...CAR)) }]
]);
group('refused', [
  ['我該怎麼省錢？', REFUSED],
  ['下個月會花多少？', REFUSED],
  ['上個月退款多少？', REFUSED],
  ['這個月除了飲食以外花多少？', REFUSED]
]);

module.exports = { TODAY, CATEGORIES, PROJECTS, ACCOUNTS, QUESTIONS };
