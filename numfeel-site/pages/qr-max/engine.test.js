/**
 * engine.test.js — 极限二维码纯逻辑与标准边界测试
 * 运行：node pages/qr-max/engine.test.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const E = require('./engine.js');

let passed = 0;
let failed = 0;

/**
 * 基础断言。
 * @param {*} condition 断言条件。
 * @param {string} msg 测试说明。
 */
function assert(condition, msg) {
  if (condition) {
    console.log('  ✅ ' + msg);
    passed += 1;
  } else {
    console.error('  ❌ ' + msg);
    failed += 1;
  }
}

/**
 * 严格相等断言。
 * @param {*} actual 实际值。
 * @param {*} expected 期望值。
 * @param {string} msg 测试说明。
 */
function assertEqual(actual, expected, msg) {
  assert(actual === expected, msg + '（期望 ' + expected + '，实际 ' + actual + '）');
}

/**
 * 断言函数会抛出异常。
 * @param {Function} fn 待执行函数。
 * @param {string} msg 测试说明。
 */
function assertThrows(fn, msg) {
  let threw = false;
  try {
    fn();
  } catch (err) {
    threw = true;
  }
  assert(threw, msg);
}

/**
 * 把浏览器版 qrcode.min.js 载入独立 VM，取得 QRCode 全局对象。
 * @returns {object} 库导出的 QRCode 对象。
 */
function loadQrCode() {
  const source = fs.readFileSync(path.join(__dirname, 'qrcode.min.js'), 'utf8');
  const sandbox = {
    console: console,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    Uint8Array: Uint8Array,
    Uint8ClampedArray: Uint8ClampedArray,
    Int32Array: Int32Array,
    Promise: Promise,
    TextEncoder: TextEncoder,
    TextDecoder: TextDecoder
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return sandbox.QRCode;
}

const QRCode = loadQrCode();

/**
 * 用指定纠错等级和显式分段生成 Version 40 二维码。
 * @param {string|Uint8Array} data 载荷。
 * @param {string} mode 模式（numeric / alphanumeric / byte）。
 * @param {string} [level='L'] 纠错等级。
 * @param {number} [version=40] 版本号。
 * @returns {object} qrcode 库生成的 QR 对象。
 */
function makeQr(data, mode, level, version) {
  return QRCode.create([{ data: data, mode: mode }], {
    version: version || 40,
    errorCorrectionLevel: level || 'L'
  });
}

/**
 * 某个纠错等级与模式下，Version 40 能放下的最大字符/字节数。
 * @param {string} level 纠错等级。
 * @param {string} mode 模式。
 * @param {string} seed 单字符填充样本。
 * @param {number} upper 二分上界。
 * @param {number} [version=40] 版本号。
 * @returns {number} 最大长度。
 */
function findMaxLength(level, mode, seed, upper, version) {
  let low = 0;
  let high = upper;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    try {
      makeQr(seed.repeat(mid), mode, level, version);
      low = mid;
    } catch (err) {
      high = mid - 1;
    }
  }
  return low;
}

/**
 * 统计模块矩阵里为 1 的水平连续段数量（应与 SVG 路径的 M 指令数一致）。
 * @param {{size: number, data: Uint8Array|number[]}} modules 模块矩阵。
 * @returns {number} 水平连续段数。
 */
function countHorizontalRuns(modules) {
  let runs = 0;
  for (let row = 0; row < modules.size; row += 1) {
    let inRun = false;
    for (let col = 0; col < modules.size; col += 1) {
      const on = Boolean(modules.data[row * modules.size + col]);
      if (on && !inRun) runs += 1;
      inRun = on;
    }
  }
  return runs;
}

console.log('\n═══════════════════════════════════════');
console.log('  极限二维码 · 逻辑与容量边界测试');
console.log('═══════════════════════════════════════');

/* ── 1. 硬指标能对上账 ── */
console.log('\n【硬指标核算】');
assertEqual(E.LIMITS.version, 40, '最大版本是 40');
assertEqual(E.LIMITS.errorCorrection, 'L', '最大容量档采用 L 级纠错');
assertEqual(4 * E.LIMITS.version + 17, 177, 'v40 边长 = 4×40+17 = 177');
assertEqual(E.LIMITS.modulesPerSide * E.LIMITS.modulesPerSide, 31329, '177² = 31,329 个模块');
assertEqual(E.LIMITS.dataCodewords + E.LIMITS.ecCodewords, E.LIMITS.totalCodewords, '2956 数据 + 750 纠错 = 3706 码字');
assertEqual(E.LIMITS.totalCodewords * 8, 29648, '3,706 码字 = 29,648 个信息位');
assertEqual(E.LIMITS.infoModules + E.LIMITS.functionModules, E.LIMITS.totalModules, '信息位 + 1,681 功能格 = 31,329');
assertEqual(E.LIMITS.dataCodewords * 8, 23648, '2,956 个数据码字 = 23,648 bit');
assertEqual(E.LIMITS.dataBits - E.LIMITS.byteModeHeaderBits, 23628, '扣掉 20 bit Byte 头后剩 23,628 bit');
assertEqual(Math.floor(23628 / 8), 2953, '23,628 ÷ 8 向下取整 = 2,953 字节');
assertEqual(23628 % 8, 4, '还剩 4 bit，凑不出第 2,954 个字节');
assertEqual(E.LIMITS.maxBytes * 8, 23624, '2,953 × 8 = 23,624 个净比特');
assertEqual(E.LIMITS.ecBlocks * E.LIMITS.ecPerBlock, E.LIMITS.ecCodewords, '25 块 × 30 个纠错码字 = 750');

/* ── 2. 默认展品：恰好 2,953 字节的信 ── */
console.log('\n【默认展品：满格信】');
const letterBytes = Buffer.from(E.LETTER_PAYLOAD, 'utf8');
const letterSha = crypto.createHash('sha256').update(letterBytes).digest('hex');
assertEqual(letterBytes.length, 2953, '信件的 UTF-8 字节数恰好是 2,953');
assertEqual(E.utf8ByteLength(E.LETTER_PAYLOAD), 2953, 'utf8ByteLength 与 Buffer 一致');
assertEqual(E.LETTER_PAYLOAD.length, 1128, '信件共 1,128 个字符');
assertEqual(letterSha, 'd8c633390a513dab74c9f71aa95dfe06095167d1cd28507bcc6ffe0875a54b2c', '信件内容的 SHA-256 锁定为 d8c633…54b2c');
assert(E.LETTER_PAYLOAD.startsWith('写给扫描这张二维码的人\n'), '信件以「写给扫描这张二维码的人」开头');
assert(E.LETTER_PAYLOAD.endsWith('—— 一张 177 × 177 的二维码 [2953/2953 字节]'), '信件以容量落款结尾');
assert(E.LETTER_PAYLOAD.includes('20 个比特是模式与长度头'), '信件正文把 20 bit 模式/长度头算进了账本');
assert(!E.LETTER_PAYLOAD.endsWith('\n'), '信件末尾没有多余换行');
assert(E.utf8ByteLength(E.LETTER_PAYLOAD + '。') > 2953, '再多写一个汉字都会超出容量');
assert(E.utf8ByteLength(E.LETTER_PAYLOAD + 'a') === 2954, '再多写一个 ASCII 字符就变成 2,954 字节');

/* ── 3. 其他三种满格样本 ── */
console.log('\n【数字 / 字母数字 / 随机字节样本】');
const numeric = E.buildNumericPayload();
assertEqual(numeric.length, 7089, '纯数字样本恰好 7,089 位');
assert(/^\d{7089}$/.test(numeric), '纯数字样本只包含 0–9');
assert(numeric.startsWith('123456789101112131415161718192'), '纯数字样本是自然数连写');
assertThrows(function () { makeQr(numeric + '1', 'numeric'); }, '数字再多 1 位，QR 库立刻拒绝');
assertEqual(makeQr(numeric, 'numeric').segments[0].getLength(), 7089, '数字样本在 QR 库中编码为 7,089 位 Numeric');

const alnum = E.buildAlphanumericPayload();
const allowed = new Set(E.ALNUM_CHARSET.split(''));
assertEqual(alnum.length, 4296, '字母数字样本恰好 4,296 个字符');
assertEqual([...new Set(E.ALNUM_CHARSET)].length, 45, 'Alphanumeric 字符集恰好 45 个互异字符');
assert([...alnum].every(function (ch) { return allowed.has(ch); }), '字母数字样本的每个字符都在 45 字符集里');
assert(alnum.startsWith('QR CODE VERSION 40 LEVEL L / CAPACITY 100 PERCENT /'), '字母数字样本带可读前缀');
assertThrows(function () { makeQr(alnum + 'A', 'alphanumeric'); }, 'Alphanumeric 再多 1 个字符就被拒绝');
assertEqual(makeQr(alnum, 'alphanumeric').segments[0].getLength(), 4296, '字母数字样本在 QR 库中编码为 4,296 字符 Alphanumeric');

let counter = 0;
const fakeCrypto = {
  getRandomValues: function (view) {
    for (let i = 0; i < view.length; i += 1) {
      view[i] = counter & 0xff;
      counter += 1;
    }
    return view;
  }
};
const deterministic = E.makeRandomBytes(2953, fakeCrypto);
assertEqual(deterministic.length, 2953, '随机样本恰好 2,953 字节');
assert(deterministic instanceof Uint8Array, '随机样本是 Uint8Array');
assertEqual(deterministic[0], 0, '注入随机源后首字节可复现为 0');
assertEqual(deterministic[255], 255, '注入随机源后第 256 字节为 255');
assertEqual(deterministic[256], 0, '注入随机源后第 257 字节回到 0');
assertThrows(function () { E.makeRandomBytes(10, {}); }, '没有 getRandomValues 时明确抛错');
assertEqual(makeQr(deterministic, 'byte').segments[0].getLength(), 2953, '随机字节样本在 QR 库中编码为 2,953 Byte');
assertThrows(function () { makeQr(new Uint8Array(2954).fill(1), 'byte'); }, 'Byte 模式再多 1 个字节就被拒绝');

/* ── 4. 中文与边界样本 ── */
console.log('\n【中文 UTF-8 边界】');
assertEqual(makeQr('汉'.repeat(984), 'byte').segments[0].getLength(), 2952, '984 个汉字 = 2,952 字节，可以放下');
assertThrows(function () { makeQr('汉'.repeat(985), 'byte'); }, '985 个汉字 = 2,955 字节，放不下');
assertEqual(makeQr('汉'.repeat(983) + 'abcd', 'byte').segments[0].getLength(), 2953, '983 个汉字 + 4 个 ASCII 字节 = 2,953 字节，刚好满载');

/* ── 5. 用 QR 库反查四档纠错容量表 ── */
console.log('\n【Version 40 容量表反查】');
const modeSeeds = {
  numeric: ['1', 'numeric', 8000],
  alphanumeric: ['A', 'alphanumeric', 5000],
  bytes: ['a', 'byte', 4000],
  utf8Hanzi: ['汉', 'byte', 1500]
};
for (const row of E.EC_CAPACITIES) {
  const actual = {};
  for (const key of Object.keys(modeSeeds)) {
    actual[key] = findMaxLength(row.level, modeSeeds[key][1], modeSeeds[key][0], modeSeeds[key][2]);
  }
  assertEqual(actual.numeric, row.numeric, row.level + ' 级数字上限 = ' + row.numeric);
  assertEqual(actual.alphanumeric, row.alphanumeric, row.level + ' 级字母数字上限 = ' + row.alphanumeric);
  assertEqual(actual.bytes, row.bytes, row.level + ' 级字节上限 = ' + row.bytes);
  assertEqual(actual.utf8Hanzi, row.utf8Hanzi, row.level + ' 级 UTF-8 汉字上限 = ' + row.utf8Hanzi);
}

/* ── 6. Version 40 结构元数据 ── */
console.log('\n【矩阵结构】');
const letterQr = makeQr(E.LETTER_PAYLOAD, 'byte');
assertEqual(letterQr.version, 40, '信件二维码版本为 40');
assertEqual(letterQr.modules.size, 177, '信件二维码边长 177');
assertEqual(letterQr.segments.length, 1, '信件只使用 1 个 Byte 段，避免额外段头');
assertEqual(letterQr.segments[0].mode.id, 'Byte', '信件确实采用 Byte 模式');
assertEqual(letterQr.segments[0].getLength(), 2953, '信件段长为 2,953 字节');
let reserved = 0;
for (let i = 0; i < letterQr.modules.reservedBit.length; i += 1) {
  if (letterQr.modules.reservedBit[i]) reserved += 1;
}
assertEqual(reserved, 1681, '矩阵里恰有 1,681 个功能图形模块');
assertEqual(177 * 177 - reserved, 29648, '留下 29,648 个信息模块');
assertEqual(makeQr(numeric, 'numeric').modules.size, 177, '数字满载样本同样是 177 × 177');
assertEqual(makeQr(alnum, 'alphanumeric').modules.size, 177, '字母数字满载样本同样是 177 × 177');
assertEqual(makeQr(deterministic, 'byte').modules.size, 177, '随机字节满载样本同样是 177 × 177');

/* ── 7. 版本容量阶梯 ── */
console.log('\n【容量阶梯】');
for (const step of E.VERSION_LADDER) {
  assertEqual(4 * step.version + 17, step.side, 'Version ' + step.version + ' 边长 = ' + step.side);
  const actual = findMaxLength('L', 'byte', 'a', step.bytes + 1, step.version);
  assertEqual(actual, step.bytes, 'Version ' + step.version + ' 的 L 级字节容量 = ' + step.bytes);
}
const version40 = makeQr('a'.repeat(2953), 'byte');
assertEqual(version40.version, 40, '2,953 字节样本为 Version 40');
assertThrows(function () {
  QRCode.create('a'.repeat(2953), { version: 39, errorCorrectionLevel: 'L' });
}, '2,953 字节装不进 Version 39');

/* ── 8. 字节 / 十六进制 / 格式化工具 ── */
console.log('\n【工具函数】');
assertEqual(E.formatNumber(0), '0', 'formatNumber(0)');
assertEqual(E.formatNumber(999), '999', 'formatNumber(999)');
assertEqual(E.formatNumber(2953), '2,953', 'formatNumber(2953)');
assertEqual(E.formatNumber(1234567), '1,234,567', 'formatNumber(1234567)');
for (const sample of ['', 'abc', '汉字', 'QR 二维码', '😀 emoji 测试', 'aé中😀']) {
  assertEqual(E.utf8ByteLength(sample), Buffer.byteLength(sample, 'utf8'), 'UTF-8 字节数一致：' + JSON.stringify(sample));
  assertEqual(E.bytesToHex(E.utf8Encode(sample)), Buffer.from(sample, 'utf8').toString('hex').toUpperCase(), 'UTF-8 编码一致：' + JSON.stringify(sample));
}
const dump = E.formatHexDump(Uint8Array.from([0x00, 0x41, 0x7f, 0xff]), { width: 16 });
assert(dump.includes('0000  00 41 7F FF'), '十六进制转储带偏移与两位大写字节');
assert(dump.includes('|.A..            |'), '十六进制转储右侧只显示可打印 ASCII');
const shortDump = E.formatHexDump(deterministic, { width: 16, maxBytes: 32 });
assert(shortDump.includes('还有 2,921 字节未展开'), '十六进制截断预览提示剩余字节数');
assert(E.compareBytes(Uint8Array.from([1, 2, 3]), [1, 2, 3]), 'compareBytes 对相同序列返回 true');
assert(!E.compareBytes(Uint8Array.from([1, 2, 3]), [1, 2, 4]), 'compareBytes 对不同字节返回 false');
assert(!E.compareBytes(Uint8Array.from([1, 2]), [1, 2, 3]), 'compareBytes 对不同长度返回 false');

/* ── 9. SVG 导出 ── */
console.log('\n【SVG 导出】');
const svg = E.buildSvg(letterQr.modules, {
  margin: 4,
  moduleSize: 16,
  dark: '#14110c',
  light: '#f4ebd9',
  title: 'Test <QR> & "symbol"'
});
const expectedRuns = countHorizontalRuns(letterQr.modules);
const actualRuns = (svg.match(/M\d+ \d+h\d+v1h-\d+z/g) || []).length;
assert(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg '), 'SVG 以 XML 声明和 svg 根节点开头');
assert(svg.endsWith('</svg>\n'), 'SVG 以闭合标签结束');
assert(svg.includes('viewBox="0 0 185 185"'), 'SVG 视口含四周 4 格静区（185 × 185）');
assert(svg.includes('width="2960" height="2960"'), 'moduleSize=16 时导出 2,960 × 2,960');
assert(svg.includes('shape-rendering="crispEdges"'), 'SVG 使用 crispEdges 保持模块锐利');
assert(svg.includes('<title>Test &lt;QR&gt; &amp; &quot;symbol&quot;</title>'), 'SVG 标题正确做 XML 转义');
assert(svg.includes('fill="#f4ebd9"'), 'SVG 背景使用指定浅色');
assert(svg.includes('fill="#14110c"'), 'SVG 模块使用指定深色');
assertEqual(actualRuns, expectedRuns, 'SVG 路径段数与矩阵的暗色水平连续段一一对应');
assertEqual((svg.match(/<path /g) || []).length, 1, 'SVG 只用一条路径绘制模块');
assert(!/NaN|undefined/.test(svg), 'SVG 中没有 NaN 或 undefined');
const svgDefault = E.buildSvg(letterQr.modules, {});
assert(svgDefault.includes('width="1480" height="1480"'), '默认 moduleSize=8 导出 1,480 × 1,480');

console.log('\n═══════════════════════════════════════');
console.log('  通过 ' + passed + ' 项，失败 ' + failed + ' 项');
console.log('═══════════════════════════════════════\n');

if (failed > 0) process.exitCode = 1;
