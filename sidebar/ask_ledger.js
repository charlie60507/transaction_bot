// =======================================================================
//   Questions on the AI page (#120) — from a sentence to a structured query
// =======================================================================
//
// Gemini only says WHAT is asked. It receives the question, today's date, the category, project and
// account names and the query of the question before; never a transaction, an amount or a merchant
// list. Its reply is checked field by field and against ASK_TABLE_, and only a query rebuilt from
// known values goes back to the page, which calculates every figure from its own rows.
//
// The question and the reply are private: nothing in this file logs, and no text of the model is
// returned. The sheet is not opened. Of a question only its estimated cost is kept (#123), see the end.

const ASK_MAX_QUESTION = 100;
const ASK_MAX_NAMES = 200;
const ASK_MAX_NAME = 60;
const ASK_MAX_MERCHANT = 40;
const ASK_MAX_COUNT = 20;
const ASK_MAX_CATEGORIES = 10;
/** 最近 without a number: this many days, today included. */
const ASK_RECENT_DAYS = 30;
const ASK_REFUND = '退款';
const ASK_UNITS_ = ['day', 'week', 'month', 'year', 'range', 'all'];
/** Per kind: the periods and filters it accepts, and whether it takes a count. */
const ASK_TABLE_ = {
  total:         { units: ASK_UNITS_, filters: ['categories', 'merchant', 'account', 'projects'] },
  top_category:  { units: ASK_UNITS_, filters: ['account'] },
  top_merchant:  { units: ASK_UNITS_, filters: ['categories', 'account', 'projects'] },
  largest:       { units: ASK_UNITS_, filters: ['categories', 'merchant', 'account', 'projects'], count: 3 },
  income:        { units: ASK_UNITS_, filters: ['categories', 'account'] },
  subscriptions: { units: ['month', 'year'], filters: [] },
  pace:          { units: ['month'], filters: [], current: true },
  compare:       { units: ['day', 'week', 'month', 'year', 'range'], filters: ['categories', 'merchant', 'account', 'projects'] }
};

/**
 * Where a category ends and the next begins: the owner's rules (CLAUDE.md). A part goes to Gemini only
 * when one of its names is in the list sent.
 */
const ASK_BOUNDARIES_ = [
  { names: ['未分類'], text: '還沒有選類別的交易' },
  { names: ['汽車', '重機'], text: '擁有車輛的固定花費（保險、牌照、貸款、配件）' },
  { names: ['交通'], text: '每次使用的花費（加油、充電、停車、搭車）' },
  { names: ['房屋'], text: '一次性的居家大筆支出（裝潢、家具、家電、房貸）' },
  { names: ['家居'], text: '經常性的家用（水電、網路、電話、洗衣、日用品）' }
];

/**
 * Turn one question into a query. `json`: { question, categories, projects, accounts, previous }.
 * Returns { ok: true, query, today, marks } or { ok: false, reason, today }, never throws. `today` is the
 * date the periods were worked out with; the page refuses an answer when its own date differs.
 * `marks` says how the question was read and is no part of the query, so that none of it can enter the
 * next question: `assumed` (no period was named, this month was filled in), `recent` (最近 without a
 * number) and `word` (the word of the question that stands for all of several categories, or null).
 * Reasons: question, names, previous, nokey, network, quota, service, invalid, unsupported.
 *
 * When Gemini responded, whatever became of the reply, there are two more fields: `cost`, the estimated
 * NT$ of this question or null when it cannot be estimated, and `costs`, the totals of readAskCosts_
 * or null when they could not be read. Neither can fail the answer.
 */
function askLedger(json) {
  const seen = { responded: false, answer: null };
  const out = askLedgerQuery_(json, function (answer) { seen.responded = true; seen.answer = answer; });
  if (seen.responded) {
    out.cost = askCost_(seen.answer);
    out.costs = askKeepAndRead_(out.cost);
  }
  return out;
}

function askLedgerQuery_(json, onResponse) {
  let today = null;
  const refuse = function (reason) { return { ok: false, reason: reason, today: today }; };
  try {
    const now = nowYMD_();
    today = now.year + '-' + ('0' + now.month).slice(-2) + '-' + ('0' + now.day).slice(-2);
    let input;
    try { input = JSON.parse(json) || {}; } catch (err) { return refuse('question'); }
    const question = typeof input.question === 'string' ? input.question.trim() : '';
    if (!question || Array.from(question).length > ASK_MAX_QUESTION) return refuse('question');
    if (![input.categories, input.projects, input.accounts].every(askNamesOk_)) return refuse('names');
    const ctx = { today: today, question: question, categories: input.categories, projects: input.projects, accounts: input.accounts, previous: null };
    if (input.previous != null) {
      const before = askQuery_(input.previous, ctx, true);
      if (!before.ok) return refuse('previous');
      ctx.previous = before.query;
    }
    let raw;
    try { raw = ledgerGeminiJson_(function () { return askPrompt_(ctx); }, onResponse); } catch (err) { return refuse(askReason_(err)); }
    const out = askQuery_(raw, ctx, false);
    return out.ok ? { ok: true, query: out.query, today: today, marks: out.marks } : refuse(out.reason);
  } catch (err) {
    return refuse('service');
  }
}

/** A list too long to send is refused, never shortened: a missing name would change the answer. */
function askNamesOk_(list) {
  return Array.isArray(list) && list.length <= ASK_MAX_NAMES && list.every(function (n) {
    return typeof n === 'string' && n.trim() !== '' && Array.from(n).length <= ASK_MAX_NAME;
  });
}

/** The reason code for an error of ledgerGeminiJson_, whose texts are fixed. */
function askReason_(err) {
  const text = String((err && err.message) || '');
  if (text === 'GEMINI_API_KEY not set') return 'nokey';
  if (text === 'Gemini request failed') return 'network';
  if (text === 'Gemini HTTP 429') return 'quota';
  return text.indexOf('Gemini HTTP ') === 0 ? 'service' : 'invalid';
}

function askDay_(v) {
  if (typeof v !== 'string') return null;
  try { return wcfoDay_(v); } catch (err) { return null; }
}

/** First and last day of the unit that holds `d`; null for a unit without a fixed length. */
function askUnitSpan_(unit, d) {
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  if (unit === 'day') return [d, d];
  if (unit === 'week') {
    const monday = wcfoAddDays_(d, 1 - (d.getUTCDay() || 7));
    return [monday, wcfoAddDays_(monday, 6)];
  }
  if (unit === 'month') return [new Date(Date.UTC(y, m, 1)), new Date(Date.UTC(y, m + 1, 0))];
  if (unit === 'year') return [new Date(Date.UTC(y, 0, 1)), new Date(Date.UTC(y, 11, 31))];
  return null;
}

/** The merchant text as the owner typed it, or null when it is not in the question. */
function askMerchantIn_(question, text) {
  const at = question.toLowerCase().indexOf(text.toLowerCase());
  if (at < 0) return null;
  const typed = question.substr(at, text.length);
  return typed.toLowerCase() === text.toLowerCase() ? typed : null;
}

/**
 * The word that stood for all of `categories`, as the owner typed it, or null when saying so would be
 * untrue: it is not in the question, there is only one category, or one of them is also named outside
 * the word (車子和飲食). It never refuses the reply.
 */
function askWordIn_(question, raw, categories) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text || Array.from(text).length > ASK_MAX_MERCHANT || categories.length < 2) return null;
  const word = askMerchantIn_(question, text);
  if (!word) return null;
  const all = question.toLowerCase(), key = word.toLowerCase(), rest = all.split(key).join('\n');
  const named = categories.some(function (c) {
    const name = c.toLowerCase();
    return (key.indexOf(name) < 0 ? all : rest).indexOf(name) >= 0;
  });
  return named ? null : word;
}

/**
 * Check one structured query and rebuild it from known values: { ok, query, marks }. First every field
 * (`invalid`), then the combination (`unsupported`). `isPrevious`: the query of the question before,
 * whose merchant text was in an earlier question; `recent`, `follow` and `word` are for replies only.
 *
 * A reply without a unit names no period. When it follows on the question before, it keeps that period;
 * otherwise this month is filled in and marked as assumed. `pace` knows only this month, so it never
 * takes the period before, and the month it gets is marked like any other. One category can also come
 * as text in `category`, the form before #129.
 */
function askQuery_(raw, ctx, isPrevious) {
  const invalid = { ok: false, reason: 'invalid' }, unsupported = { ok: false, reason: 'unsupported' };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid;
  const given = function (v) { return v !== undefined && v !== null && v !== ''; };
  if (raw.kind === 'unsupported') return unsupported;
  if (typeof raw.kind !== 'string' || !Object.prototype.hasOwnProperty.call(ASK_TABLE_, raw.kind)) return invalid;
  const rule = ASK_TABLE_[raw.kind], today = wcfoDay_(ctx.today);
  const q = { kind: raw.kind, unit: 'month', start: null, end: null, categories: [], merchant: null, account: null, projects: false, count: null };
  const marks = { assumed: false, recent: false, word: null };

  // The period. Dates must exist and be in order; `end` may not contradict the unit.
  const follow = !isPrevious && given(raw.follow) ? raw.follow : false, recent = !isPrevious && raw.unit === 'recent';
  if (typeof follow !== 'boolean') return invalid;
  let start = null, end = null;
  // The dates of 最近 are worked out here; those Gemini gives beside it are not used.
  if (!recent) {
    if (given(raw.start) && !(start = askDay_(raw.start))) return invalid;
    if (given(raw.end) && !(end = askDay_(raw.end))) return invalid;
    if (start && end && end < start) return invalid;
  }
  if (recent) {
    marks.recent = true;
    q.unit = 'range';
    start = wcfoAddDays_(today, 1 - ASK_RECENT_DAYS);
    end = today;
  } else if (given(raw.unit)) {
    if (ASK_UNITS_.indexOf(raw.unit) < 0) return invalid;
    q.unit = raw.unit;
    if (q.unit !== 'all' && !start) return invalid;
  } else {
    if (start || end) return invalid;
    if (follow && ctx.previous && raw.kind !== 'pace') {
      q.unit = ctx.previous.unit;
      start = askDay_(ctx.previous.start);
      end = askDay_(ctx.previous.end);
    } else {
      marks.assumed = !isPrevious;
      start = today;
    }
  }
  if (q.unit !== 'all') {
    let span = askUnitSpan_(q.unit, start);
    if (!span) {
      if (!end) return invalid;
      span = [start, end > today ? today : end];
    } else if (end && end > span[1]) return invalid;
    if (span[0] > today) return invalid;
    q.start = wcfoYmd_(span[0]);
    q.end = wcfoYmd_(span[1]);
  }

  // One unknown name refuses the whole reply: without it the figure would be too small.
  let names = given(raw.categories) ? raw.categories : [];
  if (!Array.isArray(names)) return invalid;
  if (given(raw.category)) {
    if (names.length) return invalid;
    names = [raw.category];
  }
  if (!names.every(function (n, i) {
    return n !== ASK_REFUND && (ctx.categories.indexOf(n) >= 0 || ctx.projects.indexOf(n) >= 0) && names.indexOf(n) === i;
  })) return invalid;
  q.categories = names.slice();
  if (given(raw.account)) {
    if (ctx.accounts.indexOf(raw.account) < 0) return invalid;
    q.account = raw.account;
  }
  if (given(raw.merchant)) {
    const text = typeof raw.merchant === 'string' ? raw.merchant.trim() : '';
    if (!text || Array.from(text).length > ASK_MAX_MERCHANT) return invalid;
    const before = ctx.previous && ctx.previous.merchant;
    q.merchant = isPrevious || (before && before === text) ? text : askMerchantIn_(ctx.question, text);
    if (!q.merchant) return invalid;
  }
  if (given(raw.projects)) {
    if (typeof raw.projects !== 'boolean') return invalid;
    q.projects = raw.projects;
  }
  if (given(raw.count)) {
    if (typeof raw.count !== 'number' || Math.floor(raw.count) !== raw.count || raw.count < 1 || raw.count > ASK_MAX_COUNT) return invalid;
    q.count = raw.count;
  }

  if (q.categories.length > ASK_MAX_CATEGORIES) return unsupported;
  if (rule.units.indexOf(q.unit) < 0) return unsupported;
  const used = { categories: q.categories.length > 0, merchant: !!q.merchant, account: !!q.account, projects: q.projects };
  if (Object.keys(used).some(function (f) { return used[f] && rule.filters.indexOf(f) < 0; })) return unsupported;
  if (used.projects && (used.categories || used.merchant)) return unsupported;
  if (rule.current && q.start.slice(0, 7) !== ctx.today.slice(0, 7)) return unsupported;
  if (rule.count) q.count = q.count || rule.count;
  else if (q.count) return unsupported;
  if (!isPrevious) marks.word = askWordIn_(ctx.question, raw.word, q.categories);
  return { ok: true, query: q, marks: marks };
}

/** The boundaries of the categories in the list sent, as one line; '' when it has none of them. */
function askBoundaries_(categories) {
  const parts = ASK_BOUNDARIES_.map(function (b) {
    const names = b.names.filter(function (n) { return categories.indexOf(n) >= 0; });
    return names.length ? names.join('、') + '是' + b.text : '';
  }).filter(String);
  return parts.length ? '類別的範圍：' + parts.join('；') + '。' : '';
}

/** Paid for on every question, so every line has to earn its place. An example may name a category
 *  only through askBoundaries_: a name that is not in the list sent would be refused. */
function askPrompt_(ctx) {
  const dow = '日一二三四五六'.charAt(wcfoDay_(ctx.today).getUTCDay());
  return [
    '你把使用者對自己帳本的問題轉成一個查詢。你看不到任何交易，不要回答問題，也不要寫出金額。',
    '今天是 ' + ctx.today + '（週' + dow + '，Asia/Taipei）。一週從週一開始。',
    '只回覆一個 JSON 物件，不要任何其他文字，格式：',
    '{"kind":"…","unit":null,"start":null,"end":null,"follow":false,"categories":[],"word":null,"merchant":null,"account":null,"projects":false,"count":null}',
    'kind：',
    '- total：花了多少。可用 categories、merchant、account、projects。',
    '- top_category：哪一類花最多、錢花在哪裡。只可用 account。',
    '- top_merchant：哪幾家店花最多。可用 categories、account、projects。',
    '- largest：最大的幾筆。可用 categories、merchant、account、projects 和 count（1 到 ' + ASK_MAX_COUNT + '，沒說就是 3）。',
    '- income：收入。可用 categories、account。',
    '- subscriptions：定期訂閱、固定扣款。unit 只能是 month 或 year，不可用其他條件。',
    '- pace：這個月會不會超過平常或預算、月底預估。只能是這個月，不可用其他條件。',
    '- compare：和緊接在前的一段期間相比（這個月比上個月、上週比前一週）。可用 categories、merchant、account、projects，不可用 all。',
    '- unsupported：其他所有問題，包括建議、未來的期間（例如下個月會花多少）、退款的問題、和去年同月等不相鄰的期間比較、沒有上一題卻要排除某一類，以及上面沒有列出的條件組合。',
    'unit：問題說的期間。日期寫成 YYYY-MM-DD。',
    '- day、week、month、year：start 填該期間的第一天。range：任意起訖日，start 和 end 都要填。',
    '- all：全部期間，不填日期。總共、全部、一共、到目前為止、歷年都是 all，除非問題另外說了期間（這個月總共＝這個月）。',
    '- recent：沒有數字的「最近」，不填日期。有數字的（最近三個月、最近 7 天）用 range，到今天為止。',
    '- null：問題沒有說期間。不要自己填這個月。',
    '- 只說月份、沒說年份，就是最近一個已經開始的那個月。',
    'categories：從「類別」或「專案」逐字照抄名稱，不可重複。問題的說法涵蓋好幾類時要全部列出（車子：所有和車有關的類別）；吃飯、餐廳這類說法對應到意思最接近的類別。',
    'word：問題裡有一個說法單獨代表 categories 的全部（兩類以上）時，逐字照抄；分開說了好幾樣就填 null。',
    'projects：問所有專案合計時填 true，這時不可再填 categories 或 merchant。',
    'account：只能從「帳戶」照抄一個名稱。',
    'merchant：店名，必須逐字照抄問題裡的文字；問題沒有寫店名就填 null。',
    'count：只有 largest 可以填。',
    'follow：「上一題」是前一個問題的查詢。現在的問題像「那這個月呢？」「都花在哪幾家？」這樣接著問時填 true，沿用它的條件，只改有提到的部分，並拿掉新的 kind 不能用的條件；沒有說期間時 unit 仍然填 null。說「不含」某一類時，categories 填上一題其餘的類別。問題本身完整時填 false，不要沿用。',
    askBoundaries_(ctx.categories),
    JSON.stringify({ '類別': ctx.categories, '專案': ctx.projects, '帳戶': ctx.accounts, '上一題': ctx.previous, '問題': ctx.question })
  ].filter(String).join('\n');
}

// ---------- what the questions cost (#123) ----------
// An estimate: the usage Gemini reports times a price, not Google's bill. Each question with a known
// cost writes ONE Script Property of its own, `askCost:<yyyy-MM>:<uuid>` = NT$ unrounded, so two
// questions at the same moment cannot overwrite each other and no lock is needed. Nothing here changes
// or deletes a record. Only the month, a random id and the cost are kept: no text and no time.
//
// The store holds 500 KB for everything in it and a record takes about 75 bytes. Merge the earlier
// months into one record each before there are some 4,000 records; a full store also stops the home
// result and the weekly report from being kept.

/** US$ per 1M text tokens, by model. Thinking is billed as output. Both models: $0.30 and $2.50, from
 *  https://cloud.google.com/model-garden/pricing (standard, global), read 2026-12-31. */
const ASK_PRICES_ = {
  'gemini-2.5-flash': { input: 0.30, output: 2.50 },
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 }
};
/** NT$ for US$1: @fawazahmed0/currency-api, 2026-12-31. */
const ASK_NTD_PER_USD = 33.08;
const ASK_COST_PREFIX = 'askCost:';

/** The estimated NT$ of one response { usage, model }, unrounded; null when the usage or the price is
 *  not known, never 0. A model matches by its name, with or without a version suffix such as -001. */
function askCost_(answer) {
  const usage = answer && answer.usage, model = String((answer && answer.model) || '').replace(/-\d{3}$/, '');
  if (!usage || !Object.prototype.hasOwnProperty.call(ASK_PRICES_, model)) return null;
  const input = usage.promptTokenCount;
  // Gemini leaves a count out when it is none. The candidates do not include the thoughts.
  const output = [usage.candidatesTokenCount, usage.thoughtsTokenCount].map(function (n) { return n === undefined ? 0 : n; });
  if (!(input > 0) || ![input].concat(output).every(function (n) { return Number.isSafeInteger(n) && n >= 0; })) return null;
  return (input * ASK_PRICES_[model].input + (output[0] + output[1]) * ASK_PRICES_[model].output) / 1e6 * ASK_NTD_PER_USD;
}

/** The current month as 'YYYY-MM', by the server's clock. */
function askMonth_() { return Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM'); }

/** Keep the cost of the question just answered (null: nothing to keep) and return the totals with it.
 *  Null when they could not be read, and also when the cost could not be kept: totals known to lack
 *  this question would be too small, or say that nothing was asked. Never throws. */
function askKeepAndRead_(cost) {
  try {
    const month = askMonth_();
    let own = null;
    if (cost !== null) {
      own = { key: ASK_COST_PREFIX + month + ':' + Utilities.getUuid(), value: String(cost) };
      PropertiesService.getScriptProperties().setProperty(own.key, own.value);
    }
    return readAskCosts_(month, own);
  } catch (err) {
    return null;
  }
}

/**
 * The totals: { month, months: [{ m, n, cost }] }, newest first, only months with records. `n` is the
 * number of records and `cost` their sum, or null when one of them is no positive number: a sum without
 * it would be too small. Throws when the store cannot be read or a record names no month.
 * `own` is the record just written, added when this read does not have it yet.
 */
function readAskCosts_(month, own) {
  const all = Object.assign({}, own ? { [own.key]: own.value } : {}, PropertiesService.getScriptProperties().getProperties());
  const months = {};
  Object.keys(all).forEach(function (key) {
    if (key.indexOf(ASK_COST_PREFIX) !== 0) return;
    const m = /^(\d{4}-(?:0[1-9]|1[0-2])):./.exec(key.slice(ASK_COST_PREFIX.length));
    if (!m) throw new Error('unknown record');
    const value = /^\d+(\.\d+)?(e-?\d+)?$/.test(String(all[key])) ? Number(all[key]) : NaN;
    const sum = months[m[1]] || (months[m[1]] = { m: m[1], n: 0, cost: 0 });
    sum.n++;
    sum.cost = sum.cost === null || !(value > 0 && isFinite(value)) ? null : sum.cost + value;
  });
  return { month: month, months: Object.keys(months).sort().reverse().map(function (m) { return months[m]; }) };
}

/** The totals for the page as base64 JSON, or '' when they could not be read. Never throws. */
function readAskCostsText_() {
  try {
    return Utilities.base64Encode(JSON.stringify(readAskCosts_(askMonth_(), null)), Utilities.Charset.UTF_8);
  } catch (err) {
    return '';
  }
}
