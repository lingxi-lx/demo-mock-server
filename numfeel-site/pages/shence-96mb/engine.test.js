/**
 * 沈策 96MB 文档分析 · 纯逻辑单测
 * 运行: node pages/shence-96mb/engine.test.js
 */
var passed = 0;
var failed = 0;

function assert(cond, msg) {
  if (cond) {
    console.log('✅ ' + msg);
    passed++;
  } else {
    console.error('❌ ' + msg);
    failed++;
  }
}

var E = require('./engine.js');

assert(E.FIELDS.length === 31, '核心字段数 = 31');
assert(E.FIELDS[0] === '晨' && E.FIELDS[30] === '琐记', '字段首尾 = 晨 / 琐记');
assert(E.TERMS.length === 7, '词条数 = 7');
assert(E.TERMS[0].key === 'duanmei' && E.TERMS[0].event === 28, '断眉沈事件年 = 28');

assert(E.decodeHeat('0fv').join(',') === '0,15,31', 'decodeHeat 0/f/v -> 0/15/31');
assert(E.decodeHeat('').length === 0, '空编码 -> 空数组');

assert(E.cnNum(1) === '一', 'cnNum(1) = 一');
assert(E.cnNum(10) === '十', 'cnNum(10) = 十');
assert(E.cnNum(14) === '十四', 'cnNum(14) = 十四');
assert(E.cnNum(28) === '二十八', 'cnNum(28) = 二十八');
assert(E.cnNum(88) === '八十八', 'cnNum(88) = 八十八');

var d0 = E.dayIndexToDate(0);
assert(d0.year === 14 && d0.month === 1 && d0.day === 1, '第 0 天 = 永嘉十四年正月初一');
assert(d0.label === '永嘉十四年正月初一', '第 0 天 label 正确');

var d359 = E.dayIndexToDate(359);
assert(d359.year === 14 && d359.month === 12 && d359.day === 30, '第 359 天 = 十四年十二月三十');

var d360 = E.dayIndexToDate(360);
assert(d360.year === 15 && d360.month === 1 && d360.day === 1, '第 360 天 = 十五年正月初一');

var dLast = E.dayIndexToDate(26909);
assert(dLast.year === 88 && dLast.month === 9 && dLast.day === 30, '第 26909 天 = 八十八年九月三十');
assert(dLast.label === '永嘉八十八年九月三十', '最后一天 label 正确');

assert(E.ageAtYear(14) === 4, '永嘉十四年 = 4 岁');
assert(E.ageAtYear(88) === 78, '永嘉八十八年 = 78 岁');

var years = [
  { y: 14, c: [10, 0, 0, 0, 0, 0, 0] },
  { y: 15, c: [20, 5, 0, 0, 0, 0, 0] },
  { y: 16, c: [30, 0, 2, 0, 0, 0, 0] }
];
assert(E.cumulativeCount(years, 'duanmei', 15) === 30, '断眉沈到 15 年累计 = 30');
assert(E.cumulativeCount(years, 'duanmei', 16) === 60, '断眉沈到 16 年累计 = 60');
assert(E.cumulativeCount(years, 'ke', 14) === 0, '咳到 14 年累计 = 0');
assert(E.cumulativeCount(years, 'nope', 16) === 0, '未知词条 = 0');

var samples = [{ i: 0, d: 'a' }, { i: 100, d: 'b' }, { i: 260, d: 'c' }];
assert(E.nearestSample(samples, 60).sample.d === 'b', '60 最近 = 100');
assert(E.nearestSample(samples, 60).delta === 40, '60 距离 = 40');
assert(E.nearestSample(samples, 49).sample.d === 'a', '49 最近 = 0');
assert(E.nearestSample(samples, 999).sample.d === 'c', '999 最近 = 260');

assert(E.contextCopies(22870395, 1048576) === 22, '2287 万 token / 1M = 22');
assert(E.contextCopies(22870395, 131072) === 175, '2287 万 token / 128K = 175');
assert(E.contextCopies(100, 1048576) === 1, '小文档 / 1M = 1');

assert(E.formatNumber(34305593) === '34,305,593', '千分位');
assert(E.formatNumber(0) === '0', '0 的千分位');
assert(E.formatNumber(-1234) === '-1,234', '负数千分位');

var rows = E.buildDayRows({ f: ['甲乙', '丙丁'] }, { '甲乙': 7 });
assert(rows.length === 31, '日卡固定 31 行');
assert(rows[0].name === '晨' && rows[0].text === '甲乙' && rows[0].count === 7, '第一行命中高频句');
assert(rows[1].name === '晨二' && rows[1].count === 0, '第二行未命中');
assert(rows[30].text === '', '缺失字段为空字符串');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
