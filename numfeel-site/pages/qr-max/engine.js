/* ─────────────────────────────────────────────────────────────
   极限二维码 · 纯逻辑层
   不读取 DOM，不发送请求；浏览器和 Node 测试都能直接用。
   ───────────────────────────────────────────────────────────── */
(function (global) {
  'use strict';

  /** QR Code Version 40-L 的各项硬指标（ISO/IEC 18004 Model 2）。 */
  const LIMITS = Object.freeze({
    version: 40,
    errorCorrection: 'L',
    modulesPerSide: 177,
    totalModules: 31329,
    functionModules: 1681,
    infoModules: 29648,
    totalCodewords: 3706,
    dataCodewords: 2956,
    ecCodewords: 750,
    ecBlocks: 25,
    ecPerBlock: 30,
    dataBits: 23648,
    byteModeHeaderBits: 20,
    usableBitsAfterHeader: 23628,
    maxBytes: 2953,
    maxBits: 23624,
    spareBits: 4,
    numericChars: 7089,
    alphanumericChars: 4296,
    utf8HanziCapacity: 984,
    kanjiModeChars: 1817
  });

  /** Version 40 在四个纠错等级下的单段编码上限（汉字按 UTF-8 3 字节计）。 */
  const EC_CAPACITIES = Object.freeze([
    Object.freeze({ level: 'L', recovery: '约 7%', numeric: 7089, alphanumeric: 4296, bytes: 2953, utf8Hanzi: 984, hot: true }),
    Object.freeze({ level: 'M', recovery: '约 15%', numeric: 5596, alphanumeric: 3391, bytes: 2331, utf8Hanzi: 777, hot: false }),
    Object.freeze({ level: 'Q', recovery: '约 25%', numeric: 3993, alphanumeric: 2420, bytes: 1663, utf8Hanzi: 554, hot: false }),
    Object.freeze({ level: 'H', recovery: '约 30%', numeric: 3057, alphanumeric: 1852, bytes: 1273, utf8Hanzi: 424, hot: false })
  ]);

  /** 第 40 版四种模式的上限，用于“同一张码，四种读法”卡片。 */
  const MODE_FACTS = Object.freeze([
    Object.freeze({
      id: 'numeric',
      tag: 'NUMERIC / 数字',
      value: 7089,
      unit: '位',
      badge: '字数最多',
      hot: false,
      desc: '只允许 0–9。每 3 位数字压进 10 bit，所以在「能写多少字」上排第一。'
    }),
    Object.freeze({
      id: 'alphanumeric',
      tag: 'ALPHANUMERIC / 字母数字',
      value: 4296,
      unit: '个字符',
      badge: '45 字符集',
      hot: false,
      desc: '0–9、A–Z、空格和 9 个符号；每 2 个字符 11 bit。'
    }),
    Object.freeze({
      id: 'byte',
      tag: 'BYTE / 字节',
      value: 2953,
      unit: '字节',
      badge: '任意字节最多',
      hot: true,
      desc: '任意 8 bit 字节。2,953 个原始字节占 23,624 个净比特；加上 20 bit 模式头，最后余 4 bit。'
    }),
    Object.freeze({
      id: 'hanzi',
      tag: 'BYTE / UTF-8 中文',
      value: 984,
      unit: '个汉字',
      badge: '3 字节 / 字',
      hot: false,
      desc: '常用汉字在 UTF-8 中占 3 字节，比数字和字母都「贵」。标准里的 Shift_JIS 汉字模式可放 1,817 个日文汉字和假名。'
    })
  ]);

  /** 容量阶梯：Version 40 的边长与 L 级字节模式净容量。 */
  const VERSION_LADDER = Object.freeze([
    Object.freeze({ version: 1, side: 21, bytes: 17 }),
    Object.freeze({ version: 10, side: 57, bytes: 271 }),
    Object.freeze({ version: 20, side: 97, bytes: 858 }),
    Object.freeze({ version: 30, side: 137, bytes: 1732 }),
    Object.freeze({ version: 40, side: 177, bytes: 2953 })
  ]);

  /** Alphanumeric 模式允许的 45 个字符。 */
  const ALNUM_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

  /**
   * 默认展品：一封写给扫描者的信。
   * UTF-8 编码后恰好 2,953 字节（不包含末尾换行）。修改任何字符都会改变容量，
   * 所以 engine.test.js 会同时锁定字节数与 SHA-256，防止悄悄写超或写少。
   */
  const LETTER_PAYLOAD = [
    '写给扫描这张二维码的人',
    '',
    '你好，陌生人。',
    '',
    '你刚刚扫开的，可能是全世界最拥挤的一张二维码。',
    '',
    '它不是一张海报，不是一张名片，背后也没有任何网址。它只有 177 × 177 个黑白格子。若按常见的印刷建议，给每个格子留 0.33 毫米，连同四周的静区，它大约有 6.1 厘米见方。再小，就不保证扫码器还认得它。',
    '',
    '这是 QR Code 的第 40 版，也就是这个标准画下的终点。再往上，没有第 41 版。',
    '',
    '它采用 L 级纠错，只留大约 7% 的冗余。没有 Logo，没有插画，没有第二个二维码。2956 个数据码字共 23648 个比特，其中 20 个比特是模式与长度头；2953 个字节写下这封信，剩下 4 个比特什么也装不下。',
    '',
    '所以，你现在读到的这封信，就是用这张二维码能写出的最长的一封信。',
    '',
    '如果你换一种写法，数字最省空间：7089 位阿拉伯数字可以一次装完；大写字母 A 到 Z、数字和空格、加号、减号、点、斜杠、冒号这些字符，能装 4296 个；用 UTF-8 写汉字，每个字占 3 个字节，所以这张码最多能放下大约 984 个汉字。哪一种更接近「信息量最大」？要看你怎么定义信息：论信息量，2953 个任意字节最多，有 23624 个比特；论字数，7089 位数字最多；论让人读懂，大概还是这封信。',
    '',
    '人们常常把二维码当成一张图片。其实不是。它是一段被排成方阵的比特，外面套着定位图形，再被拆成码字，交给里德-所罗门纠错码看管。你的镜头拍下的不是图案，而是一束光的明暗；解码器先找回三个角上的「回」字，猜出网格的透视和旋转，再一格一格读回 0 和 1，用纠错码修补可能被反光、灰尘和噪点弄坏的部分，最后把它拼成这段文字。',
    '',
    '所以，如果你是在屏幕上扫出这段话的，请记得：方才的某一瞬间，确实有 23624 个比特从这块屏幕出发，穿过空气、经过镜头，落进了你的手机里。没有服务器参与，没有联网请求，也没有隐藏的跳转。这张二维码的全部野心，就是把这 2953 个字节安全送到。',
    '',
    '当然，它也有自己的极限。L 级纠错只能容忍约 7% 的损坏；177 × 177 的格子经不起太重的模糊、太暗的光线和太小的屏幕；二维码也没有校验签名，谁都可以把这张码换掉。容量越大，格子越密，对拍摄条件就越挑剔。这张码已经站在标准的边界上：它把所有的空间都用来装内容，没给现实世界的粗糙留下多少余地。',
    '',
    '所以，请把它放大一点，擦干净镜头，再扫一次。',
    '',
    '这封信写到这里，已经用掉了 2953 个字节里的绝大多数。最后剩下的几个字节，只够说一句：',
    '',
    '你好，谢谢你把这张装满了的二维码，认真地读完。',
    '',
    '—— 一张 177 × 177 的二维码 [2953/2953 字节]'
  ].join('\n');

  /**
   * 千分位格式化。
   * @param {number} value 待格式化的数值。
   * @returns {string} 带千分位的十进制字符串。
   */
  function formatNumber(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /**
   * 计算字符串按 UTF-8 编码后的字节数（不依赖 TextEncoder）。
   * @param {string} text 输入字符串。
   * @returns {number} UTF-8 字节数。
   */
  function utf8ByteLength(text) {
    const str = String(text);
    let bytes = 0;
    for (let i = 0; i < str.length; i += 1) {
      const code = str.charCodeAt(i);
      if (code < 0x80) {
        bytes += 1;
      } else if (code < 0x800) {
        bytes += 2;
      } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
        const next = str.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          bytes += 4;
          i += 1;
        } else {
          bytes += 3;
        }
      } else {
        bytes += 3;
      }
    }
    return bytes;
  }

  /**
   * 把字符串编码为 UTF-8 字节数组。
   * @param {string} text 输入字符串。
   * @returns {Uint8Array} UTF-8 字节。
   */
  function utf8Encode(text) {
    const str = String(text);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    if (typeof Buffer !== 'undefined') {
      return Uint8Array.from(Buffer.from(str, 'utf8'));
    }
    const escaped = unescape(encodeURIComponent(str));
    const out = new Uint8Array(escaped.length);
    for (let i = 0; i < escaped.length; i += 1) out[i] = escaped.charCodeAt(i);
    return out;
  }

  /**
   * 从 1 开始连写自然数，截取前 7,089 位作为纯数字模式满载样本。
   * @returns {string} 恰好 7,089 个数字字符。
   */
  function buildNumericPayload() {
    let out = '';
    let n = 1;
    while (out.length < LIMITS.numericChars) {
      out += String(n);
      n += 1;
    }
    return out.slice(0, LIMITS.numericChars);
  }

  /**
   * 构造 Alphanumeric 模式的 4,296 字符满载样本。
   * @returns {string} 仅由 ALNUM_CHARSET 中字符组成的 4,296 字符字符串。
   */
  function buildAlphanumericPayload() {
    const prefix = 'QR CODE VERSION 40 LEVEL L / CAPACITY 100 PERCENT / 4296 ALPHANUMERIC CHARACTERS / ';
    let out = prefix;
    while (out.length < LIMITS.alphanumericChars) {
      out += ALNUM_CHARSET;
    }
    return out.slice(0, LIMITS.alphanumericChars);
  }

  /**
   * 生成密码学随机字节；浏览器里由 crypto.getRandomValues 提供。
   * @param {number} length 需要的字节数。
   * @param {{getRandomValues: Function}} [cryptoObject] 注入的随机源（测试用）。
   * @returns {Uint8Array} 均匀随机字节。
   */
  function makeRandomBytes(length, cryptoObject) {
    const source = cryptoObject || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!source || typeof source.getRandomValues !== 'function') {
      throw new Error('当前环境不支持 crypto.getRandomValues');
    }
    const out = new Uint8Array(length);
    const chunkSize = 65536;
    for (let offset = 0; offset < length; offset += chunkSize) {
      source.getRandomValues(out.subarray(offset, Math.min(length, offset + chunkSize)));
    }
    return out;
  }

  /**
   * 字节数组转为大写十六进制字符串。
   * @param {Uint8Array|number[]} bytes 字节数组。
   * @param {string} [separator=''] 每字节之间的分隔符。
   * @returns {string} 十六进制字符串。
   */
  function bytesToHex(bytes, separator) {
    const sep = separator || '';
    const list = [];
    for (let i = 0; i < bytes.length; i += 1) {
      list.push((bytes[i] & 0xff).toString(16).padStart(2, '0').toUpperCase());
    }
    return list.join(sep);
  }

  /**
   * 生成带偏移量和 ASCII 侧的十六进制转储。
   * @param {Uint8Array|number[]} bytes 字节数组。
   * @param {{width?: number, maxBytes?: number}} [options] 每行字节数与最大展示字节数。
   * @returns {string} 多行十六进制转储文本。
   */
  function formatHexDump(bytes, options) {
    const opt = options || {};
    const width = opt.width || 16;
    const total = bytes.length;
    const maxBytes = typeof opt.maxBytes === 'number' ? Math.max(0, Math.min(total, opt.maxBytes)) : total;
    const lines = [];
    for (let offset = 0; offset < maxBytes; offset += width) {
      const end = Math.min(maxBytes, offset + width);
      const chunk = [];
      for (let i = offset; i < end; i += 1) chunk.push(bytes[i] & 0xff);
      let hex = chunk.map(function (value) { return value.toString(16).padStart(2, '0').toUpperCase(); }).join(' ');
      hex = hex.padEnd(width * 3 - 1, ' ');
      const ascii = chunk.map(function (value) { return value >= 32 && value < 127 ? String.fromCharCode(value) : '.'; }).join('').padEnd(width, ' ');
      lines.push(offset.toString(16).padStart(4, '0').toUpperCase() + '  ' + hex + '  |' + ascii + '|');
    }
    if (maxBytes < total) {
      lines.push('… 还有 ' + formatNumber(total - maxBytes) + ' 字节未展开');
    }
    return lines.join('\n');
  }

  /**
   * 逐字节比较两个字节序列是否完全相同。
   * @param {Uint8Array|number[]} a 第一个字节序列。
   * @param {Uint8Array|number[]} b 第二个字节序列。
   * @returns {boolean} 长度与每个字节都相同则为 true。
   */
  function compareBytes(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if ((a[i] & 0xff) !== (b[i] & 0xff)) return false;
    }
    return true;
  }

  /**
   * 取一个 payload 定义对应的原始字节（随机字节直接返回，文本按 UTF-8 编码）。
   * @param {{kind: string, data: string|Uint8Array}} payload 载荷定义。
   * @returns {Uint8Array} 原始字节。
   */
  function payloadToBytes(payload) {
    if (!payload) return new Uint8Array(0);
    if (payload.kind === 'bytes') {
      return payload.data instanceof Uint8Array ? payload.data : Uint8Array.from(payload.data);
    }
    return utf8Encode(payload.data);
  }

  /**
   * 转义 XML 文本节点和属性值。
   * @param {string} text 原始文本。
   * @returns {string} 可嵌入 SVG 的文本。
   */
  function escapeXml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * 把一个 QR 模块矩阵画成纯矢量 SVG：背景 + 单条路径，无任何装饰。
   * @param {{size: number, data: Uint8Array|number[]}} modules QR 模块矩阵。
   * @param {{margin?: number, moduleSize?: number, dark?: string, light?: string, title?: string}} [options] 导出选项。
   * @returns {string} 完整 SVG 文档字符串。
   */
  function buildSvg(modules, options) {
    const opt = options || {};
    const margin = typeof opt.margin === 'number' ? opt.margin : 4;
    const moduleSize = opt.moduleSize || 8;
    const dark = opt.dark || '#14110c';
    const light = opt.light || '#f4ebd9';
    const size = modules.size;
    const total = size + margin * 2;
    const pixelSize = total * moduleSize;
    const commands = [];

    for (let row = 0; row < size; row += 1) {
      let col = 0;
      while (col < size) {
        if (!modules.data[row * size + col]) {
          col += 1;
          continue;
        }
        const start = col;
        while (col < size && modules.data[row * size + col]) col += 1;
        const run = col - start;
        commands.push('M' + (start + margin) + ' ' + (row + margin) + 'h' + run + 'v1h-' + run + 'z');
      }
    }

    const title = escapeXml(opt.title || 'QR Code Version 40-L');
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" width="' + pixelSize + '" height="' + pixelSize + '" shape-rendering="crispEdges" role="img" aria-label="' + title + '">',
      '  <title>' + title + '</title>',
      '  <rect width="' + total + '" height="' + total + '" fill="' + light + '"/>',
      '  <path fill="' + dark + '" d="' + commands.join('') + '"/>',
      '</svg>',
      ''
    ].join('\n');
  }

  const api = {
    LIMITS: LIMITS,
    EC_CAPACITIES: EC_CAPACITIES,
    MODE_FACTS: MODE_FACTS,
    VERSION_LADDER: VERSION_LADDER,
    ALNUM_CHARSET: ALNUM_CHARSET,
    LETTER_PAYLOAD: LETTER_PAYLOAD,
    formatNumber: formatNumber,
    utf8ByteLength: utf8ByteLength,
    utf8Encode: utf8Encode,
    buildNumericPayload: buildNumericPayload,
    buildAlphanumericPayload: buildAlphanumericPayload,
    makeRandomBytes: makeRandomBytes,
    bytesToHex: bytesToHex,
    formatHexDump: formatHexDump,
    compareBytes: compareBytes,
    payloadToBytes: payloadToBytes,
    buildSvg: buildSvg
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.QRMaxEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
