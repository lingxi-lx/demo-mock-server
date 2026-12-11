/**
 * 沈策 96MB 文档分析 · 纯逻辑层
 * 数据在 data.js；本文件不碰 DOM，可被 Node 直接 require 做单测。
 */

var FIELDS = [
  '晨', '晨二', '晨三', '行止', '所见',
  '问答', '问答二', '问答三', '问答四',
  '事', '事二', '事三', '事四', '事五',
  '札', '行止二', '耳闻', '旧事', '饮食', '伤', '交游', '时价', '言语',
  '记', '记二', '记三', '记四', '夜记', '梦', '夜', '琐记'
];

var TERMS = [
  { key: 'duanmei', label: '断眉沈', event: 28 },
  { key: 'shoucheng', label: '守城', event: 38 },
  { key: 'ke', label: '咳', event: 36 },
  { key: 'wound', label: '左肋旧伤', event: 38 },
  { key: 'zhuibing', label: '追兵', event: 39 },
  { key: 'yanmen', label: '雁门', event: 37 },
  { key: 'ruge', label: '入阁', event: 28 }
];

var ALPHABET = '0123456789abcdefghijklmnopqrstuv';

/**
 * 把每天「命中前 100 高频句的字段数」编码串解成 0-31 的数组。
 * @param {string} heat base32 字符编码
 * @returns {number[]}
 */
function decodeHeat(heat) {
  var out = [];
  for (var i = 0; i < heat.length; i++) {
    out.push(ALPHABET.indexOf(heat.charAt(i)));
  }
  return out;
}

/**
 * 中文数字 1-99。
 * @param {number} n
 * @returns {string}
 */
function cnNum(n) {
  var digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (n < 10) return digits[n];
  if (n === 10) return '十';
  if (n < 20) return '十' + digits[n - 10];
  var tens = Math.floor(n / 10);
  var ones = n % 10;
  return digits[tens] + '十' + (ones ? digits[ones] : '');
}

/**
 * 月名：1 -> 正，其余用中文数字。
 * @param {number} m
 * @returns {string}
 */
function monthLabel(m) {
  return m === 1 ? '正' : cnNum(m);
}

/**
 * 日名：1 -> 初一，2-10 -> 初二...初十，11-30 -> 十一...三十。
 * @param {number} d
 * @returns {string}
 */
function dayLabel(d) {
  if (d === 1) return '初一';
  if (d <= 10) return '初' + cnNum(d);
  return cnNum(d);
}

/**
 * 第 i 天（0 起）对应的日期。年 360 天，月 30 天；最后一年只到九月三十。
 * @param {number} i
 * @returns {{year:number, month:number, day:number, label:string}}
 */
function dayIndexToDate(i) {
  var year = 14 + Math.floor(i / 360);
  var rem = i - (year - 14) * 360;
  var month = Math.floor(rem / 30) + 1;
  var day = rem % 30 + 1;
  return {
    year: year,
    month: month,
    day: day,
    label: '永嘉' + cnNum(year) + '年' + monthLabel(month) + '月' + dayLabel(day)
  };
}

/**
 * 虚岁：生于永嘉十年，所以永嘉十四年=4 岁。
 * @param {number} year
 * @returns {number}
 */
function ageAtYear(year) {
  return year - 10;
}

/**
 * 某个词条在 upTo 年（含）之前的累计次数。
 * @param {Array<{y:number,c:number[]}>} years
 * @param {string} key
 * @param {number} upTo
 * @returns {number}
 */
function cumulativeCount(years, key, upTo) {
  var idx = -1;
  for (var i = 0; i < TERMS.length; i++) {
    if (TERMS[i].key === key) { idx = i; break; }
  }
  if (idx < 0) return 0;
  var sum = 0;
  for (var j = 0; j < years.length; j++) {
    if (years[j].y <= upTo) sum += years[j].c[idx];
  }
  return sum;
}

/**
 * 找离给定天索引最近的抽样日。
 * @param {Array<{i:number}>} samples
 * @param {number} index
 * @returns {{sample:object, delta:number}}
 */
function nearestSample(samples, index) {
  var best = null;
  var bestDelta = Infinity;
  for (var i = 0; i < samples.length; i++) {
    var delta = Math.abs(samples[i].i - index);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = samples[i];
    }
  }
  return { sample: best, delta: bestDelta };
}

/**
 * 一个上下文窗口能装下几份文档（向上取整）。
 * @param {number} tokens
 * @param {number} contextTokens
 * @returns {number}
 */
function contextCopies(tokens, contextTokens) {
  return Math.ceil(tokens / contextTokens);
}

/**
 * 千分位。
 * @param {number} n
 * @returns {string}
 */
function formatNumber(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * 把抽样日摊平成日卡所需的 31 行（含该行在全文中出现的次数）。
 * @param {{f:string[]}} sample
 * @param {Object<string, number>} topMap
 * @returns {Array<{name:string, text:string, count:number}>}
 */
function buildDayRows(sample, topMap) {
  var rows = [];
  for (var i = 0; i < FIELDS.length; i++) {
    var text = sample.f[i] || '';
    rows.push({
      name: FIELDS[i],
      text: text,
      count: topMap[text] || 0
    });
  }
  return rows;
}

var E = {
  FIELDS: FIELDS,
  TERMS: TERMS,
  decodeHeat: decodeHeat,
  cnNum: cnNum,
  dayIndexToDate: dayIndexToDate,
  ageAtYear: ageAtYear,
  cumulativeCount: cumulativeCount,
  nearestSample: nearestSample,
  contextCopies: contextCopies,
  formatNumber: formatNumber,
  buildDayRows: buildDayRows
};

if (typeof window !== 'undefined') {
  window.ShenceEngine = E;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = E;
}
