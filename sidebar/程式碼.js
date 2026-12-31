// =================== ⚙️ 設定區域 ===================

const CFG = {
  SPREADSHEET_ID: '1PZfUiqaMeUHHSBi8zqEPnEgBfFXqTxKwhnQUltCb8VU',
  DATA_SHEET: 'Transactions',
  // Load-bearing, not an archive: the bot treats these rows as already-seen so a
  // deleted auto-record does not come back on the next 7-day scan. Deleting the
  // tab resurrects anything still inside that window.
  DELETED_SHEET: 'Deleted',
  META_SHEET: 'META',
  META_ACCOUNT_COL: 7,      // G: 帳戶清單 (F stays a visual spacer)
  META_ACCOUNT_HEADER: '帳戶清單',
  // D: 種類清單 — the owner's category order. Shares its rows with A:B (keyword rules) and G
  // (accounts), so writers touch only column-D cells and find the end of D by scanning D.
  META_CATEGORY_COL: 4,
  META_CATEGORY_HEADER: '種類清單',
  // H / I: the project categories and each one's start month (YYYY-MM), one per row. A category
  // listed in H is a project (專案); every other category is daily (日常). Missing headers mean
  // no projects. J: the daily baseline choice — J2 'median' or 'budget', J3 the monthly budget.
  // Like D and G these columns share their rows with A:B, so writers touch only their own cells.
  META_PROJECT_COL: 8,
  META_PROJECT_HEADER: '專案類別',
  META_PROJECT_START_COL: 9,
  META_PROJECT_START_HEADER: '專案起始月',
  META_BASELINE_COL: 10,
  META_BASELINE_HEADER: '日常比較對象',
  // K: 訂閱忽略 — merchant keys (subscriptionKey) the owner dismissed from subscription detection,
  // one per row. Read by header name (row 1 is scanned, E never); K is where the first write claims it.
  META_SUB_IGNORE_COL: 11,
  META_SUB_IGNORE_HEADER: '訂閱忽略',
  TZ: 'Asia/Taipei',

  // Transactions column indices (0-based)
  IDX_POSTED: 0,           // A: 已記帳 (checkbox)
  IDX_BANK: 1,
  IDX_DATE: 2,
  IDX_LAST4: 3,
  IDX_AMOUNT: 4,
  IDX_MERCHANT: 5,
  IDX_CATEGORY_AUTO: 6,    // G: 類別 (auto-parsed from email)
  IDX_LINK: 7,
  IDX_MESSAGEID: 8,        // I: MessageId (stable per-row key)
  IDX_INOUT: 9,            // J: 收支別 ("收入"/"支出"/"轉帳"; blank ⇒ 支出)
  IDX_CATEGORY_MANUAL: 10, // K: 種類(手動) — primary category

  // 我的消費: how much of the charge was actually MY consumption; blank ⇒ all of it.
  // Located by HEADER NAME, never by a fixed index. Absent header ⇒ the feature is
  // simply inert and every row reads as "all mine", i.e. exactly today's behaviour.
  HDR_MINE: '我的消費',
  HDR_ROW_ID: '交易 ID',
};

// =======================================================================
//   Menu + Web App entry
// =======================================================================

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('交易工具')
    .addItem('開啟面板', 'showPanelLauncher')
    .addToUi();
}

/** Web App entry: serve the dashboard page (injects real NOW in sheet TZ + sheet URL).
 *  The URL is built from CFG.SPREADSHEET_ID rather than read from getUrl(): opening the
 *  spreadsheet only to ask for its address cost a whole openById per page load. */
function doGet(e) {
  const t = HtmlService.createTemplateFromFile('ToolPanel');
  t.now = nowYMD_();
  t.sheetUrl = 'https://docs.google.com/spreadsheets/d/' + CFG.SPREADSHEET_ID + '/edit';
  t.homeSnapshot = readHomeSnapshot_();
  t.weeklyReport = readWeeklyReport_();
  t.askCosts = readAskCostsText_();   // ask_ledger.js
  return t.evaluate()
    .setTitle('交易工具')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ---------- private results kept in Script Properties ----------
// Two results are kept: the home result (#117) and the weekly report LINE received (#120). Script
// Properties need no extra scope and do not expire. A property value holds 9 KB (the store 500 KB),
// so the text is base64-encoded and split into parts under one key prefix, each stamped
// `<generation>|<parts>|<index>|`. Script Properties also hold GEMINI_API_KEY, HEADER and
// SORT_ORDER, and the costs of the questions (ask_ledger.js): only keys with the given prefix are ever written or deleted here.
// The content is the owner's private data. Nothing in this section may log it, errors included.
const KEPT_PART = 8000;

/** Keep `json` under `prefix`; false, with nothing changed, when it needs more than `maxParts`. Takes
 *  no script lock: two overlapping saves leave mixed generations, which read as no kept result. */
function keepParts_(prefix, maxParts, json) {
  const text = Utilities.base64Encode(json, Utilities.Charset.UTF_8);
  const count = Math.ceil(text.length / KEPT_PART);
  if (count > maxParts) return false;
  const gen = Utilities.getUuid();
  const parts = {};
  for (let i = 0; i < count; i++) {
    parts[prefix + i] = [gen, count, i, text.slice(i * KEPT_PART, (i + 1) * KEPT_PART)].join('|');
  }
  PropertiesService.getScriptProperties().setProperties(parts, false);
  // Parts left over from a longer result would make the new one unreadable.
  dropParts_(prefix, count);
  return true;
}

/** Delete the parts of `prefix` from index `from` on. */
function dropParts_(prefix, from) {
  const props = PropertiesService.getScriptProperties();
  props.getKeys().forEach(key => {
    if (key.indexOf(prefix) === 0 && !(Number(key.slice(prefix.length)) < from)) props.deleteProperty(key);
  });
}

/** The kept text as base64, or '' when there is none, a part is missing, or the parts are of
 *  different saves. Never throws: a page without it opens as it did before. */
function readParts_(prefix, maxParts) {
  try {
    const all = PropertiesService.getScriptProperties().getProperties();
    const keys = Object.keys(all).filter(key => key.indexOf(prefix) === 0);
    if (!keys.length || keys.length > maxParts) return '';
    let gen = null, text = '';
    for (let i = 0; i < keys.length; i++) {
      const m = /^([^|]+)\|(\d+)\|(\d+)\|([A-Za-z0-9+\/=]*)$/.exec(String(all[prefix + i] || ''));
      if (!m || Number(m[2]) !== keys.length || Number(m[3]) !== i || (gen !== null && m[1] !== gen)) return '';
      gen = m[1];
      text += m[4];
    }
    return text;
  } catch (e) {
    return '';
  }
}

// The home result: 首頁 draws the figures and pending rows of the last complete load while
// getDashboardData is still running. The page builds it (it owns the estimate and baseline rules) and
// hands it over as JSON.
const HOME_SNAP_PREFIX = 'homeSnap:';
const HOME_SNAP_VERSION = 1;
const HOME_SNAP_MAX_PARTS = 12;

/** Keep `json` as the last home result: `{ ok }`. A result that does not fit deletes the one kept
 *  before, so the page opens without it rather than with an outdated one. */
function saveHomeSnapshot(json) {
  json = String(json == null ? '' : json);
  let version = null;
  try { version = JSON.parse(json).v; } catch (e) { version = null; }
  if (version !== HOME_SNAP_VERSION) return { ok: false, reason: 'format' };
  if (keepParts_(HOME_SNAP_PREFIX, HOME_SNAP_MAX_PARTS, json)) return { ok: true };
  dropParts_(HOME_SNAP_PREFIX, 0);
  return { ok: false, reason: 'size' };
}
function readHomeSnapshot_() { return readParts_(HOME_SNAP_PREFIX, HOME_SNAP_MAX_PARTS); }

// The weekly report: ledgerKeepWeeklyReport writes it, the AI page draws it.
const WEEKLY_KEPT_PREFIX = 'weeklyReport:';
const WEEKLY_KEPT_VERSION = 1;
const WEEKLY_KEPT_MAX_PARTS = 4;
function readWeeklyReport_() { return readParts_(WEEKLY_KEPT_PREFIX, WEEKLY_KEPT_MAX_PARTS); }

/** Current Y/M/D in the configured timezone, for injecting into the page. */
function nowYMD_() {
  const now = new Date();
  return {
    year:  Number(Utilities.formatDate(now, CFG.TZ, 'yyyy')),
    month: Number(Utilities.formatDate(now, CFG.TZ, 'M')),
    day:   Number(Utilities.formatDate(now, CFG.TZ, 'd'))
  };
}

/**
 * Legacy composite identifier retained for display compatibility and pre-migration fixtures.
 *
 * MessageId alone is NOT unique: a Cathay 消費彙整通知 carries several transactions and the
 * bot stamps the SAME message id on every row it produces (measured: 389 of 1017 rows share
 * an id, 130 groups, the largest 12 rows). Locating a row by message id therefore always hit
 * the FIRST row of the group, so edits to any later row silently landed on the wrong
 * transaction — 259 rows were effectively uneditable.
 *
 * New dashboard mutations use the persistent UUID in `交易 ID`. This composite can be
 * renumbered after an edit/delete and must never be used as an authoritative row identity.
 */
function txnKey_(row, occurrence) {
  const dt = row[CFG.IDX_DATE];
  const t = dt instanceof Date ? dt.getTime() : String(dt || '');
  return [String(row[CFG.IDX_MESSAGEID] || ''), t, String(row[CFG.IDX_AMOUNT] || ''),
          String(row[CFG.IDX_LAST4] || ''), String(occurrence || 0)].join('|');
}

/**
 * Normalize a composite key as it arrives from google.script.run.
 *
 * The id is `messageId|timestamp|amount|last4|occurrence`. A single string
 * argument containing `|` can arrive as an Array (one element per segment);
 * `String(array)` then comma-joins, matching nothing and throwing 找不到.
 * updateTxn never hits this because it already passes (id, patch) — two
 * arguments. Reconstruct with `|` if we got an Array; unwrap `{id}` if the
 * page sent an object.
 */
function asTxnKey_(key) {
  if (Array.isArray(key)) return key.map(function (p) { return String(p); }).join('|');
  if (key && typeof key === 'object' && key.id != null) return asTxnKey_(key.id);
  return String(key == null ? '' : key);
}

/** Same skip getAllTxns uses: blank / unparseable dates are not transactions.
 *  findRowByKey_ must skip them too, or occurrence numbers disagree — this sheet
 *  has hundreds of trailing rows whose only content is an unchecked checkbox. */
function isDisplayedTxn_(row) {
  const raw = row[CFG.IDX_DATE];
  const dt = raw instanceof Date ? raw : new Date(raw);
  return !isNaN(dt.getTime());
}

function getRowIdColIndex_(sh) {
  const cols = sh ? sh.getLastColumn() : 0;
  if (!cols) return -1;
  return rowIdColIndexIn_(sh.getRange(1, 1, 1, cols).getValues()[0]);
}

/** getRowIdColIndex_'s rule on a header row the caller already holds. The one definition: the
 *  load paths read the header with their rows, and both must locate the column identically. */
function rowIdColIndexIn_(headers) {
  for (let i = 0; i < headers.length; i++) if (String(headers[i] || '').trim() === CFG.HDR_ROW_ID) return i;
  return -1;
}

/** Create and backfill the immutable row UUID used by every dashboard mutation. Caller holds lock. */
function ensureRowIdColIndex_(sh) {
  let idx = getRowIdColIndex_(sh);
  // Offline fixtures intentionally omit UUID support and retain the legacy composite-key path.
  if (typeof Utilities === 'undefined' || typeof Utilities.getUuid !== 'function') return -1;
  if (idx === -1) {
    idx = sh.getLastColumn();
    sh.getRange(1, idx + 1).setValue(CFG.HDR_ROW_ID);
  }
  const count = Math.max(0, sh.getLastRow() - 1);
  if (!count) return idx;
  // Only two columns decide this: the date (is the row displayed?) and the id itself. Reading
  // the full width here made every open and every edit pay for the whole sheet once more.
  const dates = sh.getRange(2, CFG.IDX_DATE + 1, count, 1).getValues();
  const current = sh.getRange(2, idx + 1, count, 1).getValues();
  const probe = [];                               // row-like array so isDisplayedTxn_ stays the one rule
  var changed=false;
  const ids = current.map((cell, i) => {
    const id=String(cell[0] || '');
    probe[CFG.IDX_DATE] = dates[i][0];
    if(id||!isDisplayedTxn_(probe)) return [id];
    changed=true; return [Utilities.getUuid()];
  });
  if(changed){ sh.getRange(2, idx + 1, count, 1).setValues(ids); SpreadsheetApp.flush(); }
  return idx;
}

/**
 * The whole Transactions sheet in ONE read, as `{ header, rows }`: `header` is row 1 and `rows`
 * start at sheet row 2, full width (every downstream index assumes that: `rowNum = i + 2`,
 * findRowByKey_'s rows, recentAck_'s `rowNum - 2`). getDataRange spans exactly getLastRow() x
 * getLastColumn(), the same rectangle the per-path reads used to ask for.
 *
 * Both load paths (getDashboardData, getTxnsBefore) read through this one helper on purpose: the
 * fingerprints hash whole rows and the column positions, so a different width or column order
 * between the two would make getTxnsBefore's loadedFp check fail on every boot.
 */
function readTxnSheet_(sh) {
  const values = sh.getDataRange().getValues();
  return { header: values[0] || [], rows: values.slice(1) };
}

/**
 * The load paths' read: readTxnSheet_ plus the `交易 ID` check ensureRowIdColIndex_ makes, done on
 * the rows already read instead of a separate pass. Caller holds the lock. Returns
 * `{ rows, mineIdx, rowIdIdx }`, with the ids written in this call already patched into `rows`.
 *
 * Same rule as ensureRowIdColIndex_: every DISPLAYED row of the whole sheet (isDisplayedTxn_), not
 * only the rows a response will carry, gets an id when it lacks one. Differences, all deliberate:
 * - Only the missing cells are written (one setValues per contiguous run), never the whole column,
 *   so an id typed into another cell meanwhile cannot be overwritten. Flushed before returning,
 *   so the write lands before the caller releases the lock.
 * - The ids are patched into `rows` AFTER the write and BEFORE the caller computes anything: the
 *   fingerprints hash the id column, and a fingerprint of the pre-backfill rows would never match
 *   the next getTxnsBefore's.
 * - A sheet without the header (one-off) goes through ensureRowIdColIndex_ itself, which creates
 *   and backfills the column, and is then read again: the first read's rows are one cell narrower.
 * - Without Utilities.getUuid (offline fixtures) nothing is written and `rowIdIdx` still comes
 *   from the header, exactly as the separate ensureRowIdColIndex_ call left it.
 * The bot, addTxn, updateTxn and the LINE delete keep calling ensureRowIdColIndex_; the dashboard's
 * own writes (updateTxns, deleteTxn without `held`) rely on this backfill and call neither.
 */
function readTxnsForLoad_(sh) {
  let read = readTxnSheet_(sh);
  let rowIdIdx = rowIdColIndexIn_(read.header);
  if (typeof Utilities !== 'undefined' && typeof Utilities.getUuid === 'function') {
    if (rowIdIdx === -1) {
      ensureRowIdColIndex_(sh);
      read = readTxnSheet_(sh);
      rowIdIdx = rowIdColIndexIn_(read.header);
    } else {
      backfillRowIds_(sh, read.rows, rowIdIdx);
    }
  }
  return { rows: read.rows, mineIdx: mineColIndexIn_(read.header), rowIdIdx: rowIdIdx };
}

/** readTxnsForLoad_'s backfill on rows already read: generate, write the missing cells, flush,
 *  then patch the in-memory rows (in that order; see there). */
function backfillRowIds_(sh, rows, rowIdIdx) {
  const fresh = [];                               // [row index, new id], ascending
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][rowIdIdx] || '') || !isDisplayedTxn_(rows[i])) continue;
    fresh.push([i, Utilities.getUuid()]);
  }
  if (!fresh.length) return;
  for (let s = 0; s < fresh.length;) {
    let e = s;
    while (e + 1 < fresh.length && fresh[e + 1][0] === fresh[e][0] + 1) e++;
    sh.getRange(fresh[s][0] + 2, rowIdIdx + 1, e - s + 1, 1)
      .setValues(fresh.slice(s, e + 1).map(function (f) { return [f[1]]; }));
    s = e + 1;
  }
  SpreadsheetApp.flush();
  fresh.forEach(function (f) { rows[f[0]][rowIdIdx] = f[1]; });
}

/**
 * Row number for an immutable `交易 ID`. The legacy composite fallback exists only before the
 * UUID column is migrated; once UUIDs exist, stale occurrence keys fail safely.
 * Returns -1 when nothing matches. `rows` is an optional read of the sheet the caller already
 * holds (row 2 onward, full width), so a caller that needs the rows too reads them once.
 */
function findRowByKey_(sh, key, rows) {
  key = asTxnKey_(key);
  if (!rows) {
    const last = sh.getLastRow();
    if (last <= 1) return -1;
    rows = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
  }
  const rowIdIdx = getRowIdColIndex_(sh);
  if (rowIdIdx !== -1) {
    for (let i = 0; i < rows.length; i++) if (String(rows[i][rowIdIdx] || '') === key) return i + 2;
    // Once immutable UUIDs exist, never reinterpret an old occurrence key: a deleted duplicate
    // can hand that string to its successor. An old open tab must fail safely and reload.
    return -1;
  }
  const parts = key.split('|');
  if (parts.length < 5) {
    for (let i = 0; i < rows.length; i++) {
      if (!isDisplayedTxn_(rows[i])) continue;
      if (String(rows[i][CFG.IDX_MESSAGEID]) === key) return i + 2;
    }
    return -1;
  }
  const seen = {};
  for (let i = 0; i < rows.length; i++) {
    if (!isDisplayedTxn_(rows[i])) continue;
    const base = txnKey_(rows[i], 0).split('|').slice(0, 4).join('|');
    const n = seen[base] = (seen[base] === undefined ? 0 : seen[base] + 1);
    if (txnKey_(rows[i], n) === key) return i + 2;
  }
  return -1;
}

/**
 * Occurrence number of `row` among the displayed rows sharing its base key, counting the rows
 * already passed through `seen`. The base key is the composite id without its occurrence.
 */
function nextOccurrence_(seen, row) {
  const base = txnKey_(row, 0).split('|').slice(0, 4).join('|');
  return seen[base] = (seen[base] === undefined ? 0 : seen[base] + 1);
}

/**
 * The one row-to-object mapping every transaction payload uses (the full list and the recent
 * edit acknowledgement), so the two can never disagree about a field.
 * `ymdt` is the row's date already formatted once in CFG.TZ as 'yyyy-M-d-HH:mm:ss', split on '-'.
 */
function txnFromRow_(row, ymdt, occurrence, mineIdx, rowIdIdx) {
  const inout = String(row[CFG.IDX_INOUT] || '').trim();
  const type = inout === '轉帳' ? '轉帳' : (inout === '收入' ? '收入' : '支出');
  const isTransfer = type === '轉帳';
  // A transfer is money moved between the user's own accounts — identified
  // ONLY by the 收支別 (J) column reading '轉帳', never by the merchant
  // category. Anything else transferred out still counts as normal spend.
  return {
    y: Number(ymdt[0]),
    m: Number(ymdt[1]),
    d: Number(ymdt[2]),
    // Preformatted 'HH:mm' rather than a timestamp: the page holds no timezone knowledge
    // (its only clock is NOW, injected by doGet as already-localised numbers), and
    // lexicographic order on 'HH:mm' IS chronological order with '' sorting first — which
    // is exactly where a row with no known time belongs. See rowHM_ for what "no time" means.
    hm: hmFromHms_(ymdt[3]),
    type: type,
    // Expense `amount` is MY CONSUMPTION, already netted of anything fronted for other
    // people. A transfer has no personal-consumption meaning, so it always keeps the raw
    // amount and ignores any stale value in that column. Normalising here rather than in the
    // page is deliberate: every one of the dashboard's dozen aggregation sites sums t.amount.
    // `charged` keeps the real card amount for display; `mine` is the raw cell so the
    // editor knows whether the row is split at all (null ⇒ not split).
    amount: isTransfer ? (Number(row[CFG.IDX_AMOUNT]) || 0) : rowMine_(row, mineIdx),
    charged: Number(row[CFG.IDX_AMOUNT]) || 0,
    mine: (isTransfer || mineIdx === -1 || row[mineIdx] === '' || row[mineIdx] === null || row[mineIdx] === undefined)
      ? null : (isNaN(Number(row[mineIdx])) ? null : Number(row[mineIdx])),
    cat: rowCategory_(row) || '未分類',
    merchant: String(row[CFG.IDX_MERCHANT] || ''),
    bank: String(row[CFG.IDX_BANK] || ''),
    last4: String(row[CFG.IDX_LAST4] || ''),
    link: String(row[CFG.IDX_LINK] || ''),
    // `id` remains the legacy composite for display/tests; `rowId` is the mutation identity.
    id: txnKey_(row, occurrence),
    rowId: rowIdIdx === -1 ? '' : String(row[rowIdIdx] || ''),
    posted: row[CFG.IDX_POSTED] === true
  };
}

/** A displayed row's date formatted once in CFG.TZ, split into [y, M, d, 'HH:mm:ss'].
 *  One formatDate per row: four separate calls per row were ~22k Java-bridge round trips per
 *  open at 5.5k rows. */
function rowYmdt_(dt) {
  return Utilities.formatDate(dt, CFG.TZ, 'yyyy-M-d-HH:mm:ss').split('-');
}

/**
 * rowYmdt_ for many rows at once, without a formatDate bridge call per row (~0.85 ms each, measured
 * 3.6 s for one getTxnsBefore). Returns `fmt(dt)` yielding exactly rowYmdt_(dt): [y, M, d] unpadded
 * and 'HH:mm:ss' zero-padded, so hmFromHms_'s '00:00:00' rule sees the same text.
 *
 * Arithmetic is used only where it is provably the same answer: CFG.TZ is Asia/Taipei, which has
 * kept a fixed offset since its last daylight-saving period ended in 1979, and the instant is on
 * or after 1980-01-01. The offset is not hard-coded: it is derived ONCE per call from formatDate at
 * `now` and at the earliest such row (the existing pattern parsed against UTC fields), and used
 * only when the two agree. Anything else — another CFG.TZ, an earlier instant, a disagreement, a
 * reply that does not parse — takes formatDate per row, exactly as before. Checking only the
 * min/max of the rows would not do for an arbitrary zone (a daylight-saving stretch in between has
 * the same offset at both ends); here the two calls only confirm the runtime agrees with the
 * history the 1980 bound relies on.
 *
 * A text date has already gone through `new Date(raw)` (script timezone) by the time it gets here,
 * like every caller did before; this only replaces the formatting of the resulting instant.
 */
function ymdtFormatter_(rows, now) {
  const FROM = Date.UTC(1980, 0, 1);
  let off = NaN;
  if (CFG.TZ === 'Asia/Taipei') {
    let earliest = Infinity;
    for (let i = 0; i < rows.length; i++) {
      const raw = rows[i][CFG.IDX_DATE];
      const t = (raw instanceof Date ? raw : new Date(raw)).getTime();
      if (t >= FROM && t < earliest) earliest = t;  // NaN fails both
    }
    if (earliest !== Infinity) {
      const atNow = tzOffsetAt_(now.getTime());
      if (atNow === tzOffsetAt_(earliest)) off = atNow;
    }
  }
  return function (dt) {
    const t = dt.getTime();
    if (isNaN(off) || !(t >= FROM)) return rowYmdt_(dt);
    const u = new Date(t + off);
    const two = function (n) { return n < 10 ? '0' + n : String(n); };
    return [String(u.getUTCFullYear()), String(u.getUTCMonth() + 1), String(u.getUTCDate()),
      two(u.getUTCHours()) + ':' + two(u.getUTCMinutes()) + ':' + two(u.getUTCSeconds())];
  };
}

/** CFG.TZ's offset from UTC at instant `t`, in ms, read from formatDate's 'yyyy-M-d-HH:mm:ss'
 *  (formatDate drops milliseconds, so they are dropped from `t` too). NaN when it does not parse. */
function tzOffsetAt_(t) {
  const p = Utilities.formatDate(new Date(t), CFG.TZ, 'yyyy-M-d-HH:mm:ss').split('-');
  const hms = String(p[3] || '').split(':');
  const local = Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]), Number(hms[0]), Number(hms[1]), Number(hms[2]));
  return local - Math.floor(t / 1000) * 1000;
}

/** Flat array of ALL transactions for the client-side dashboard.
 *  Fat-frontend: NO aggregation here — the v5 page does all of it. */
function getAllTxns() {
  const sh = getSpreadsheet_().getSheetByName(CFG.DATA_SHEET);
  if (!sh || sh.getLastRow() <= 1) return [];
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
  const mineIdx = getMineColIndex_(sh);          // -1 if no 我的消費 header
  const rowIdIdx = getRowIdColIndex_(sh);         // -1 only for legacy/offline fixtures
  return txnsFromRows_(rows, mineIdx, rowIdIdx);
}

/** getAllTxns' list from rows already read (row 2 onward, full width), in sheet order.
 *  `fmt(dt, i)` gives row i's rowYmdt_ parts (default: a ymdtFormatter_ over these rows). */
function txnsFromRows_(rows, mineIdx, rowIdIdx, fmt) {
  fmt = fmt || ymdtFormatter_(rows, new Date());
  const out = [];
  const seenKey = {};
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const raw = row[CFG.IDX_DATE];
    const dt = raw instanceof Date ? raw : new Date(raw);
    if (isNaN(dt.getTime())) continue;           // skip blank / unparseable rows
    out.push(txnFromRow_(row, fmt(dt, i), nextOccurrence_(seenKey, row), mineIdx, rowIdIdx));
  }
  return out;
}

/** The whole list plus the fingerprint of its rows older than the edit window (see
 *  olderFingerprint_), from ONE read. Every response that hands the page a whole list carries
 *  both, so the page always knows which older rows its next incremental ack may keep. */
function txnSnapshot_(sh, now) {
  if (!sh || sh.getLastRow() <= 1) return { txns: [], olderFp: null };
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
  return snapshotOfRows_(rows, getMineColIndex_(sh), getRowIdColIndex_(sh), now);
}

/** txnSnapshot_ from rows already read (row 2 onward, full width). `fmt` as in txnsFromRows_. */
function snapshotOfRows_(rows, mineIdx, rowIdIdx, now, fmt) {
  fmt = fmt || ymdtFormatter_(rows, now);
  const since = recentSince_(now);
  return {
    txns: txnsFromRows_(rows, mineIdx, rowIdIdx, fmt),
    olderFp: olderFingerprint_(rows, rowDays_(rows, since, fmt), since, mineIdx, rowIdIdx)
  };
}

/** First day of the recent edit-acknowledgement window: today minus 14 days in CFG.TZ, as
 *  {y, m, d}. 14 days covers the dynamic refresh with room to spare: the bot only appends
 *  transactions from its 7-day Gmail scan and dates them by authorization time, filtering out
 *  anything dated outside those 7 days, so every row it appended is inside the window. */
function recentSince_(now) {
  const DAYS = 14;
  const p = Utilities.formatDate(now, CFG.TZ, 'yyyy-M-d').split('-');
  // Calendar arithmetic only: the CFG.TZ date is already decided, so UTC carries no zone here.
  const s = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) - DAYS));
  return { y: s.getUTCFullYear(), m: s.getUTCMonth() + 1, d: s.getUTCDate() };
}

/**
 * Which side of the window starting at `since` (CFG.TZ day) each row falls on: null for a row
 * that is not displayed (the same skip as getAllTxns), false for a row dated before `since`, and
 * the row's rowYmdt_ parts for a row inside the window.
 *
 * Rows clearly older than the window skip the formatDate bridge call entirely. UTC midnight of
 * `since` minus two days precedes CFG.TZ midnight of `since` in every timezone (offsets stay
 * within -12h..+14h); rows past that bound get the exact CFG.TZ day test.
 */
function rowDays_(rows, since, fmt) {
  fmt = fmt || ymdtFormatter_(rows, new Date());
  const sinceKey = since.y * 10000 + since.m * 100 + since.d;
  const coarseMs = Date.UTC(since.y, since.m - 1, since.d) - 2 * 86400000;
  return rows.map(function (row, i) {
    const raw = row[CFG.IDX_DATE];
    const dt = raw instanceof Date ? raw : new Date(raw);
    if (isNaN(dt.getTime())) return null;
    if (dt.getTime() < coarseMs) return false;
    return ymdtOnSide_(fmt(dt, i), sinceKey);
  });
}

/** rowDays_'s exact test on parts already formatted: the parts when on or after `sinceKey`
 *  (y*10000 + m*100 + d), false before it. */
function ymdtOnSide_(ymdt, sinceKey) {
  return Number(ymdt[0]) * 10000 + Number(ymdt[1]) * 100 + Number(ymdt[2]) >= sinceKey ? ymdt : false;
}

/** rowDays_ from every row's parts computed once (null for a row that is not displayed), for a
 *  caller that needs several boundaries over the same rows. Same answers as rowDays_: its coarse
 *  bound only skips rows the exact test would also call older. */
function daysFromYmdts_(ymdts, since) {
  const sinceKey = since.y * 10000 + since.m * 100 + since.d;
  return ymdts.map(function (ymdt) { return ymdt === null ? null : ymdtOnSide_(ymdt, sinceKey); });
}

/**
 * Fingerprint of the displayed rows dated before `since`: the part of the list an incremental
 * acknowledgement does NOT resend, so the page can prove its copy of it is still the sheet's.
 *
 * It covers everything a full reload derives from those rows: every cell of every older row in
 * sheet order (so an edit, add, delete or reorder among them changes it), the 我的消費 and
 * 交易 ID column positions (they decide `amount`, `mine` and `rowId` without any row changing),
 * and `since` itself. `since` is load-bearing: once the window moves forward a day, rows the page
 * last received INSIDE the window count as older without a fingerprint ever having covered them,
 * so yesterday's fingerprint must never match today's. Whole rows rather than the displayed
 * fields on purpose: a cell no field reads costs at most one needless full list, while a missed
 * field would be a silently stale screen.
 *
 * cyrb53 (two 32-bit multiply lanes, 53 bits out) in plain JS rather than Utilities.computeDigest:
 * no bridge call and no byte-array conversion over ~5.5k rows, and the offline tests compute the
 * very same value. It detects change; it is not a security boundary, and a false match would need
 * a collision that also coincides with a real change.
 */
function olderFingerprint_(rows, days, since, mineIdx, rowIdIdx) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  function feed(s) {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
  }
  feed([since.y, since.m, since.d, mineIdx, rowIdIdx].join('|'));
  for (let i = 0; i < rows.length; i++) {
    if (days[i] === false) feed('\u001e' + rows[i].map(fingerprintCell_).join('\u001f'));
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return String(4294967296 * (2097151 & h2) + (h1 >>> 0));
}

/** A cell as the fingerprint sees it: typed, and a Date by its instant rather than its
 *  zone-dependent text, so `1` vs `'1'` and a re-entered date both count as changes. */
function fingerprintCell_(v) {
  if (v instanceof Date) return 'd' + v.getTime();
  return (typeof v).charAt(0) + String(v);
}

/**
 * The incremental edit acknowledgement. Caller holds the lock and has flushed. `rows` is
 * updateTxn's one PRE-write read of the sheet (row 2 onward, full width), `rowNum` the edited
 * row, `clientFp` the olderFp of the list the page last adopted.
 *
 *   fingerprint matches → { ok, recent: { since, txns, olderBefore }, changed, olderFp }
 *   anything else       → { ok, txns, olderFp }, the whole list
 * (also the whole list when an older edit renumbers its siblings; see renumbersOlderSiblings_)
 *
 * The recent shape carries every displayed row dated on or after `since` (in CFG.TZ), plus the
 * edited row whatever its date. The page keeps its own copy of every older row, which is right
 * only while nothing else has changed them since its last list: another tab or device, a direct
 * sheet edit, or a manual add from this very page dated before the window (addTxn adopts no list,
 * so it never advances the page's fingerprint). So the page's fingerprint is compared with the
 * PRE-write sheet: this edit's own change can never cause a mismatch, any other change since the
 * page's last list always does, and a mismatch sends the whole list — a reload's result either
 * way. A tab that predates `clientFp` sends none and simply gets the whole list. `olderFp` is
 * the fingerprint of the older rows as they now stand, i.e. of exactly the list the page will
 * hold once it has merged this response.
 *
 * Building the response from the pre-write read with the edited row read back is exact, and it
 * saves a second full read: updateTxn writes only that one row and never its date (so no row
 * changes sides), and the bot appends under the same script lock. The exception is an edit that
 * created the 我的消費 column, which widens every row; that one-off re-reads the whole sheet.
 *
 * `olderBefore[i]` is how many displayed rows dated BEFORE `since` precede `txns[i]` in the
 * sheet. With it the page splices the window back exactly where the full list has it, whatever
 * the sheet's order (the bot's SORT_ORDER may be ASC, DESC or NONE, and a hand-typed text date
 * sorts after every real date) — instead of assuming the window is a suffix.
 *
 * Composite `id`s equal the full list's without numbering the whole sheet. The base key that
 * `occurrence` counts within (txnKey_ minus its last segment) INCLUDES the raw date cell — the
 * exact timestamp for a Date, the raw text otherwise — so every row sharing a base key has the
 * identical date and therefore falls on the same CFG.TZ day. A window made of whole days thus
 * holds either all of a base key's rows or none of them, in sheet order, and numbering only the
 * window rows reproduces the full list's numbers. The edited row outside the window is numbered
 * the same way, among the rows sharing its base key; when the edit moved it into or out of a
 * group, the rows it renumbered go back with the whole list instead.
 *
 * A sheet without the `交易 ID` column (offline fixtures only; updateTxn backfills it in
 * production) cannot locate the edited row by identity, so it gets the full list instead, in the
 * `txns` shape the page already adopts.
 */
function recentAck_(sh, rows, rowNum, clientFp, now) {
  const rowIdIdx = getRowIdColIndex_(sh);
  if (rowIdIdx === -1) return { ok: true, txns: getAllTxns() };
  const width = rows[0].length;
  if (sh.getLastColumn() !== width) return Object.assign({ ok: true }, txnSnapshot_(sh, now));
  const mineIdx = getMineColIndex_(sh);
  const since = recentSince_(now);
  const fmt = ymdtFormatter_(rows, now);
  const days = rowDays_(rows, since, fmt);
  const preFp = olderFingerprint_(rows, days, since, mineIdx, rowIdIdx);
  const editedIdx = rowNum - 2;
  const before = rows[editedIdx];
  rows[editedIdx] = sh.getRange(rowNum, 1, 1, width).getValues()[0];
  // A window row is not part of the fingerprint, so only an older edited row changes it.
  const olderFp = days[editedIdx] === false ? olderFingerprint_(rows, days, since, mineIdx, rowIdIdx) : preFp;
  if (clientFp == null || String(clientFp) !== preFp || renumbersOlderSiblings_(rows, days, editedIdx, before)) {
    return { ok: true, txns: txnsFromRows_(rows, mineIdx, rowIdIdx, fmt), olderFp: olderFp };
  }
  const win = recentWindow_(rows, days, mineIdx, rowIdIdx);
  const at = win.rowIdx.indexOf(editedIdx);
  let changed = at === -1 ? null : win.txns[at];
  if (days[editedIdx] === false) {
    // Older than the window: number it among the earlier rows sharing its base key, all of
    // which carry its exact date (see above).
    const row = rows[editedIdx];
    const raw = row[CFG.IDX_DATE];
    const seen = {};
    for (let i = 0; i < editedIdx; i++) if (days[i] !== null) nextOccurrence_(seen, rows[i]);
    changed = txnFromRow_(row, fmt(raw instanceof Date ? raw : new Date(raw)),
      nextOccurrence_(seen, row), mineIdx, rowIdIdx);
  }
  return { ok: true, recent: { since: since, txns: win.txns, olderBefore: win.olderBefore }, changed: changed, olderFp: olderFp };
}

/**
 * The recent shape's rows, the one implementation recentAck_ and getRecentTxns share: every
 * displayed row inside the window (`days[i]` holds its rowYmdt_ parts) as a transaction object,
 * numbered among the window rows only (see recentAck_ for why that reproduces the full list's
 * composite ids), with `olderBefore[k]` = how many displayed rows dated before the window precede
 * window row k in the sheet, and `rowIdx[k]` = its index in `rows`.
 */
function recentWindow_(rows, days, mineIdx, rowIdIdx) {
  const txns = [];
  const olderBefore = [];
  const rowIdx = [];
  const seenKey = {};
  let older = 0;
  for (let i = 0; i < rows.length; i++) {
    if (days[i] === null) continue;              // same skip as getAllTxns
    if (days[i] === false) { older++; continue; }
    txns.push(txnFromRow_(rows[i], days[i], nextOccurrence_(seenKey, rows[i]), mineIdx, rowIdIdx));
    olderBefore.push(older);
    rowIdx.push(i);
  }
  return { txns: txns, olderBefore: olderBefore, rowIdx: rowIdx };
}

/**
 * The dashboard's read-only refresh, issued once its write queue has drained (nothing queued,
 * nothing in flight). This is what keeps ticking 已記帳 the page's de facto refresh now that a
 * write's response carries no list: rows the Gmail bot appended since the page loaded arrive
 * here. `olderFp` is the fingerprint the page holds for its rows older than the window (see
 * olderFingerprint_):
 *
 *   it matches the sheet  → { ok, recent: { since, txns, olderBefore }, olderFp }
 *   anything else         → { ok, txns, olderFp }, the whole list (also when the page sends none)
 *
 * The recent shape is recentAck_'s without an edited row, built by the same pieces
 * (recentWindow_), and the page merges it exactly as it merged an edit acknowledgement (ackTxns).
 *
 * Returned as a JSON STRING, like getDashboardData: a whole list crosses google.script.run much
 * faster as one string. Nothing in it is a Date.
 *
 * Read-only on purpose: no backfillRowIds_, no ensureRowIdColIndex_, no flush, and no script
 * lock. Whether a read may be adopted is decided on the page (only a read that went out with
 * nothing in flight and was not superseded by a later mutation), and taking the lock would make
 * a tick issued during the read wait behind it on the server. Without the lock the read can
 * observe a bot import mid-append; a partial window corrects itself on the next refresh, and the
 * older fingerprint does not cover window rows.
 */
function getRecentTxns(olderFp) {
  const sh = getSpreadsheet_().getSheetByName(CFG.DATA_SHEET);
  if (!sh) throw new Error('找不到 Transactions 工作表');
  const read = readTxnSheet_(sh);
  const rows = read.rows;
  const mineIdx = mineColIndexIn_(read.header);
  const rowIdIdx = rowIdColIndexIn_(read.header);
  const now = new Date();
  const since = recentSince_(now);
  const fmt = ymdtFormatter_(rows, now);
  const days = rowDays_(rows, since, fmt);
  const fp = olderFingerprint_(rows, days, since, mineIdx, rowIdIdx);
  if (olderFp == null || String(olderFp) !== fp) {
    return JSON.stringify({ ok: true, txns: txnsFromRows_(rows, mineIdx, rowIdIdx, fmt), olderFp: fp });
  }
  const win = recentWindow_(rows, days, mineIdx, rowIdIdx);
  return JSON.stringify({ ok: true, recent: { since: since, txns: win.txns, olderBefore: win.olderBefore }, olderFp: fp });
}

/**
 * True when an edit to a row older than the window changes the composite ids of OTHER older rows,
 * which the recent shape does not carry. 金額 is part of the base key, so an amount edit moves the
 * row out of its same-day duplicate group (its later siblings shift down: |1 → |0) or into
 * another one (the rows after it shift up). An occurrence counts only EARLIER rows, so exactly the
 * displayed rows AFTER the edited one that share its old or new base key are renumbered; rows
 * before it, and the edited row itself (numbered in `changed`), are not. recentAck_ then sends
 * the whole list, which renumbers exactly as a reload does. Duplicate groups are rare, and the
 * last member of a group leaving it renumbers nothing, so this costs little.
 */
function renumbersOlderSiblings_(rows, days, editedIdx, before) {
  if (days[editedIdx] !== false) return false;   // window rows are renumbered with the window
  function base(row) { return txnKey_(row, 0).split('|').slice(0, 4).join('|'); }
  const oldBase = base(before);
  const newBase = base(rows[editedIdx]);
  if (oldBase === newBase) return false;
  for (let i = editedIdx + 1; i < rows.length; i++) {
    if (days[i] === null) continue;
    const b = base(rows[i]);
    if (b === oldBase || b === newBase) return true;
  }
  return false;
}

/** Initial dashboard payload. Account settings travel with the transaction snapshot so
 *  the add dialog never has to race a second request during boot.
 *
 *  Without `opts` (or without a usable `opts.sinceMonths`) this is the whole list exactly as
 *  before: `{ txns, olderFp, accounts }`.
 *
 *  With `opts.sinceMonths` = N it is the page's fast first paint: only the displayed rows dated on
 *  or after the first day of the month N-1 months before the current one (CFG.TZ), as
 *  `{ txns, complete: false, before: {y, m}, loadedFp, accounts }`. `before` is that first loaded
 *  month: every row dated before it is still missing, and getTxnsBefore(before.y, before.m,
 *  loadedFp) fetches it. `loadedFp` fingerprints the rows that WERE sent (see loadedFingerprint_),
 *  so the later call can prove the page's copy is still the sheet's. No `olderFp` comes with a
 *  partial list on purpose: an edit acknowledgement may keep the page's older rows only when the
 *  page holds ALL of them, so until the history is complete the page sends no fingerprint and
 *  every edit gets the whole list back (which completes the history too). When nothing is dated
 *  before `before`, the partial list IS the whole list: it comes back in the whole-list shape
 *  with `complete: true` and its `olderFp`.
 *
 *  The payload is returned as a JSON STRING, which the page parses: google.script.run is slow at
 *  serializing large nested objects, and a string crosses it as one value. Nothing in it is a Date
 *  (dates are y/m/d/hm numbers and strings), so the parsed object is the object itself.
 *
 *  One read of the sheet (readTxnsForLoad_), which also backfills missing `交易 ID`s; the
 *  spreadsheet is opened once and META read from the same handle. */
function getDashboardData(opts) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15 * 1000);
  try {
    const ss = getSpreadsheet_();
    const sh = ss.getSheetByName(CFG.DATA_SHEET);
    const read = sh ? readTxnsForLoad_(sh) : null;
    const months = opts ? Number(opts.sinceMonths) : NaN;
    // The project categories and the baseline choice (META H:J) ride in the same payload, read
    // from the same handle, before `categories`. Offline fixtures that lift this function without
    // the reader get the no-settings answer, as a sheet without the headers does.
    const settings = (typeof readMetaSettings_ === 'function')
      ? readMetaSettings_(ss)
      : { projects: [], baseline: { mode: 'median', amount: null } };
    // The dismissed subscription keys (META 訂閱忽略) ride right in front of `projects`. A fixture
    // that lifts this function without the reader gets the payload without the key, exactly as
    // before it existed; the deployed project always has the reader, so the page always gets it.
    const ignores = (typeof readSubscriptionIgnores_ === 'function')
      ? { subscriptionIgnores: readSubscriptionIgnores_(ss) } : {};
    if (!(months >= 1) || Math.floor(months) !== months) {
      const snap = (read && read.rows.length)
        ? snapshotOfRows_(read.rows, read.mineIdx, read.rowIdIdx, new Date())
        : { txns: [], olderFp: null };
      // `categories` stays the LAST key, after `subscriptionIgnores`, `projects` and `baseline`: the
      // load-parity test strips those and compares the rest.
      return JSON.stringify(Object.assign({ txns: snap.txns, olderFp: snap.olderFp, accounts: getAccountSources_(ss) }, ignores,
        { projects: settings.projects, baseline: settings.baseline, categories: getCategories_(ss) }));
    }
    return JSON.stringify(Object.assign(recentSnapshot_(read, months, new Date()), { accounts: getAccountSources_(ss) }, ignores,
      { projects: settings.projects, baseline: settings.baseline, categories: getCategories_(ss) }));
  } finally {
    lock.releaseLock();
  }
}

/** First month of a recent load of `months` months ending with the current one, in CFG.TZ, as
 *  {y, m}: 13 months in October 2026 starts at October 2025. */
function monthsBackStart_(now, months) {
  const p = Utilities.formatDate(now, CFG.TZ, 'yyyy-M').split('-');
  // Calendar arithmetic only, as in recentSince_: the CFG.TZ month is already decided.
  const s = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1 - (months - 1), 1));
  return { y: s.getUTCFullYear(), m: s.getUTCMonth() + 1 };
}

/** getDashboardData's partial list (see there), from its one read (readTxnsForLoad_; null when
 *  there is no sheet). */
function recentSnapshot_(read, months, now) {
  if (!read || !read.rows.length) return { txns: [], olderFp: null, complete: true };
  const rows = read.rows;
  const mineIdx = read.mineIdx;
  const rowIdIdx = read.rowIdIdx;
  const fmt = ymdtFormatter_(rows, now);
  const from = monthsBackStart_(now, months);
  const days = rowDays_(rows, { y: from.y, m: from.m, d: 1 }, fmt);
  if (days.indexOf(false) === -1) return Object.assign(snapshotOfRows_(rows, mineIdx, rowIdIdx, now, fmt), { complete: true });
  return {
    txns: txnsOnSide_(rows, days, true, mineIdx, rowIdIdx),
    complete: false,
    before: from,
    loadedFp: loadedFingerprint_(rows, days, from, mineIdx, rowIdIdx)
  };
}

/**
 * The getAllTxns objects of the displayed rows on one side of a month boundary, in sheet order:
 * `days` is rowDays_ for the first day of that month, `recent` picks the rows on or after it
 * (true) or before it (false).
 *
 * Composite `id`s equal the full list's although each side is numbered on its own. The base key
 * an occurrence counts within includes the raw date cell (see recentAck_), so every row sharing a
 * base key falls on the same CFG.TZ day, hence in the same month: a month boundary never splits a
 * duplicate group, and numbering one side alone reproduces the full list's numbers.
 *
 * The recent side's parts are in `days`; the older side's come from `fmt(dt, i)` (as in
 * txnsFromRows_), which the caller passes so each row is formatted once per call.
 */
function txnsOnSide_(rows, days, recent, mineIdx, rowIdIdx, fmt) {
  const out = [];
  const seenKey = {};
  for (let i = 0; i < rows.length; i++) {
    if (days[i] === null || (days[i] !== false) !== recent) continue;
    const raw = rows[i][CFG.IDX_DATE];
    const ymdt = recent ? days[i] : (fmt || rowYmdt_)(raw instanceof Date ? raw : new Date(raw), i);
    out.push(txnFromRow_(rows[i], ymdt, nextOccurrence_(seenKey, rows[i]), mineIdx, rowIdIdx));
  }
  return out;
}

/**
 * Fingerprint of the rows a partial list sends: every displayed row dated on or after `from`
 * (whole rows, in sheet order, window rows included), plus the column positions and `from`. The
 * same hash as olderFingerprint_ over the other side of the boundary. getTxnsBefore compares it
 * with the sheet: a match proves the page holds exactly the sheet's recent rows, in the sheet's
 * order, which is what lets it splice the older rows in by position and hand out an `olderFp`
 * covering rows it did not itself send. Any change since (an edit elsewhere, a bot row, a split
 * or 已記帳 written by this page without a list coming back) breaks the match.
 */
function loadedFingerprint_(rows, days, from, mineIdx, rowIdIdx) {
  return olderFingerprint_(rows, days.map(function (d) { return d ? false : null; }),
    { y: from.y, m: from.m, d: 1 }, mineIdx, rowIdIdx);
}

/**
 * The rest of a partial boot: the displayed rows dated before month `m` of year `y` (CFG.TZ),
 * the `before` getDashboardData sent. `loadedFp` is the loadedFp that came with it.
 *
 *   page's recent rows still match → { ok, older, loadedBefore, olderFp }
 *   anything else                  → { ok, txns, olderFp }, the whole list
 *
 * `older` are getAllTxns objects in sheet order, numbered as the full list numbers them (see
 * txnsOnSide_). `loadedBefore[i]` is how many displayed rows dated on or after the boundary
 * precede `older[i]` in the sheet, so the page splices each one in exactly where the full list
 * has it — in front of everything under the bot's ASC sort, after everything under DESC, and
 * wherever a hand-typed text date or an unsorted sheet puts it. Those counts describe the page's
 * rows only while the page's rows are the sheet's, which is what the `loadedFp` match proves; on a
 * mismatch the whole list is the exact answer instead, and it completes the history all the same.
 * `olderFp` is the fingerprint of every row older than the edit window as the sheet now stands
 * (olderFingerprint_), i.e. of the rows the page holds once it has merged this response: its
 * recent rows by the match, the rest from this very read.
 *
 * Returned as a JSON string, like getDashboardData (see there). The same one read, through the same
 * helper, so both calls see the same width and column order. Each row's date is formatted once and
 * both boundaries (the month and the edit window) are decided from those parts.
 */
function getTxnsBefore(y, m, loadedFp) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15 * 1000);
  try {
    const sh = getSpreadsheet_().getSheetByName(CFG.DATA_SHEET);
    const read = sh ? readTxnsForLoad_(sh) : null;
    if (!read || !read.rows.length) return JSON.stringify({ ok: true, txns: [], olderFp: null });
    const from = { y: Number(y), m: Number(m) };
    if (!(from.y > 0) || !(from.m >= 1 && from.m <= 12)) throw new Error('月份不合法: ' + y + '-' + m);
    const now = new Date();
    const rows = read.rows;
    const mineIdx = read.mineIdx;
    const rowIdIdx = read.rowIdIdx;
    const fmt = ymdtFormatter_(rows, now);
    const ymdts = rows.map(function (row, i) {
      const raw = row[CFG.IDX_DATE];
      const dt = raw instanceof Date ? raw : new Date(raw);
      return isNaN(dt.getTime()) ? null : fmt(dt, i);
    });
    const once = function (dt, i) { return ymdts[i]; };
    const days = daysFromYmdts_(ymdts, { y: from.y, m: from.m, d: 1 });
    const since = recentSince_(now);
    const olderFp = olderFingerprint_(rows, daysFromYmdts_(ymdts, since), since, mineIdx, rowIdIdx);
    if (loadedFp == null || String(loadedFp) !== loadedFingerprint_(rows, days, from, mineIdx, rowIdIdx)) {
      return JSON.stringify({ ok: true, txns: txnsFromRows_(rows, mineIdx, rowIdIdx, once), olderFp: olderFp });
    }
    const loadedBefore = [];
    let loaded = 0;
    for (let i = 0; i < rows.length; i++) {
      if (days[i] === null) continue;
      if (days[i] === false) loadedBefore.push(loaded); else loaded++;
    }
    return JSON.stringify({ ok: true, older: txnsOnSide_(rows, days, false, mineIdx, rowIdIdx, once), loadedBefore: loadedBefore, olderFp: olderFp });
  } finally {
    lock.releaseLock();
  }
}

/** Read configured account/source names from META!G, preserving the owner's order.
 *  `ss` is the spreadsheet the caller already opened (opened here when omitted); the header and
 *  the names come from one read of the column. */
function getAccountSources_(ss) {
  const sh = (ss || getSpreadsheet_()).getSheetByName(CFG.META_SHEET);
  if (!sh || sh.getLastColumn() < CFG.META_ACCOUNT_COL) return [];
  const last = sh.getLastRow();
  if (last <= 1) return [];
  const column = sh.getRange(1, CFG.META_ACCOUNT_COL, last, 1).getValues();
  const header = String(column[0][0] || '').trim();
  if (header !== CFG.META_ACCOUNT_HEADER) return [];
  const values = column.slice(1);
  const seen = {};
  const out = [];
  values.forEach(function (row) {
    const name = String(row[0] || '').trim();
    const key = name.toLocaleLowerCase();
    if (name && !seen[key]) { seen[key] = true; out.push(name); }
  });
  return out;
}

/** Add one source to META without creating a fake transaction. Returns the full configured
 *  list so the client can adopt the authoritative spelling and order immediately. */
function addAccountSource(name) {
  name = String(name || '').trim();
  if (!name) throw new Error('請輸入帳戶名稱');
  if (name.length > 50) throw new Error('帳戶名稱不可超過 50 字');

  const lock = LockService.getScriptLock();
  lock.waitLock(15 * 1000);
  try {
    const sh = getSpreadsheet_().getSheetByName(CFG.META_SHEET);
    if (!sh) throw new Error('找不到 META 工作表');

    const col = CFG.META_ACCOUNT_COL;
    const existingHeader = String(sh.getRange(1, col).getValue() || '').trim();
    if (existingHeader && existingHeader !== CFG.META_ACCOUNT_HEADER) {
      throw new Error('META!G 已有其他設定，無法建立帳戶清單');
    }
    if (!existingHeader) sh.getRange(1, col).setValue(CFG.META_ACCOUNT_HEADER);

    const last = Math.max(sh.getLastRow(), 1);
    const values = last > 1 ? sh.getRange(2, col, last - 1, 1).getValues() : [];
    const wanted = name.toLocaleLowerCase();
    let lastAccountRow = 1;
    for (let i = 0; i < values.length; i++) {
      const current = String(values[i][0] || '').trim();
      if (current) lastAccountRow = i + 2;
      if (current.toLocaleLowerCase() === wanted) return getAccountSources_();
    }
    sh.getRange(lastAccountRow + 1, col).setValue(name);
    SpreadsheetApp.flush();
    return getAccountSources_();
  } finally {
    lock.releaseLock();
  }
}

/** Read the configured category names from META!D in the owner's row order: trimmed, blanks
 *  skipped, duplicates removed case-insensitively. `ss` is the spreadsheet the caller already
 *  opened (opened here when omitted). [] when META or the 種類清單 header is missing. */
function getCategories_(ss) {
  const sh = (ss || getSpreadsheet_()).getSheetByName(CFG.META_SHEET);
  if (!sh || sh.getLastColumn() < CFG.META_CATEGORY_COL) return [];
  const last = sh.getLastRow();
  if (last <= 1) return [];
  const column = sh.getRange(1, CFG.META_CATEGORY_COL, last, 1).getValues();
  const header = String(column[0][0] || '').trim();
  if (header !== CFG.META_CATEGORY_HEADER) return [];
  const seen = {};
  const out = [];
  column.slice(1).forEach(function (row) {
    const name = String(row[0] || '').trim();
    const key = name.toLocaleLowerCase();
    if (name && !seen[key]) { seen[key] = true; out.push(name); }
  });
  return out;
}

/** Row number of the last non-blank META!D cell (1 when only the header, or nothing, is there).
 *  sh.getLastRow() is the end of A:B, not of D, so D is scanned. */
function lastCategoryRow_(sh) {
  const last = sh.getLastRow();
  if (last <= 1) return 1;
  const values = sh.getRange(2, CFG.META_CATEGORY_COL, last - 1, 1).getValues();
  for (let i = values.length - 1; i >= 0; i--) {
    if (String(values[i][0] || '').trim()) return i + 2;
  }
  return 1;
}

/** Append one category to META!D after the last non-blank D cell. A case-insensitive duplicate
 *  writes nothing. Returns the full configured list so the client adopts the server's spelling.
 *  Note: the bot reads META!D, so a category added here is a valid bot target immediately. */
function addCategory(name) {
  name = String(name || '').trim();
  if (!name) throw new Error('請輸入類別名稱');
  if (name.length > 20) throw new Error('類別名稱不可超過 20 字');

  const lock = LockService.getScriptLock();
  lock.waitLock(15 * 1000);
  try {
    const sh = getSpreadsheet_().getSheetByName(CFG.META_SHEET);
    if (!sh) throw new Error('找不到 META 工作表');

    const col = CFG.META_CATEGORY_COL;
    const existingHeader = String(sh.getRange(1, col).getValue() || '').trim();
    if (existingHeader && existingHeader !== CFG.META_CATEGORY_HEADER) {
      throw new Error('META!D 已有其他設定，無法建立種類清單');
    }
    if (!existingHeader) sh.getRange(1, col).setValue(CFG.META_CATEGORY_HEADER);

    const last = Math.max(sh.getLastRow(), 1);
    const values = last > 1 ? sh.getRange(2, col, last - 1, 1).getValues() : [];
    const wanted = name.toLocaleLowerCase();
    let lastRow = 1;
    for (let i = 0; i < values.length; i++) {
      const current = String(values[i][0] || '').trim();
      if (current) lastRow = i + 2;
      if (current.toLocaleLowerCase() === wanted) return getCategories_();
    }
    sh.getRange(lastRow + 1, col).setValue(name);
    SpreadsheetApp.flush();
    return getCategories_();
  } finally {
    lock.releaseLock();
  }
}

/** Rewrite META!D in a new order. `list` must be exactly a permutation of the current
 *  getCategories_() list (compared case-insensitively after trimming); anything else throws and
 *  writes nothing. Only D cells in rows 2..lastNonBlankDRow are written: the list, then blanks. */
function setCategoryOrder(list) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15 * 1000);
  try {
    const sh = getSpreadsheet_().getSheetByName(CFG.META_SHEET);
    if (!sh) throw new Error('找不到 META 工作表');
    const col = CFG.META_CATEGORY_COL;
    const header = String(sh.getRange(1, col).getValue() || '').trim();
    if (header !== CFG.META_CATEGORY_HEADER) throw new Error('META!D 找不到種類清單');

    const stale = '類別清單已變更，請重新整理後再排序';
    if (!Array.isArray(list)) throw new Error(stale);
    const next = list.map(function (v) { return String(v == null ? '' : v).trim(); });
    const current = getCategories_();
    if (next.length !== current.length) throw new Error(stale);
    // Map to the stored spelling, so a reorder can never rename a category.
    const spelling = {};
    current.forEach(function (n) { spelling[n.toLocaleLowerCase()] = n; });
    const seen = {};
    const ordered = [];
    for (let i = 0; i < next.length; i++) {
      const key = next[i].toLocaleLowerCase();
      if (!next[i] || seen[key] || !spelling[key]) throw new Error(stale);
      seen[key] = true;
      ordered.push(spelling[key]);
    }

    const lastRow = lastCategoryRow_(sh);
    const height = Math.max(lastRow - 1, ordered.length);
    if (height > 0) {
      const out = [];
      for (let i = 0; i < height; i++) out.push([i < ordered.length ? ordered[i] : '']);
      sh.getRange(2, col, height, 1).setValues(out);
    }
    SpreadsheetApp.flush();
    return getCategories_();
  } finally {
    lock.releaseLock();
  }
}

// =======================================================================
//   Daily vs project categories (META H:J)
// =======================================================================

/** A start month as 'YYYY-MM', or '' when the cell holds anything else. Sheets may have turned a
 *  typed 2026-01 into a date, so a Date cell is read back as its CFG.TZ month. */
function projectMonthText_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime()) || typeof Utilities === 'undefined') return '';
    v = Utilities.formatDate(v, CFG.TZ, 'yyyy-MM');
  }
  const s = String(v == null ? '' : v).trim();
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : '';
}

/** The settings readMetaSettings_ returns for a sheet without them: no projects, median baseline. */
function defaultMetaSettings_() {
  return { projects: [], baseline: { mode: 'median', amount: null } };
}

/** The project categories and the daily baseline choice, from ONE read of META H:J.
 *  `projects`: [{ name, start: 'YYYY-MM' }] in row order; [] when META, the sheet width or either
 *  of the H / I headers is missing. Blank names, rows with an invalid month and case-insensitive
 *  duplicates are skipped. `baseline`: { mode: 'median' | 'budget', amount }; median unless J1 is
 *  the header, J2 says budget and J3 holds a positive whole amount. `amount` is the stored budget
 *  (or null) whatever the mode, so switching back to a budget restores it. */
function readMetaSettings_(ss) {
  const out = defaultMetaSettings_();
  const sh = (ss || getSpreadsheet_()).getSheetByName(CFG.META_SHEET);
  if (!sh) return out;
  const width = Math.min(sh.getLastColumn(), CFG.META_BASELINE_COL) - CFG.META_PROJECT_COL + 1;
  const last = sh.getLastRow();
  if (width < 1 || last < 1) return out;
  const block = sh.getRange(1, CFG.META_PROJECT_COL, last, width).getValues();
  const cell = (r, c) => (block[r] && c < width && block[r][c] != null) ? block[r][c] : '';

  if (String(cell(0, 0)).trim() === CFG.META_PROJECT_HEADER &&
      String(cell(0, 1)).trim() === CFG.META_PROJECT_START_HEADER) {
    const seen = {};
    for (let r = 1; r < block.length; r++) {
      const name = String(cell(r, 0)).trim();
      const start = projectMonthText_(cell(r, 1));
      const key = name.toLocaleLowerCase();
      if (!name || !start || seen[key]) continue;
      seen[key] = true;
      out.projects.push({ name: name, start: start });
    }
  }

  const b = CFG.META_BASELINE_COL - CFG.META_PROJECT_COL;
  if (String(cell(0, b)).trim() === CFG.META_BASELINE_HEADER) {
    const amount = Number(cell(2, b));
    const valid = amount > 0 && Math.floor(amount) === amount;
    out.baseline.amount = valid ? amount : null;
    if (String(cell(1, b)).trim() === 'budget' && valid) out.baseline.mode = 'budget';
  }
  return out;
}

function getProjects_(ss) { return readMetaSettings_(ss).projects; }
function getBaselineSetting_(ss) { return readMetaSettings_(ss).baseline; }

/** Column (1-based) of the 訂閱忽略 header in META row 1, or 0 when absent. Column E (the retired
 *  TAG清單) is never read. */
function subscriptionIgnoreCol_(sh) {
  const width = sh.getLastColumn();
  if (width < 1) return 0;
  const header = sh.getRange(1, 1, 1, width).getValues()[0];
  for (let c = 0; c < header.length; c++) {
    if (c === 4) continue;
    if (String(header[c] == null ? '' : header[c]).trim() === CFG.META_SUB_IGNORE_HEADER) return c + 1;
  }
  return 0;
}

/** The dismissed subscription keys: the trimmed, non-blank cells below the 訂閱忽略 header, in row
 *  order, without duplicates. [] when META or the header is missing. */
function readSubscriptionIgnores_(ss) {
  const sh = (ss || getSpreadsheet_()).getSheetByName(CFG.META_SHEET);
  if (!sh) return [];
  const col = subscriptionIgnoreCol_(sh);
  const last = sh.getLastRow();
  if (!col || last < 2) return [];
  const out = [];
  const seen = {};
  sh.getRange(2, col, last - 1, 1).getValues().forEach(function (r) {
    const k = String(r[0] == null ? '' : r[0]).trim();
    if (k && !seen[k]) { seen[k] = true; out.push(k); }
  });
  return out;
}

/** Grow META to at least `col` columns, so a write to H / I / J never lands past its width. */
function ensureMetaWidth_(sh, col) {
  const max = sh.getMaxColumns();
  if (max < col) sh.insertColumnsAfter(max, col - max);
}

/** Header `header` in row 1 of column `col`: written when the cell is blank; a cell holding
 *  anything else throws, so a writer never takes over a column the owner uses for something else. */
function claimMetaHeader_(sh, col, header, letter) {
  const current = String(sh.getRange(1, col).getValue() || '').trim();
  if (current && current !== header) throw new Error('META!' + letter + ' 已有其他設定，無法建立' + header);
  if (!current) sh.getRange(1, col).setValue(header);
}

/** Make `name` a project starting `start` ('YYYY-MM'), move an existing project's start month, or
 *  (start null / '') make it daily again. `name` must be in 種類清單 (getCategories_), and is stored
 *  in its spelling there. Writes only H / I cells: an existing row is updated in place, a new
 *  project goes after the last non-blank H cell (found by scanning H, not getLastRow, which is the
 *  end of A:B), and a project turned daily has its H and I cells blanked. Returns the
 *  authoritative project list. */
function setCategoryProject(name, start) {
  name = String(name == null ? '' : name).trim();
  const month = (start == null || start === '') ? '' : projectMonthText_(start);
  if (!name) throw new Error('請選擇類別');
  if (start != null && start !== '' && !month) throw new Error('起始月格式需為 YYYY-MM');

  const lock = LockService.getScriptLock();
  lock.waitLock(15 * 1000);
  try {
    const ss = getSpreadsheet_();
    const sh = ss.getSheetByName(CFG.META_SHEET);
    if (!sh) throw new Error('找不到 META 工作表');
    const known = getCategories_(ss).filter(function (c) { return c.toLocaleLowerCase() === name.toLocaleLowerCase(); })[0];
    if (!known) throw new Error('種類清單沒有「' + name + '」');

    ensureMetaWidth_(sh, CFG.META_PROJECT_START_COL);
    claimMetaHeader_(sh, CFG.META_PROJECT_COL, CFG.META_PROJECT_HEADER, 'H');
    claimMetaHeader_(sh, CFG.META_PROJECT_START_COL, CFG.META_PROJECT_START_HEADER, 'I');

    const last = Math.max(sh.getLastRow(), 1);
    const values = last > 1 ? sh.getRange(2, CFG.META_PROJECT_COL, last - 1, 1).getValues() : [];
    let row = 0;
    let lastRow = 1;
    for (let i = 0; i < values.length; i++) {
      const current = String(values[i][0] || '').trim();
      if (current) lastRow = i + 2;
      if (!row && current && current.toLocaleLowerCase() === known.toLocaleLowerCase()) row = i + 2;
    }

    if (month) {
      if (!row) {
        row = lastRow + 1;
        sh.getRange(row, CFG.META_PROJECT_COL).setValue(known);
      }
      // Plain text, or Sheets turns 2026-01 into a date.
      sh.getRange(row, CFG.META_PROJECT_START_COL).setNumberFormat('@').setValue(month);
    } else if (row) {
      sh.getRange(row, CFG.META_PROJECT_COL, 1, 2).setValues([['', '']]);
    }
    SpreadsheetApp.flush();
    return getProjects_(ss);
  } finally {
    lock.releaseLock();
  }
}

/** Store the daily baseline choice in META J: J2 'median' or 'budget', J3 the monthly budget. A
 *  budget needs a positive whole amount; the median keeps whatever budget is stored (or stores
 *  `amount` when one is given), so switching back restores it. Returns the stored setting. */
function setDailyBaseline(mode, amount) {
  mode = String(mode || '').trim();
  if (mode !== 'median' && mode !== 'budget') throw new Error('比較對象只能是中位數或自訂預算');
  const hasAmount = !(amount == null || amount === '');
  const n = Number(amount);
  if (hasAmount && !(n > 0 && Math.floor(n) === n && n <= 1e9)) throw new Error('預算需為正整數');
  if (mode === 'budget' && !hasAmount) throw new Error('請輸入每月預算');

  const lock = LockService.getScriptLock();
  lock.waitLock(15 * 1000);
  try {
    const ss = getSpreadsheet_();
    const sh = ss.getSheetByName(CFG.META_SHEET);
    if (!sh) throw new Error('找不到 META 工作表');
    ensureMetaWidth_(sh, CFG.META_BASELINE_COL);
    claimMetaHeader_(sh, CFG.META_BASELINE_COL, CFG.META_BASELINE_HEADER, 'J');
    sh.getRange(2, CFG.META_BASELINE_COL).setValue(mode);
    if (hasAmount) sh.getRange(3, CFG.META_BASELINE_COL).setValue(n);
    SpreadsheetApp.flush();
    return getBaselineSetting_(ss);
  } finally {
    lock.releaseLock();
  }
}

/** Transaction types that may correct the displayed amount in the shared editor. */
function isAmountCorrectionType_(type) {
  return ['支出', '轉帳'].indexOf(type) !== -1;
}

/**
 * Write edits back to one Transactions row, located by immutable `交易 ID`.
 * `patch` may contain any of:
 *   merchant -> F (交易內容/商店; the row title shown in the heatmap day list)
 *   cat    -> K (種類手動; leaves auto G untouched)
 *   type   -> J (收支別; must be 支出/收入/轉帳)
 *   mine   -> 我的消費 column (by header); '' or null clears it (⇒ whole charge is mine)
 *   amount -> raw 金額 for transfers; displayed amount for expenses (我的消費 when split)
 *   posted -> A (已記帳 checkbox; boolean)
 * Returns { ok:true }; throws a clear error the frontend surfaces.
 *
 * `wantTxns` is opt-in and OFF by default, so the call sites that ignore the return value
 * (the split editor, the per-day bulk post) are byte-for-byte unaffected. When it is set the
 * ack carries authoritative data in the same call, so an edit is one round trip instead of
 * two — a write can no longer succeed and then be reverted by a failed refetch:
 *   true     → `{ ok, txns }`, the whole list exactly as `getAllTxns` returns it.
 *   'recent' → `{ ok, recent, changed, olderFp }` (see recentAck_): only the rows dated in the
 *              last 14 days plus the edited row. The page merges that into its list; the window
 *              still brings in rows the bot appended since the page loaded, which is why the ack
 *              exists at all, without shipping the whole history on every edit. `olderFp` is
 *              the fingerprint the page holds for its rows older than the window; when the sheet
 *              no longer matches it, the ack is `{ ok, txns, olderFp }`, the whole list.
 * `SpreadsheetApp.flush()` first: without it the read can return a snapshot taken before this
 * call's own setValue landed, and the page would then correctly conclude "nothing changed" about
 * a value the server disagrees with.
 *
 * No current page call site uses this function: the dashboard writes through updateTxns and
 * refreshes through getRecentTxns. Its signature and all three modes stay because a dashboard tab
 * opened before a deploy keeps running the old page code, which calls
 * `updateTxn(id, patch, 'recent', olderFp)` until it is reloaded. Validation and destination
 * cells come from writeTxnPatch_, the same writer updateTxns uses, so the two cannot disagree.
 */
function updateTxn(messageId, patch, wantTxns, olderFp) {
  messageId = asTxnKey_(messageId);
  if (!messageId) throw new Error('缺少 MessageId');
  patch = patch || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(15 * 1000);
  try {
  const sh = getSpreadsheet_().getSheetByName(CFG.DATA_SHEET);
  if (!sh) throw new Error('找不到 Transactions 工作表');
  ensureRowIdColIndex_(sh);
  const last = sh.getLastRow();
  if (last <= 1) throw new Error('沒有交易資料');

  // The 'recent' ack is built from this same pre-write read (see recentAck_); every other mode
  // leaves the read to findRowByKey_ exactly as before.
  const rows = wantTxns === 'recent' ? sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues() : null;
  const rowNum = findRowByKey_(sh, messageId, rows);
  if (rowNum === -1) throw new Error('找不到該筆交易 (key=' + messageId + ')');

  writeTxnPatch_(sh, rowNum, patch, { mineIdx: getMineColIndex_(sh) });
  if (wantTxns) {
    SpreadsheetApp.flush();
    if (wantTxns === 'recent') return recentAck_(sh, rows, rowNum, olderFp, new Date());
    return { ok: true, txns: getAllTxns() };
  }
  return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Apply one `patch` (the fields updateTxn documents) to sheet row `rowNum`. The one writer behind
 * updateTxn and updateTxns, so the two can never disagree about validation, error messages or
 * destination cells. Caller holds the script lock.
 *
 * `ctx.mineIdx` is the 0-based 我的消費 column from a header the caller already read (-1 when
 * absent). When a `mine` edit has to create that column, ctx.mineIdx is updated in place, so
 * later items of the same batch write to it too.
 *
 * Every field is validated BEFORE any cell is written, so a rejected patch leaves the row exactly
 * as it was (the earlier inline updateTxn wrote 商店 and 種類 before it rejected a bad 收支別).
 * The checks run in the order the inline code raised them, so the first message a bad patch gets
 * is unchanged. The row's 收支別 and current 我的消費 are read only when `amount` or `mine` is
 * edited, as before.
 */
function writeTxnPatch_(sh, rowNum, patch, ctx) {
  patch = patch || {};
  const editsAmount = 'amount' in patch;
  const editsMine = 'mine' in patch;
  const rowType = (editsAmount || editsMine)
    ? String(sh.getRange(rowNum, CFG.IDX_INOUT + 1).getValue() || '支出').trim()
    : null;

  if (editsAmount) {
    const amount = Number(patch.amount);
    if (!isFinite(amount) || amount <= 0) throw new Error('金額需大於 0');
    if (!isAmountCorrectionType_(rowType)) throw new Error('只有支出或轉帳交易可以修正金額');
  }
  if (editsMine && rowType === '轉帳') throw new Error('轉帳交易不能設定我的消費');
  let type = null;
  if ('type' in patch) {
    type = String(patch.type || '');
    if (['支出', '收入', '轉帳'].indexOf(type) === -1) throw new Error('收支別不合法: ' + type);
  }
  let mine = '';
  if (editsMine) {
    const raw = patch.mine;
    if (!(raw === '' || raw === null || raw === undefined)) {
      mine = Number(raw);
      // Deliberately NOT capped at the charge: someone else fronting part of my share
      // makes my consumption legitimately larger than what my card was charged.
      if (isNaN(mine) || mine < 0) throw new Error('我的消費需為 0 以上的數字');
    }
  }

  if ('merchant' in patch) {
    sh.getRange(rowNum, CFG.IDX_MERCHANT + 1).setValue(String(patch.merchant || ''));
  }
  if ('cat' in patch) {
    sh.getRange(rowNum, CFG.IDX_CATEGORY_MANUAL + 1).setValue(String(patch.cat || ''));
  }
  if (type !== null) sh.getRange(rowNum, CFG.IDX_INOUT + 1).setValue(type);
  if (editsAmount) {
    // A transfer always corrects raw 金額 without consulting 我的消費. For expenses, the
    // displayed amount is 我的消費 on split rows and raw 金額 on ordinary rows, preserving
    // the existing destination and leaving a split row's charged amount untouched.
    const mineIdx = rowType === '支出' ? ctx.mineIdx : -1;
    const currentMine = mineIdx === -1 ? '' : sh.getRange(rowNum, mineIdx + 1).getValue();
    const amountIdx = rowType === '支出' && mineIdx !== -1 && currentMine !== '' && currentMine !== null && currentMine !== undefined
      ? mineIdx : CFG.IDX_AMOUNT;
    sh.getRange(rowNum, amountIdx + 1).setValue(Number(patch.amount));
  }
  if (editsMine) {
    if (ctx.mineIdx === -1) ctx.mineIdx = ensureMineColIndex_(sh);
    sh.getRange(rowNum, ctx.mineIdx + 1).setValue(mine);   // '' clears the split
  }
  if ('posted' in patch) {
    sh.getRange(rowNum, CFG.IDX_POSTED + 1).setValue(!!patch.posted);
  }
}

/**
 * The dashboard's write endpoint: several rows' patches in ONE call, under one script lock and
 * one locate pass. `items` is `[{ id, patch }, ...]`, `id` the row's `交易 ID` (or, on a sheet
 * without that column, the legacy composite key) and `patch` as updateTxn documents.
 *
 * Returns `{ ok: true, results: [{ id, ok, error? }] }` in item order and never a list: the
 * page reads the list afterwards, once, through getRecentTxns. Each item is written by
 * writeTxnPatch_ inside its own try/catch, so one rejected item (validation, missing row) writes
 * nothing of its own and neither blocks nor rolls back the others. A call-level problem (bad
 * argument, no sheet, lock timeout) still throws and fails every item.
 *
 * A write does only the write. The header is read once (it gives both the 交易 ID and 我的消費
 * positions) and the 交易 ID column once, into an id → row map that serves every item; nothing
 * reads the whole sheet. It does not call ensureRowIdColIndex_: the load path (readTxnsForLoad_)
 * and the bot already give every row the page can address an id. No SpreadsheetApp.flush(): the
 * execution commits its writes on return, before the next call can read them, and nothing here
 * reads back what it wrote.
 *
 * A sheet without the 交易 ID column (offline fixtures only) keeps the legacy composite-key
 * locate, re-run per item because an amount edit renumbers composite keys: the slow path, with
 * the same results shape.
 */
function updateTxns(items) {
  if (!Array.isArray(items)) throw new Error('updateTxns 需要一個陣列');
  const list = items.map(function (item) {
    return { id: asTxnKey_(item && item.id), patch: (item && item.patch) || {} };
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(15 * 1000);
  try {
    const sh = getSpreadsheet_().getSheetByName(CFG.DATA_SHEET);
    if (!sh) throw new Error('找不到 Transactions 工作表');
    const header = headerRow_(sh);
    const rowIdIdx = rowIdColIndexIn_(header);
    const ctx = { mineIdx: mineColIndexIn_(header) };
    let locate;
    if (rowIdIdx !== -1) {
      const last = sh.getLastRow();
      const ids = last > 1 ? sh.getRange(2, rowIdIdx + 1, last - 1, 1).getValues() : [];
      const byId = {};
      for (let i = 0; i < ids.length; i++) {
        const k = String(ids[i][0] || '');
        if (k && !Object.prototype.hasOwnProperty.call(byId, k)) byId[k] = i + 2;   // first match, as findRowByKey_
      }
      locate = function (id) { return Object.prototype.hasOwnProperty.call(byId, id) ? byId[id] : -1; };
    } else {
      locate = function (id) { return findRowByKey_(sh, id); };
    }
    const results = list.map(function (item) {
      try {
        if (!item.id) throw new Error('缺少 MessageId');
        const rowNum = locate(item.id);
        if (rowNum === -1) throw new Error('找不到該筆交易 (key=' + item.id + ')');
        writeTxnPatch_(sh, rowNum, item.patch, ctx);
        return { id: item.id, ok: true };
      } catch (e) {
        return { id: item.id, ok: false, error: String((e && e.message) || e) };
      }
    });
    return { ok: true, results: results };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Append a manually-entered transaction (cash / non-email sources). Gets a
 * synthetic `manual-<uuid>` MessageId (col I) so it can be edited/deleted like
 * any row and never collides with the bot's dedup. 已記帳 (A) defaults to true.
 * fields: { date:'YYYY-MM-DD', time:'HH:mm'|'', amount, type, source, merchant, cat }
 * `time` is optional — cash is often recorded without caring what time it was. Returns the
 * mapped txn (same shape as getAllTxns) for optimistic UI.
 *
 * `held` is server-only: `{ sh }` from a caller that ALREADY holds the script lock and has the
 * Transactions sheet open (the LINE facade's ledgerAdd writes N rows under one lock). The
 * dashboard never passes it, and it cannot: a Sheet object does not survive google.script.run,
 * so anything the client sends fails the getRange test below. This is the one row-writing
 * implementation for both callers; it stays inside addTxn because the offline fixtures load
 * addTxn by name, and a separate helper would be missing from every one of them.
 */
function addTxn(fields, held) {
  fields = fields || {};
  if (!fields.date) throw new Error('缺少日期');
  const time = String(fields.time || '').trim();
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('時間格式需為 HH:mm');
  const amount = Number(fields.amount);
  if (!amount || amount <= 0) throw new Error('金額需大於 0');
  const type = String(fields.type || '支出');
  if (['支出', '收入', '轉帳'].indexOf(type) === -1) throw new Error('收支別不合法');
  if (held != null && !(held.sh && typeof held.sh.getRange === 'function')) throw new Error('held 參數不合法');

  const lock = held ? null : LockService.getScriptLock();
  if (lock) lock.waitLock(15 * 1000);
  try {
  const sh = held ? held.sh : getSpreadsheet_().getSheetByName(CFG.DATA_SHEET);
  if (!sh) throw new Error('找不到 Transactions 工作表');
  const rowIdIdx = ensureRowIdColIndex_(sh);
  const ncol = sh.getLastColumn();
  const id = 'manual-' + Utilities.getUuid();
  const source = String(fields.source || '現金');
  const cat = String(fields.cat || '');
  // No time given ⇒ midnight, which the dashboard reads back as "no time" (rowHM_) and which
  // sorts first in its day, exactly like the legacy date-only rows. This replaces a hardcoded
  // 12:00:00, a fabricated value that wedged every manual entry into the middle of the day's
  // chronological order. Defaulting to "now" would be worse still: cash is typically recorded
  // hours after the fact, so "now" is a plausible-looking lie and harder to spot than a blank.
  const dt = new Date(fields.date + 'T' + (time || '00:00') + ':00');

  const row = new Array(ncol).fill('');
  const rowId = (rowIdIdx === -1) ? '' : Utilities.getUuid();
  row[CFG.IDX_POSTED] = true;
  row[CFG.IDX_BANK] = source;
  row[CFG.IDX_DATE] = dt;
  row[CFG.IDX_AMOUNT] = amount;
  row[CFG.IDX_MERCHANT] = String(fields.merchant || '');
  row[CFG.IDX_MESSAGEID] = id;
  row[CFG.IDX_INOUT] = type;
  row[CFG.IDX_CATEGORY_MANUAL] = cat;
  if (rowIdIdx !== -1) row[rowIdIdx] = rowId;

  // Insert into the date-ordered position rather than appending, so the sheet stays
  // sorted and the new row sits among its own time period.
  const pos = insertPositionForDate_(sh, dt);
  const rowNum = pos.row;
  const checkboxValidation = SpreadsheetApp.newDataValidation().requireCheckbox().build();
  // Build everything the response needs before the persistent write. Once setValues succeeds,
  // there must be no later validation/formatting step that can turn a committed transaction into
  // an apparent failure and invite the user to add the same purchase again.
  const result = {
    y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate(),
    hm: rowHM_(dt),
    type: type, amount: amount, charged: amount, mine: null, cat: cat || '未分類',
    merchant: String(fields.merchant || ''),
    bank: source, last4: '', link: '',
    id: txnKey_(row, 0), rowId: rowId, posted: true
  };
  if (!pos.appending) sh.insertRowBefore(rowNum);
  // The format follows the value: a date-only row must not display 00:00:00 in the sheet —
  // that is the same lie the dashboard refuses to tell, told in the other app instead. Display
  // only; nothing ever reads this format back to decide whether a row has a time.
  sh.getRange(rowNum, CFG.IDX_DATE + 1)
    .setNumberFormat(time ? 'yyyy/mm/dd hh:mm:ss' : 'yyyy/mm/dd');
  sh.getRange(rowNum, CFG.IDX_POSTED + 1).setDataValidation(checkboxValidation);
  sh.getRange(rowNum, 1, 1, ncol).setValues([row]);
  return result;
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Deleted sheet: create on first use, copying Transactions headers. If it already
 * exists but is narrower than the source (Transactions later gained a column), copy
 * only the extra header cells so a human note on Deleted is not overwritten.
 */
function getOrCreateDeleted_(ss, src) {
  let del = ss.getSheetByName(CFG.DELETED_SHEET);
  const srcCols = Math.max(src.getLastColumn(), 1);
  if (!del) {
    del = ss.insertSheet(CFG.DELETED_SHEET);
    del.getRange(1, 1, 1, srcCols).setValues(src.getRange(1, 1, 1, srcCols).getValues());
    return del;
  }
  if (del.getLastRow() === 0) {
    del.getRange(1, 1, 1, srcCols).setValues(src.getRange(1, 1, 1, srcCols).getValues());
    return del;
  }
  const have = del.getLastColumn();
  if (have < srcCols) {
    del.getRange(1, have + 1, 1, srcCols - have)
      .setValues(src.getRange(1, have + 1, 1, srcCols - have).getValues());
  }
  return del;
}

/** Delete any row, located by immutable `交易 ID`. Moves it to Deleted first so the
 *  bot still treats the mail as already handled (the sheet is its only memory).
 *
 *  Dashboard path (no `held`): one narrow locate (locateRowById_ reads only the 交易 ID column),
 *  copy the row to Deleted, deleteRow, and return `{ ok: true }` with no list. The page reads the
 *  list afterwards through getRecentTxns, once its write queue has drained; no flush and no
 *  re-read of the sheet happen here. A retry after a successful delete finds the row in Deleted
 *  and also gets `{ ok: true }`, never 找不到 — the sheet is in the state the owner asked for.
 *  A row in neither sheet still throws 找不到該筆交易.
 *
 *  `held` is server-only, as in addTxn: `{ ss, sh }` from a caller that already holds the script
 *  lock (the LINE facade's ledgerUndo). With it, the same path returns a status instead —
 *  'deleted', 'already-deleted' (already in Deleted) or 'missing' — so LINE can say
 *  這筆已不存在 rather than surface an exception. That path keeps its earlier steps (it backfills
 *  missing ids first and flushes after the delete) and shares only the narrow locate. */
function deleteTxn(messageId, held) {
  messageId = asTxnKey_(messageId);
  if (held != null && !(held.ss && held.sh && typeof held.sh.getRange === 'function')) throw new Error('held 參數不合法');
  const lock = held ? null : LockService.getScriptLock();
  if (lock) lock.waitLock(15 * 1000);
  try {
    const ss = held ? held.ss : getSpreadsheet_();
    const sh = held ? held.sh : ss.getSheetByName(CFG.DATA_SHEET);
    if (!sh) throw new Error('找不到 Transactions 工作表');
    if (held) {
      ensureRowIdColIndex_(sh);
      if (sh.getLastRow() <= 1) return 'missing';
    }
    const loc = locateRowById_(sh, messageId);
    if (loc.rowNum === -1) {
      // Already moved (double-tap / retry after a successful write). Do not
      // throw 找不到 — the sheet is in the state the owner asked for.
      const del = ss.getSheetByName(CFG.DELETED_SHEET);
      if (del && (sheetHasRowId_(del, messageId) || (!loc.migrated && sheetHasBaseKey_(del, messageId)))) {
        return held ? 'already-deleted' : { ok: true };
      }
      if (held) return 'missing';
      throw new Error('找不到該筆交易 (key=' + messageId + ')');
    }
    const cols = sh.getLastColumn();
    const destSheet = getOrCreateDeleted_(ss, sh);
    const dest = Math.max(destSheet.getLastRow() + 1, 2);
    // copyTo, not getValues/setValues: a written value is parsed again, so a last-four of `0123` or
    // a merchant such as `7-11` would change type on the way and come back changed from 復原.
    sh.getRange(loc.rowNum, 1, 1, cols).copyTo(destSheet.getRange(dest, 1, 1, cols));
    sh.deleteRow(loc.rowNum);
    if (!held) return { ok: true };
    SpreadsheetApp.flush();
    return 'deleted';
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Undo of deleteTxn (#117): move the row with this `交易 ID` back from Deleted to its date position in
 * Transactions. `{ ok: true }` also when it is already back, so a retry or a second press is safe.
 *
 * The row is written to Transactions and flushed BEFORE it leaves Deleted. A crash in between leaves
 * it in both sheets, never in neither, and the import's dedup index (Transactions + Deleted) contains
 * it at every step; the next call then only finishes the move.
 */
function restoreTxn(messageId) {
  const key = asTxnKey_(messageId);
  const lock = LockService.getScriptLock();
  lock.waitLock(15 * 1000);
  try {
    const ss = getSpreadsheet_();
    const sh = ss.getSheetByName(CFG.DATA_SHEET);
    if (!sh) throw new Error('找不到 Transactions 工作表');
    const del = ss.getSheetByName(CFG.DELETED_SHEET);
    if (!sheetHasRowId_(sh, key)) {
      const from = del && getRowIdColIndex_(del) !== -1 ? locateRowById_(del, key).rowNum : -1;
      if (from === -1) throw new Error('找不到該筆交易 (key=' + key + ')');
      if (getRowIdColIndex_(del) !== getRowIdColIndex_(sh)) throw new Error('Deleted 與 Transactions 的欄位不一致');
      const cols = sh.getLastColumn();
      const source = del.getRange(from, 1, 1, cols);
      const dt = new Date(cellDateTime_(source.getValues()[0][CFG.IDX_DATE]));
      const pos = isNaN(dt.getTime()) ? { row: lastDataRow_(sh) + 1, appending: true } : insertPositionForDate_(sh, dt);
      if (!pos.appending) sh.insertRowBefore(pos.row);
      source.copyTo(sh.getRange(pos.row, 1, 1, cols));
      // copyTo carries the formats and the checkbox; a row deleted before copyTo was used there has none.
      sh.getRange(pos.row, CFG.IDX_POSTED + 1)
        .setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
      SpreadsheetApp.flush();
    }
    // Every copy goes: an interrupted delete that was retried can have left more than one.
    for (let n = del && getRowIdColIndex_(del) !== -1 ? locateRowById_(del, key).rowNum : -1; n !== -1;
      n = locateRowById_(del, key).rowNum) del.deleteRow(n);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Row number of `key` read from the 交易 ID column alone: `{ rowNum, migrated }`, rowNum -1 when
 * nothing matches. One header read and one single-column read, never the whole sheet. On a sheet
 * without that column (`migrated` false; offline fixtures) it falls back to findRowByKey_'s
 * legacy composite-key locate. The first matching row wins, as in findRowByKey_.
 */
function locateRowById_(sh, key) {
  key = asTxnKey_(key);
  const idx = getRowIdColIndex_(sh);
  if (idx === -1) return { rowNum: findRowByKey_(sh, key), migrated: false };
  const last = sh.getLastRow();
  if (last <= 1) return { rowNum: -1, migrated: true };
  const ids = sh.getRange(2, idx + 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0] || '') === key) return { rowNum: i + 2, migrated: true };
  return { rowNum: -1, migrated: true };
}

function sheetHasRowId_(sh, key) {
  const idx=getRowIdColIndex_(sh);
  if(idx===-1||sh.getLastRow()<=1) return false;
  const values=sh.getRange(2,idx+1,sh.getLastRow()-1,1).getValues();
  return values.some(row => String(row[0]||'')===String(key));
}

/** True if Deleted already holds a row with the same base key (id without occurrence). */
function sheetHasBaseKey_(sh, key) {
  if (!sh || sh.getLastRow() <= 1) return false;
  const parts = asTxnKey_(key).split('|');
  if (parts.length < 4) return false;
  const want = parts.slice(0, 4).join('|');
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (!isDisplayedTxn_(rows[i])) continue;
    const base = txnKey_(rows[i], 0).split('|').slice(0, 4).join('|');
    if (base === want) return true;
  }
  return false;
}

/** Web App URL of the user's live deployment.
 *  Hardcoded on purpose: ScriptApp.getService().getUrl() returns an
 *  unpredictable/stale deployment URL when the project has multiple
 *  deployments, which makes the menu open an invalid link (Drive's
 *  "can't open this file"). This is the deployment the user actually uses. */
function getWebAppUrl() {
  return 'https://script.google.com/macros/s/AKfycbyvVvKPI45Y5zooV9VbzYSN_54EWqQTqjsE6bJPTgBpfvcdJZ13YIynh3rBKdRM3bKaag/exec';
}

/** Menu action: dialog with a clickable link that opens the Web App in a new tab */
function showPanelLauncher() {
  const url = getWebAppUrl();
  let html;
  if (!url) {
    html = HtmlService.createHtmlOutput(
      '<p style="font-family:-apple-system,sans-serif;padding:16px;color:#333">' +
      '尚未部署為網頁應用程式。請先在編輯器：部署 → 新增部署 → 網頁應用程式。</p>'
    ).setWidth(380).setHeight(150);
  } else {
    html = HtmlService.createHtmlOutput(
      '<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:22px;text-align:center">' +
      '<p style="margin-bottom:16px;color:#333">在新分頁開啟交易工具面板：</p>' +
      '<a href="' + url + '" target="_blank" rel="noopener" ' +
      'style="display:inline-block;background:#1a73e8;color:#fff;text-decoration:none;padding:11px 24px;border-radius:10px;font-weight:600">開啟面板 ↗</a>' +
      '<p style="margin-top:14px;color:#999;font-size:12px">多帳號若開不了，請用無痕視窗只登入擁有者帳號。</p>' +
      '</div>'
    ).setWidth(400).setHeight(180);
  }
  SpreadsheetApp.getUi().showModalDialog(html, '交易工具');
}

// =======================================================================
//   Shared helpers
// =======================================================================

/** The target spreadsheet (Web App has no active spreadsheet → open by id). */
function getSpreadsheet_() {
  return SpreadsheetApp.openById(CFG.SPREADSHEET_ID);
}

/**
 * Category value for a row: 種類(手動) (K) ONLY.
 *
 * 類別 (G) is NOT a category, it is raw parse output from the email, and it deliberately does
 * not reach the display any more. Measured on 1019 live rows: 482 had both columns filled and
 * ZERO of them agreed, because G speaks the bank's vocabulary (超市∕量販, 交通∕運輸,
 * 家電∕３Ｃ通訊) while K speaks the owner's (超市, 交通, 個人) — two taxonomies on one axis.
 * G's single most common value was `註一`, a footnote marker, and five of its values were bare
 * amounts. Falling back to it meant 73 rows displayed bank vocabulary and the category picker
 * offered 24 options where only 10 were ever chosen.
 *
 * Rows with no manual category now read as 未分類, which is visible and fixable in the
 * 待記帳 queue, rather than silently mislabelled. G stays in the sheet as evidence and as the
 * source a future auto-fill suggestion could read.
 */
function rowCategory_(row) {
  return String(row[CFG.IDX_CATEGORY_MANUAL] || '').trim();
}

/**
 * Timestamp of a column-C cell, or NaN when it holds no usable date. Dates normally
 * arrive as Date objects, but a hand-typed cell can come back as a string — both must
 * count, and both callers below must agree on what counts, or the row that bounds the
 * data and the row that decides ordering can disagree about the same cell.
 */
function cellDateTime_(v) {
  if (v instanceof Date) return v.getTime();
  if (v === '' || v === null || v === undefined) return NaN;
  return new Date(v).getTime();
}

/**
 * Time of day of a column-C cell as 'HH:mm', or '' when the cell carries no time.
 *
 * '00:00:00' deliberately counts as NO time: a date-only cell and a midnight datetime come
 * back as the identical Date, so no value-based test can separate them. Consulting the
 * cell's number format instead was rejected — it is a display attribute (one careless
 * "format cells" over column C would make every legacy date-only row claim a time), and the
 * bot already sets 'yyyy/mm/dd hh:mm:ss' on every block it appends, including the rows whose
 * 授權時間 it could not parse and filled with 00:00:00. So the format is neither reliable nor
 * faithful. The accepted cost is a charge authorised at exactly 00:00 showing no time — about
 * one row every two and a half years, and it still sorts first, which is where midnight belongs.
 *
 * The midnight test goes through CFG.TZ, never dt.getHours(): the script's timezone and the
 * sheet's CFG.TZ are separate settings, so testing in one zone while formatting in the other
 * could classify a row as timeless while it displays 08:00. One formatted read decides both.
 */
function rowHM_(dt) {
  return hmFromHms_(Utilities.formatDate(dt, CFG.TZ, 'HH:mm:ss'));
}

/** rowHM_'s rule on an already-formatted CFG.TZ 'HH:mm:ss', for callers that format once. */
function hmFromHms_(hms) {
  return hms === '00:00:00' ? '' : hms.slice(0, 5);
}

/**
 * Last row that holds an actual transaction, i.e. the last row with a real date in
 * column C. Returns 1 (the header) when there is no data.
 *
 * NOT the same as sh.getLastRow(): this sheet carries a long tail of rows whose only
 * content is an unchecked 已記帳 checkbox in column A. A `false` is real cell content,
 * so getLastRow() counts those rows — measured at 788 of them, putting getLastRow() at
 * 1804 while the last transaction sat at row 1016. Appending at getLastRow()+1 therefore
 * stranded a new row ~788 rows below the visible data, where nobody would find it.
 */
function lastDataRow_(sh) {
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return 1;
  const dates = sh.getRange(2, CFG.IDX_DATE + 1, lastRow - 1, 1).getValues();
  for (let i = dates.length - 1; i >= 0; i--) {
    if (!isNaN(cellDateTime_(dates[i][0]))) return i + 2;
  }
  return 1;
}

/**
 * Where a transaction dated `dt` belongs so the sheet STAYS in the order it is already
 * in. Returns { row, appending }: when appending is false the caller must
 * insertRowBefore(row) to make space; when true, row is one past the last data row.
 *
 * The direction is detected from the data (first vs last date) instead of assuming ASC,
 * because the bot's order comes from the SORT_ORDER script property and may be DESC.
 * An empty or single-date sheet appends, which is correct under either direction.
 */
function insertPositionForDate_(sh, dt) {
  const last = lastDataRow_(sh);
  if (last <= 1) return { row: 2, appending: true };

  const times = sh.getRange(2, CFG.IDX_DATE + 1, last - 1, 1).getValues()
    .map(r => cellDateTime_(r[0]));
  const known = times.filter(t => !isNaN(t));
  if (!known.length) return { row: last + 1, appending: true };

  const descending = known[0] > known[known.length - 1];
  const target = dt.getTime();
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (isNaN(t)) continue;
    // First existing row that should sort AFTER the new one — insert ahead of it.
    if (descending ? t < target : t > target) return { row: i + 2, appending: false };
  }
  return { row: last + 1, appending: true };
}

/**
 * 0-based index of the 我的消費 header in Transactions, or -1 if absent.
 *
 * Matches on the TRIMMED cell rather than an exact indexOf. This header is typed by
 * hand into the sheet rather than written by the bot, and a trailing space is invisible in the
 * cell but makes an exact match fail — which surfaces only as a write error much later, with
 * nothing on screen to explain it.
 */
function getMineColIndex_(sh) {
  return mineColIndexIn_(headerRow_(sh));
}

/** getMineColIndex_'s rule on a header row the caller already holds (see rowIdColIndexIn_). */
function mineColIndexIn_(headers) {
  for (let i = 0; i < headers.length; i++) {
    if (String(headers[i]).trim() === CFG.HDR_MINE) return i;
  }
  return -1;
}

/** Row 1 of Transactions, as written. */
function headerRow_(sh) {
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
}

/**
 * Index of the 我的消費 column, CREATING the header if it is not there yet.
 *
 * Asking the owner to add the header by hand was a mistake: it is a silent prerequisite that
 * fails much later, at write time, in a completely different part of the UI. Measured cost of
 * that design — two rounds of "寫入失敗" against a sheet whose row 1 ended at column L with no
 * 我的消費 anywhere.
 *
 * Creating it is safe and purely additive: the header goes one past the last column that holds
 * anything, so it cannot overwrite data and cannot shift the A–K positions that the fixed
 * column indices in CFG read by position. Only the WRITE path calls this — reads stay
 * non-mutating via getMineColIndex_, so merely opening the dashboard never changes the sheet.
 */
function ensureMineColIndex_(sh) {
  const idx = getMineColIndex_(sh);
  if (idx !== -1) return idx;
  const col = sh.getLastColumn() + 1;
  sh.getRange(1, col).setValue(CFG.HDR_MINE);
  return col - 1;
}

/**
 * How much of a row was MY OWN consumption — the number every statistic must sum.
 *
 * The card was charged 金額 (E); 我的消費 says how much of that was actually mine. A 7,000
 * dinner where 5,000 was fronted for other people is 2,000 of my spending, and counting the
 * full 7,000 is what this column exists to stop.
 *
 * The blank check MUST come before Number(): `Number('') === 0`, so reading the cell first
 * would turn every ordinary un-split row into "none of this was mine" and zero out the
 * entire dashboard. Blank means the whole charge is mine.
 *
 * Not capped at 金額 on purpose. The reverse case is real — someone else fronts part of my
 * share up front — and then my consumption legitimately exceeds what my own card was
 * charged. Only negatives and non-numbers fall back to the charge.
 */
function rowMine_(row, mineIdx) {
  const charged = Number(row[CFG.IDX_AMOUNT]) || 0;
  if (mineIdx === -1) return charged;
  const cell = row[mineIdx];
  if (cell === '' || cell === null || cell === undefined) return charged;
  const v = Number(cell);
  return (isNaN(v) || v < 0) ? charged : v;
}
