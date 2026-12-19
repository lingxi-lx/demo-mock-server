/* ─────────────────────────────────────────────────────────────
   极限二维码 · 页面交互
   只负责 DOM、Canvas、下载和本地自检；容量与字节逻辑都在 engine.js。
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const E = window.QRMaxEngine;
  if (!E) {
    console.error('QRMaxEngine 未加载');
    return;
  }

  const COLORS = Object.freeze({
    dark: '#14110c',
    light: '#f4ebd9',
    mapBg: '#140e0a',
    functionOn: '#ef7a4c',
    functionOff: 'rgba(239, 122, 76, 0.27)',
    dataOn: '#e3b35c',
    dataOff: 'rgba(227, 179, 92, 0.17)',
    rawOn: '#f2e4cf'
  });
  const QUIET_MODULES = 4;
  const EXPORT_MODULE_PX = 16;
  const SCAN_TOTAL_MODULES = 185;

  /** 四种满载样本的界面文案（不放入任何用户输入）。 */
  const MODE_UI = Object.freeze({
    letter: {
      label: '满格信',
      short: '2,953 B',
      title: '一封写到容量尽头的信',
      desc: '1,128 个字符，UTF-8 编码后恰好 2,953 字节。手机扫出来可以直接读。',
      specMode: 'BYTE · UTF-8',
      specContent: 'LETTER · 1,128 字符',
      specPayload: '2,953 / 2,953 B',
      heroNote: '默认展品：一封 1,128 个字符的信，UTF-8 恰好 2,953 字节',
      modalLabel: '满格信 · 2,953 B',
      readerTitle: '直接读这封信',
      readerMeta: '2,953 B · UTF-8',
      readerLabelClosed: '查看正文',
      readerLabelOpen: '收起正文',
      copyLabel: '复制正文',
      copyDone: '已复制全文：1,128 个字符 · 2,953 字节',
      checkBytes: '2,953 B',
      checkDesc: '读出 2,953 字节，与原文逐字节相同。手机扫出来就是那封 1,128 个字符的信。',
      svgMeta: '2953 bytes',
      isCode: false
    },
    numeric: {
      label: '纯数字',
      short: '7,089 位',
      title: '把自然数连写到 7,089 位',
      desc: '从 1 开始把自然数挨个连起来，截取前 7,089 位。只允许 0–9，每 3 位只花 10 bit，所以「字数」最多。',
      specMode: 'NUMERIC',
      specContent: 'DIGITS · 7,089 位',
      specPayload: '7,089 / 7,089 位',
      heroNote: '当前展品：自然数连写的前 7,089 位，纯数字模式的字数上限',
      modalLabel: '纯数字 · 7,089 位',
      readerTitle: '7,089 位自然数连写',
      readerMeta: '7,089 位 · NUMERIC',
      readerLabelClosed: '查看数字',
      readerLabelOpen: '收起数字',
      copyLabel: '复制数字',
      copyDone: '已复制 7,089 位数字',
      checkBytes: '7,089 位',
      checkDesc: '读出 7,089 位数字，与生成的数字串逐字节相同。',
      svgMeta: '7089 digits',
      isCode: true
    },
    alphanumeric: {
      label: '字母数字',
      short: '4,296 字符',
      title: '把 45 个字符的字母表写到尽头',
      desc: '大写字母、数字、空格和 9 个符号；4,296 个字符，每 2 个字符 11 bit，单段 Alphanumeric 编码。',
      specMode: 'ALPHANUMERIC',
      specContent: 'TEXT · 4,296 字符',
      specPayload: '4,296 / 4,296 字符',
      heroNote: '当前展品：45 字符集里的 4,296 个字符，Alphanumeric 模式上限',
      modalLabel: '字母数字 · 4,296 字符',
      readerTitle: '4,296 个字母数字字符',
      readerMeta: '4,296 字符 · ALPHANUMERIC',
      readerLabelClosed: '查看文本',
      readerLabelOpen: '收起文本',
      copyLabel: '复制文本',
      copyDone: '已复制 4,296 个字符',
      checkBytes: '4,296 字符',
      checkDesc: '读出 4,296 个字符，与生成的字母数字串逐字节相同。',
      svgMeta: '4296 characters',
      isCode: true
    },
    random: {
      label: '随机字节',
      short: '2,953 B',
      title: '把 23,624 个比特换成随机数',
      desc: '由浏览器密码学随机源生成的 2,953 个均匀随机字节。原始熵 23,624 bit；手机可能显示成乱码或空白，这是正常的。',
      specMode: 'BYTE · RANDOM',
      specContent: 'BINARY · 2,953 B',
      specPayload: '2,953 / 2,953 B',
      heroNote: '当前展品：2,953 个 CSPRNG 随机字节，23,624 bit 原始熵',
      modalLabel: '随机字节 · 2,953 B',
      readerTitle: '2,953 个随机字节 · 十六进制',
      readerMeta: '2,953 B · BINARY',
      readerLabelClosed: '查看十六进制',
      readerLabelOpen: '收起十六进制',
      copyLabel: '复制十六进制',
      copyDone: '已复制 5,906 个十六进制字符（2,953 字节）',
      checkBytes: '2,953 B',
      checkDesc: '读出 2,953 个原始字节，与刚生成的随机字节逐字节相同。它不是可读 UTF-8，手机可能显示乱码或空白，这是正常的。',
      svgMeta: '2953 random bytes',
      isCode: true
    }
  });

  const state = {
    mode: 'letter',
    payloads: Object.create(null),
    randomBatch: 0,
    readerOpen: false,
    fullRandomHex: false,
    anatomyView: 'function',
    checkSeq: 0,
    checkTimer: 0,
    redrawRaf: 0,
    lastFocus: null,
    toastTimer: 0
  };

  let dom = null;

  /**
   * 按 id 取 DOM 节点。
   * @param {string} id 元素 id。
   * @returns {HTMLElement|null} 对应节点。
   */
  function byId(id) {
    return document.getElementById(id);
  }

  /**
   * 安全上报行为事件：NFTrack 未加载或失败都不影响页面。
   * @param {string} event 事件名。
   * @param {Object} props 只包含短字符串/数字/布尔值的属性。
   */
  function track(event, props) {
    try {
      if (window.NFTrack && typeof window.NFTrack.track === 'function') {
        window.NFTrack.track(event, props || {});
      }
    } catch (err) {
      /* 埋点失败不影响页面 */
    }
  }

  /**
   * 是否开启了“减少动态效果”。
   * @returns {boolean} 用户是否偏好减少动效。
   */
  function reduceMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /**
   * 收集页面节点并缓存。
   * @returns {Object} 节点字典。
   */
  function collectDom() {
    const tabs = Array.prototype.slice.call(document.querySelectorAll('.qm-tab'));
    return {
      qrFrame: byId('qrFrame'),
      qrCanvas: byId('qrCanvas'),
      specimen: byId('specimen'),
      specMode: byId('specMode'),
      specContent: byId('specContent'),
      specPayload: byId('specPayload'),
      heroNote: byId('heroNote'),
      tabs: tabs,
      tabList: byId('payloadTabs'),
      payloadTitle: byId('payloadTitle'),
      payloadDesc: byId('payloadDesc'),
      rerollRandomBtn: byId('rerollRandomBtn'),
      toggleReaderBtn: byId('toggleReaderBtn'),
      toggleReaderLabel: byId('toggleReaderLabel'),
      copyPayloadBtn: byId('copyPayloadBtn'),
      copyPayloadLabel: byId('copyPayloadLabel'),
      readerPanel: byId('readerPanel'),
      readerTitle: byId('readerTitle'),
      readerMeta: byId('readerMeta'),
      readerText: byId('readerText'),
      readerFoot: byId('readerFoot'),
      openZoomBtn: byId('openZoomBtn'),
      downloadPngBtn: byId('downloadPngBtn'),
      downloadSvgBtn: byId('downloadSvgBtn'),
      checkReadBtn: byId('checkReadBtn'),
      modeFactsGrid: byId('modeFactsGrid'),
      ecTableBody: byId('ecTableBody'),
      versionLadder: byId('versionLadder'),
      anatomyCanvas: byId('anatomyCanvas'),
      anatomyLegend: byId('anatomyLegend'),
      anatomyNote: byId('anatomyNote'),
      segBtns: Array.prototype.slice.call(document.querySelectorAll('.qm-seg-btn')),
      selfCheck: byId('selfCheck'),
      checkTitle: byId('checkTitle'),
      checkDesc: byId('checkDesc'),
      checkVersion: byId('checkVersion'),
      checkBytes: byId('checkBytes'),
      checkMatch: byId('checkMatch'),
      checkTime: byId('checkTime'),
      checkAnnounce: byId('checkAnnounce'),
      modal: byId('qrModal'),
      modalBackdrop: document.querySelector('.qm-modal-backdrop'),
      modalFrame: document.querySelector('.qm-modal-frame'),
      closeZoomBtn: byId('closeZoomBtn'),
      modalQrCanvas: byId('modalQrCanvas'),
      modalModeLabel: byId('modalModeLabel'),
      modalDownloadPngBtn: byId('modalDownloadPngBtn'),
      modalDownloadSvgBtn: byId('modalDownloadSvgBtn'),
      toast: byId('qmToast')
    };
  }

  /**
   * 取得或生成某种满载样本（含 QR 对象与原始字节）。
   * @param {string} id 样本 id：letter / numeric / alphanumeric / random。
   * @returns {{id: string, kind: string, data: string|Uint8Array, qrMode: string, bytes: Uint8Array, showQr: Object}} 样本定义。
   */
  function ensurePayload(id) {
    if (state.payloads[id]) return state.payloads[id];
    if (!MODE_UI[id]) throw new Error('未知载荷模式：' + id);

    let def;
    if (id === 'letter') {
      def = { kind: 'text', data: E.LETTER_PAYLOAD, qrMode: 'byte' };
    } else if (id === 'numeric') {
      def = { kind: 'text', data: E.buildNumericPayload(), qrMode: 'numeric' };
    } else if (id === 'alphanumeric') {
      def = { kind: 'text', data: E.buildAlphanumericPayload(), qrMode: 'alphanumeric' };
    } else {
      if (!state.randomBatch) state.randomBatch = 1;
      def = { kind: 'bytes', data: E.makeRandomBytes(E.LIMITS.maxBytes), qrMode: 'byte' };
    }

    def.id = id;
    def.bytes = E.payloadToBytes(def);
    def.showQr = window.QRCode.create(
      [{ data: def.data, mode: def.qrMode }],
      { version: E.LIMITS.version, errorCorrectionLevel: E.LIMITS.errorCorrection }
    );
    if (!def.showQr || def.showQr.version !== E.LIMITS.version || def.showQr.modules.size !== E.LIMITS.modulesPerSide) {
      throw new Error('二维码没有生成在 Version 40');
    }
    state.payloads[id] = def;
    return def;
  }

  /**
   * 按模块像素尺寸把 QR 矩阵画到 canvas：纯双色、无渐变、无装饰。
   * @param {HTMLCanvasElement} canvas 目标画布。
   * @param {Object} qr qrcode 库生成的 QR 对象。
   * @param {number} modulePx 每个模块的像素数。
   * @param {number} [quietModules=4] 四周静区的模块数。
   */
  function drawQrAt(canvas, qr, modulePx, quietModules) {
    const margin = typeof quietModules === 'number' ? quietModules : QUIET_MODULES;
    const px = Math.max(1, Math.round(modulePx));
    const size = qr.modules.size;
    const total = size + margin * 2;
    const data = qr.modules.data;

    canvas.width = total * px;
    canvas.height = total * px;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = COLORS.light;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = COLORS.dark;

    for (let row = 0; row < size; row += 1) {
      const base = row * size;
      let col = 0;
      while (col < size) {
        if (!data[base + col]) {
          col += 1;
          continue;
        }
        const start = col;
        while (col < size && data[base + col]) col += 1;
        ctx.fillRect((start + margin) * px, (row + margin) * px, (col - start) * px, px);
      }
    }
  }

  /**
   * 给 HERO 二维码挑一个在可用宽度内、每模块为整数设备像素的尺寸。
   * 放不下 2 设备像素/模块时退回原来的流体宽度 + 向上取整的整数备份。
   * @param {number} availableCss 码框可用的 CSS 宽度。
   * @returns {{modulePx: number, cssSize: number, exact: boolean}} HERO 渲染规格。
   */
  function getHeroSpec(availableCss) {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const availableDevice = Math.max(1, availableCss * dpr);
    const modulePx = Math.floor(availableDevice / SCAN_TOTAL_MODULES);
    if (modulePx >= 2) {
      return {
        modulePx: modulePx,
        cssSize: (SCAN_TOTAL_MODULES * modulePx) / dpr,
        exact: true
      };
    }
    return {
      modulePx: Math.max(2, Math.ceil(availableDevice / SCAN_TOTAL_MODULES)),
      cssSize: availableCss,
      exact: false
    };
  }

  /**
   * 绘制 HERO 主二维码。
   */
  function drawHeroQr() {
    if (!dom || !dom.qrCanvas) return;
    const ui = MODE_UI[state.mode];
    const def = ensurePayload(state.mode);
    const specimenStyle = window.getComputedStyle(dom.specimen);
    const specimenInner = dom.specimen.clientWidth
      - parseFloat(specimenStyle.paddingLeft || '0')
      - parseFloat(specimenStyle.paddingRight || '0');
    const availableCss = specimenInner > 0 ? specimenInner : (dom.qrFrame.clientWidth || 520);
    const spec = getHeroSpec(availableCss);
    dom.qrFrame.style.width = spec.cssSize >= availableCss - 0.5 ? '100%' : spec.cssSize + 'px';
    drawQrAt(dom.qrCanvas, def.showQr, spec.modulePx, QUIET_MODULES);
    dom.qrCanvas.setAttribute('aria-label', '当前二维码：Version 40-L，' + ui.label + '，' + ui.short);
    dom.qrFrame.setAttribute('aria-label', '点击放大当前二维码：' + ui.label);
  }

  /**
   * 计算放大扫码弹层（也是页内自检）的像素规格。
   * 每模块使用整数个设备像素：画布宽高都是 185 × modulePx，CSS 宽度设为
   * (185 × modulePx) / dpr，使显示设备像素与画布像素 1:1，避免非整数缩放把细格糊掉。
   * @returns {{modulePx: number, cssSize: number, dpr: number, exact: boolean}} 渲染规格。
   */
  function getScanSpec() {
    const viewportW = Math.max(240, window.innerWidth || 1280);
    const viewportH = Math.max(240, window.innerHeight || 800);
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    let availableCss;
    if (viewportW <= 700) {
      // 移动端弹层铺满屏幕：宽度几乎全给二维码，高度扣掉标题、提示与按钮。
      availableCss = Math.min(viewportW - 4, Math.max(200, viewportH - 170), 740);
    } else {
      const panelMax = Math.min(viewportW - 32, 810);
      const maxByWidth = Math.max(200, panelMax - 48);
      const maxByHeight = Math.max(200, viewportH * 0.98 - 180);
      availableCss = Math.min(maxByWidth, maxByHeight, 740);
    }

    const maxModules = Math.max(2, Math.floor((740 * dpr) / SCAN_TOTAL_MODULES));
    const byWidth = Math.floor((availableCss * dpr) / SCAN_TOTAL_MODULES);
    const modulePx = Math.min(byWidth, maxModules);
    if (modulePx >= 2) {
      return {
        modulePx: modulePx,
        cssSize: (SCAN_TOTAL_MODULES * modulePx) / dpr,
        dpr: dpr,
        exact: true
      };
    }

    // 极小视口（例如 320px、DPR 1）保底：避免二维码大到超出屏幕；
    // 此时按 2 设备像素/模块校验编码本身，页面仍提示可保存 PNG 后扫码。
    return {
      modulePx: 2,
      cssSize: Math.max(185, Math.floor(availableCss)),
      dpr: dpr,
      exact: false
    };
  }

  /**
   * 绘制弹层里的放大二维码：画布像素与最终显示设备像素 1:1。
   */
  function drawModalQr() {
    if (!dom || dom.modal.hidden) return;
    const def = ensurePayload(state.mode);
    const spec = getScanSpec();
    dom.modalFrame.style.width = spec.cssSize + 'px';
    drawQrAt(dom.modalQrCanvas, def.showQr, spec.modulePx, QUIET_MODULES);
    dom.modalQrCanvas.setAttribute('aria-label', '放大后的二维码：Version 40-L，' + MODE_UI[state.mode].label);
  }

  /**
   * 绘制“解剖图”：朱砂色标出功能图形，金色标出承载码字的信息区。
   */
  function drawAnatomy() {
    if (!dom || !dom.anatomyCanvas) return;
    const def = ensurePayload(state.mode);
    const qr = def.showQr;
    const size = qr.modules.size;
    const data = qr.modules.data;
    const reserved = qr.modules.reservedBit;
    const wrapper = dom.anatomyCanvas.parentElement;
    const cssSize = (wrapper && wrapper.clientWidth) || 460;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cell = Math.max(2, Math.ceil((cssSize * dpr) / size));

    dom.anatomyCanvas.width = size * cell;
    dom.anatomyCanvas.height = size * cell;
    const ctx = dom.anatomyCanvas.getContext('2d', { alpha: false });
    const view = state.anatomyView;
    ctx.fillStyle = COLORS.mapBg;
    ctx.fillRect(0, 0, dom.anatomyCanvas.width, dom.anatomyCanvas.height);

    for (let row = 0; row < size; row += 1) {
      const base = row * size;
      for (let col = 0; col < size; col += 1) {
        const index = base + col;
        const bit = Boolean(data[index]);
        if (view === 'raw') {
          if (!bit) continue;
          ctx.fillStyle = COLORS.rawOn;
        } else if (reserved[index]) {
          ctx.fillStyle = bit ? COLORS.functionOn : COLORS.functionOff;
        } else {
          ctx.fillStyle = bit ? COLORS.dataOn : COLORS.dataOff;
        }
        ctx.fillRect(col * cell, row * cell, cell, cell);
      }
    }

    dom.anatomyCanvas.setAttribute(
      'aria-label',
      view === 'raw'
        ? '当前二维码的原始模块矩阵，不含静区'
        : '当前二维码的解剖图：朱砂色为功能图形，金色为承载数据与纠错码字的信息区'
    );
  }

  /**
   * 更新解剖图下方的图例。
   */
  function updateAnatomyLegend() {
    if (!dom || !dom.anatomyLegend) return;
    if (state.anatomyView === 'raw') {
      dom.anatomyLegend.innerHTML = '<span><i class="qm-swatch qm-swatch-raw"></i>信息区里值为 1 的模块</span><span>深色底 = 0 · 不含静区</span>';
      dom.anatomyNote.textContent = '这是二维码去掉静区后的原始模块矩阵：深色格为 1，浅色格为 0，共 177 × 177 格。';
    } else {
      dom.anatomyLegend.innerHTML = '<span><i class="qm-swatch qm-swatch-fn"></i>功能图形 <b>1,681</b> 格</span><span><i class="qm-swatch qm-swatch-data"></i>信息区 <b>29,648</b> 格 = 29,648 bit</span>';
      dom.anatomyNote.textContent = '朱砂色只负责让镜头认出网格；金色区域才是承载数据与纠错码字的地方。';
    }
  }

  /**
   * 切换解剖图视角。
   * @param {string} view function 或 raw。
   */
  function setAnatomyView(view) {
    if (view !== 'function' && view !== 'raw') return;
    state.anatomyView = view;
    dom.segBtns.forEach(function (btn) {
      const active = btn.dataset.view === view;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    updateAnatomyLegend();
    drawAnatomy();
  }

  /**
   * 生成静态区块：模式卡片、纠错容量表、版本阶梯。
   */
  function renderStatic() {
    dom.modeFactsGrid.innerHTML = E.MODE_FACTS.map(function (fact) {
      return '<article class="qm-mode-card' + (fact.hot ? ' is-hot' : '') + '">' +
        '<div class="qm-mode-top"><span class="qm-mode-tag">' + fact.tag + '</span><span class="qm-mode-badge">' + fact.badge + '</span></div>' +
        '<div class="qm-mode-value"><strong>' + E.formatNumber(fact.value) + '</strong><span>' + fact.unit + '</span></div>' +
        '<p>' + fact.desc + '</p>' +
        '</article>';
    }).join('');

    dom.ecTableBody.innerHTML = E.EC_CAPACITIES.map(function (row) {
      return '<tr' + (row.hot ? ' class="is-active"' : '') + '>' +
        '<td>' + row.level + '</td>' +
        '<td>' + row.recovery + '</td>' +
        '<td>' + E.formatNumber(row.numeric) + '</td>' +
        '<td>' + E.formatNumber(row.alphanumeric) + '</td>' +
        '<td>' + E.formatNumber(row.bytes) + '</td>' +
        '<td>' + E.formatNumber(row.utf8Hanzi) + '</td>' +
        '</tr>';
    }).join('');

    dom.versionLadder.innerHTML = E.VERSION_LADDER.map(function (step) {
      const percent = Math.max(0.58, (step.bytes / E.LIMITS.maxBytes) * 100).toFixed(2);
      return '<div class="qm-lad-row' + (step.version === 40 ? ' is-max' : '') + '">' +
        '<div class="qm-lad-name"><b>V' + step.version + '</b><span>' + step.side + ' × ' + step.side + '</span></div>' +
        '<div class="qm-lad-track" aria-hidden="true"><span class="qm-lad-fill" style="width:' + percent + '%"></span></div>' +
        '<div class="qm-lad-val">' + E.formatNumber(step.bytes) + '<small>B</small></div>' +
        '</div>';
    }).join('');
  }

  /**
   * 渲染正文预览里的内容；不写 innerHTML 到用户输入，只写入本地静态文本。
   */
  function renderReaderContent() {
    const def = ensurePayload(state.mode);
    if (state.mode === 'letter') {
      dom.readerText.className = 'qm-reader-text';
      dom.readerText.textContent = def.data;
      dom.readerFoot.innerHTML = '<span>1,128 个字符 · UTF-8 · 恰好 2,953 字节</span><span>手机扫出来就是这封信的全文</span>';
    } else if (state.mode === 'numeric') {
      dom.readerText.className = 'qm-reader-text is-code';
      dom.readerText.textContent = def.data;
      dom.readerFoot.innerHTML = '<span>7,089 位 · 从 1 连写的自然数截断</span><span>单段 Numeric 编码 · 0–9</span>';
    } else if (state.mode === 'alphanumeric') {
      dom.readerText.className = 'qm-reader-text is-code';
      dom.readerText.textContent = def.data;
      dom.readerFoot.innerHTML = '<span>4,296 个字符 · 45 字符集</span><span>单段 Alphanumeric 编码 · 每 2 字符 11 bit</span>';
    } else {
      dom.readerText.className = 'qm-reader-text is-code';
      if (state.fullRandomHex) {
        dom.readerText.textContent = E.bytesToHex(def.data, '');
        dom.readerFoot.innerHTML = '<span>完整 2,953 字节 · 纯十六进制 5,906 字符，可手动全选复制</span><span>第 ' + state.randomBatch + ' 批随机字节 · 23,624 bit 原始熵</span>';
      } else {
        dom.readerText.textContent = E.formatHexDump(def.data, { width: 16, maxBytes: 512 });
        dom.readerFoot.innerHTML = '<span>前 512 字节的十六进制转储 · 完整 2,953 字节请扫码或下载</span><span>第 ' + state.randomBatch + ' 批随机字节 · 23,624 bit 原始熵</span>';
      }
    }
    dom.readerText.scrollTop = 0;
  }

  /**
   * 把当前状态同步到标题、标签、标本铭牌与阅读区。
   */
  function renderModeUI() {
    const ui = MODE_UI[state.mode];

    dom.tabs.forEach(function (tab) {
      const active = tab.dataset.mode === state.mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    dom.specMode.textContent = ui.specMode;
    dom.specContent.textContent = ui.specContent;
    dom.specPayload.textContent = ui.specPayload;
    dom.heroNote.textContent = ui.heroNote;
    dom.payloadTitle.textContent = ui.title;
    dom.payloadDesc.textContent = ui.desc;

    dom.readerPanel.hidden = !state.readerOpen;
    dom.toggleReaderBtn.setAttribute('aria-expanded', state.readerOpen ? 'true' : 'false');
    dom.toggleReaderLabel.textContent = state.readerOpen ? ui.readerLabelOpen : ui.readerLabelClosed;
    const fullRandom = state.mode === 'random' && state.fullRandomHex;
    dom.readerTitle.textContent = fullRandom ? '2,953 个随机字节 · 完整十六进制' : ui.readerTitle;
    dom.readerMeta.textContent = fullRandom ? '2,953 B · HEX' : ui.readerMeta;
    dom.copyPayloadLabel.textContent = ui.copyLabel;
    dom.rerollRandomBtn.hidden = state.mode !== 'random';
    dom.modalModeLabel.textContent = ui.modalLabel;

    renderReaderContent();
  }

  /**
   * 切换满载样本：重画二维码、解剖图，并触发新的本地解码自检。
   * @param {string} id 目标样本 id。
   */
  function selectMode(id) {
    if (!MODE_UI[id] || id === state.mode) return;
    try {
      ensurePayload(id);
    } catch (err) {
      console.error(err);
      showToast('生成二维码失败：' + (err && err.message ? err.message : '未知错误'));
      return;
    }
    state.fullRandomHex = false;
    state.mode = id;
    renderModeUI();
    drawHeroQr();
    drawAnatomy();
    if (!dom.modal.hidden) drawModalQr();
    scheduleSelfCheck();
    track('qr_mode', { mode: id });
  }

  /**
   * 换一批随机字节（只在随机模式下有效）。
   */
  function rerollRandom() {
    if (state.mode !== 'random') return;
    try {
      delete state.payloads.random;
      state.randomBatch += 1;
      ensurePayload('random');
    } catch (err) {
      console.error(err);
      showToast('生成随机字节失败，请重试');
      return;
    }
    state.fullRandomHex = false;
    renderModeUI();
    drawHeroQr();
    drawAnatomy();
    if (!dom.modal.hidden) drawModalQr();
    scheduleSelfCheck();
    showToast('已换一批 2,953 个随机字节');
    track('qr_reroll', { batch: state.randomBatch });
  }

  /**
   * 设置正文预览的展开/收起，并可选滚动到预览位置。
   * @param {boolean} open 是否展开。
   * @param {boolean} [scroll=false] 是否滚动到预览。
   */
  function setReaderOpen(open, scroll) {
    state.readerOpen = Boolean(open);
    renderModeUI();
    if (state.readerOpen && scroll) {
      window.requestAnimationFrame(function () {
        dom.readerPanel.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
      });
    }
  }

  /**
   * 更新自检面板的“检查中”状态。
   */
  function setCheckingState() {
    dom.selfCheck.dataset.state = 'checking';
    dom.checkTitle.textContent = '正在按扫码像素校验当前二维码…';
    dom.checkDesc.textContent = '按「放大扫一扫」的实际显示像素绘制一份副本，用 jsQR 本地解码，不上传任何内容。';
    dom.checkVersion.textContent = '—';
    dom.checkBytes.textContent = '—';
    dom.checkMatch.textContent = '—';
    dom.checkTime.textContent = '—';
    dom.checkAnnounce.textContent = '';
  }

  /**
   * 调度一次异步本地解码自检（不阻塞当前点击的渲染）。
   */
  function scheduleSelfCheck() {
    const runId = state.checkSeq + 1;
    state.checkSeq = runId;
    window.clearTimeout(state.checkTimer);
    setCheckingState();
    state.checkTimer = window.setTimeout(function () {
      runSelfCheck(runId);
    }, 70);
  }

  /**
   * 用与「放大扫一扫」完全相同的像素规格（整数设备像素/模块）绘制离屏副本，
   * 交给 jsQR 解码，并与原始字节比对。
   * @param {number} runId 本次自检序号，用于丢弃过期结果。
   */
  function runSelfCheck(runId) {
    if (runId !== state.checkSeq) return;
    const modeAtStart = state.mode;
    let def;
    try {
      def = ensurePayload(modeAtStart);
    } catch (err) {
      return;
    }

    const start = (window.performance && typeof window.performance.now === 'function') ? window.performance.now() : Date.now();
    let outcome = null;
    let failure = '本地解码库没有返回结果';

    try {
      if (typeof window.jsQR !== 'function') {
        failure = 'jsQR 没有加载，无法在页内自检';
      } else {
        const spec = getScanSpec();
        const checkCanvas = document.createElement('canvas');
        drawQrAt(checkCanvas, def.showQr, spec.modulePx, QUIET_MODULES);
        const ctx = checkCanvas.getContext('2d', { willReadFrequently: true });
        const image = ctx.getImageData(0, 0, checkCanvas.width, checkCanvas.height);
        const result = window.jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
        if (!result) {
          failure = 'jsQR 没有从像素中还原出二维码';
        } else {
          const decoded = new Uint8Array(result.binaryData || []);
          outcome = {
            version: result.version,
            byteLength: decoded.length,
            match: E.compareBytes(decoded, def.bytes)
          };
        }
      }
    } catch (err) {
      failure = err && err.message ? err.message : '解码过程出现异常';
    }

    if (runId !== state.checkSeq || state.mode !== modeAtStart) return;

    const end = (window.performance && typeof window.performance.now === 'function') ? window.performance.now() : Date.now();
    const elapsed = Math.max(1, Math.round(end - start));
    const ui = MODE_UI[state.mode];

    if (outcome && outcome.version === E.LIMITS.version && outcome.match) {
      dom.selfCheck.dataset.state = 'ok';
      dom.checkTitle.textContent = '解码成功：与原文逐字节一致';
      dom.checkDesc.textContent = ui.checkDesc;
      dom.checkVersion.textContent = '40 · 177×177';
      dom.checkBytes.textContent = ui.checkBytes;
      dom.checkMatch.textContent = '逐字节一致';
      dom.checkTime.textContent = elapsed + ' ms';
      dom.checkAnnounce.textContent = '本地解码成功，与原文逐字节一致，' + ui.checkBytes + '。';
    } else {
      dom.selfCheck.dataset.state = 'fail';
      dom.checkTitle.textContent = '本地解码没有通过';
      dom.checkDesc.textContent = outcome && !outcome.match
        ? '解码出的字节与原文有差异，请重新生成一次，或保存 PNG/SVG 后扫码。'
        : failure + '（不影响保存 PNG/SVG 后扫码）';
      dom.checkVersion.textContent = outcome ? String(outcome.version) : '—';
      dom.checkBytes.textContent = outcome ? E.formatNumber(outcome.byteLength) + ' B' : '—';
      dom.checkMatch.textContent = '未通过';
      dom.checkTime.textContent = elapsed + ' ms';
      dom.checkAnnounce.textContent = '本地解码未通过：' + (dom.checkDesc.textContent || '请保存 PNG 或 SVG 后扫码。');
    }
  }

  /**
   * 弹层打开时把背景中的所有顶层节点设为 inert，关闭时只恢复本次设置过的节点。
   * 这样读屏虚拟光标和 Tab 键都不会跑到背景页面里。
   * @param {boolean} shouldInert 是否禁用背景。
   */
  function setBackgroundInert(shouldInert) {
    const children = Array.prototype.slice.call(document.body.children);
    children.forEach(function (el) {
      if (el === dom.modal || el === dom.toast) return;
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'LINK') return;
      if (shouldInert) {
        if (!el.inert) {
          el.inert = true;
          el.dataset.qmInert = '1';
        }
      } else if (el.dataset && el.dataset.qmInert === '1') {
        el.inert = false;
        delete el.dataset.qmInert;
      }
    });
  }

  /**
   * 打开放大扫码弹层。
   */
  function openZoom(event) {
    if (!dom.modal.hidden) return;
    state.lastFocus = event && event.currentTarget && typeof event.currentTarget.focus === 'function'
      ? event.currentTarget
      : document.activeElement;
    dom.modal.hidden = false;
    document.body.classList.add('qm-modal-open');
    setBackgroundInert(true);
    drawModalQr();
    window.requestAnimationFrame(function () {
      drawModalQr();
      dom.closeZoomBtn.focus({ preventScroll: true });
    });
    track('qr_zoom', { mode: state.mode });
  }

  /**
   * 关闭放大扫码弹层并把焦点还给触发元素。
   */
  function closeZoom() {
    if (dom.modal.hidden) return;
    dom.modal.hidden = true;
    document.body.classList.remove('qm-modal-open');
    setBackgroundInert(false);
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
      state.lastFocus.focus({ preventScroll: true });
    }
    state.lastFocus = null;
  }

  /**
   * 弹层打开时把 Tab 焦点留在弹层里，Escape 关闭。
   * @param {KeyboardEvent} event 键盘事件。
   */
  function handleGlobalKeydown(event) {
    if (dom.modal.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeZoom();
      return;
    }
    if (event.key !== 'Tab') return;

    const focusable = Array.prototype.slice.call(
      dom.modal.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')
    ).filter(function (el) { return el.offsetParent !== null; });
    if (!focusable.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!dom.modal.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /**
   * 触发浏览器下载。
   * @param {Blob} blob 文件内容。
   * @param {string} filename 文件名。
   */
  function downloadBlob(blob, filename) {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /**
   * 导出 2,960 × 2,960 的纯二维码 PNG（16px/模块 + 4 格静区）。
   */
  function downloadPng() {
    const modeAtStart = state.mode;
    let def;
    try {
      def = ensurePayload(modeAtStart);
    } catch (err) {
      showToast('PNG 导出失败，请刷新页面重试');
      return;
    }

    const canvas = document.createElement('canvas');
    drawQrAt(canvas, def.showQr, EXPORT_MODULE_PX, QUIET_MODULES);
    const filename = 'qr-max-' + modeAtStart + '-2960.png';
    const finish = function (blob) {
      if (!blob) {
        showToast('PNG 生成失败，请重试');
        return;
      }
      downloadBlob(blob, filename);
      track('qr_download', { mode: modeAtStart, format: 'png' });
      showToast('已保存 2960 × 2960 高清 PNG（含 4 格静区）');
    };

    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(finish, 'image/png');
    } else {
      try {
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        track('qr_download', { mode: modeAtStart, format: 'png' });
        showToast('已保存 2960 × 2960 高清 PNG（含 4 格静区）');
      } catch (err) {
        showToast('PNG 生成失败，请重试');
      }
    }
  }

  /**
   * 导出 2,960 × 2,960、含 4 格静区的单路径纯矢量 SVG。
   */
  function downloadSvg() {
    let def;
    try {
      def = ensurePayload(state.mode);
    } catch (err) {
      showToast('SVG 导出失败，请刷新页面重试');
      return;
    }

    const ui = MODE_UI[state.mode];
    const svg = E.buildSvg(def.showQr.modules, {
      margin: QUIET_MODULES,
      moduleSize: EXPORT_MODULE_PX,
      dark: COLORS.dark,
      light: COLORS.light,
      title: 'QR Code Version 40-L · ' + ui.label + ' · ' + ui.svgMeta
    });
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'qr-max-' + state.mode + '-vector.svg');
    track('qr_download', { mode: state.mode, format: 'svg' });
    showToast('已保存矢量 SVG（2960 × 2960，含 4 格静区）');
  }

  /**
   * 复制文本到剪贴板，优先用 Clipboard API，失败时退回 execCommand。
   * @param {string} text 要复制的文本。
   * @returns {Promise<void>} 完成或拒绝。
   */
  function copyText(text) {
    function fallback() {
      return new Promise(function (resolve, reject) {
        let ta = null;
        try {
          ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.top = '-9999px';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          ta.setSelectionRange(0, ta.value.length);
          const ok = document.execCommand('copy');
          if (ok) resolve();
          else reject(new Error('execCommand copy failed'));
        } catch (err) {
          reject(err);
        } finally {
          if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
        }
      });
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(fallback);
    }
    return fallback();
  }

  /**
   * 复制当前样本正文；随机字节复制为无分隔的十六进制字符串。
   */
  function copyCurrentPayload() {
    const modeAtStart = state.mode;
    const ui = MODE_UI[modeAtStart];
    let def;
    try {
      def = ensurePayload(modeAtStart);
    } catch (err) {
      showToast('复制失败，请刷新页面重试');
      return;
    }

    const isRandom = modeAtStart === 'random';
    const text = isRandom ? E.bytesToHex(def.data, '') : def.data;
    copyText(text).then(function () {
      showToast(ui.copyDone);
      track('qr_copy', { mode: modeAtStart });
    }).catch(function () {
      if (state.mode !== modeAtStart) {
        showToast('复制失败，请重试');
        return;
      }
      if (isRandom) {
        state.fullRandomHex = true;
        renderModeUI();
      }
      setReaderOpen(true);
      showToast(isRandom ? '复制失败，已展开完整十六进制，可手动选择复制' : '复制失败，已在正文预览里展开，可手动复制');
    });
  }

  /**
   * 显示底部轻提示。
   * @param {string} message 提示文案。
   */
  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add('is-show');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      dom.toast.classList.remove('is-show');
    }, 2600);
  }

  /**
   * 布局或 DPR 变化时重画三块 canvas（用 rAF 合并连续调用）。
   */
  function scheduleRedraw() {
    if (state.redrawRaf) return;
    state.redrawRaf = window.requestAnimationFrame(function () {
      state.redrawRaf = 0;
      drawHeroQr();
      drawAnatomy();
      if (!dom.modal.hidden) drawModalQr();
    });
  }

  /**
   * 键盘左右方向键在四个样本之间切换。
   * @param {KeyboardEvent} event 键盘事件。
   */
  function handleTabKeys(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const currentIndex = dom.tabs.findIndex(function (tab) { return tab.dataset.mode === state.mode; });
    if (currentIndex < 0) return;
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (currentIndex + delta + dom.tabs.length) % dom.tabs.length;
    event.preventDefault();
    dom.tabs[nextIndex].focus();
    selectMode(dom.tabs[nextIndex].dataset.mode);
  }

  /**
   * 绑定所有事件。
   */
  function bindEvents() {
    dom.tabs.forEach(function (tab) {
      tab.addEventListener('click', function () { selectMode(tab.dataset.mode); });
    });
    dom.tabList.addEventListener('keydown', handleTabKeys);

    dom.openZoomBtn.addEventListener('click', openZoom);
    dom.qrFrame.addEventListener('click', openZoom);
    dom.closeZoomBtn.addEventListener('click', closeZoom);
    dom.modalBackdrop.addEventListener('click', closeZoom);
    document.addEventListener('keydown', handleGlobalKeydown);

    dom.downloadPngBtn.addEventListener('click', downloadPng);
    dom.modalDownloadPngBtn.addEventListener('click', downloadPng);
    dom.downloadSvgBtn.addEventListener('click', downloadSvg);
    dom.modalDownloadSvgBtn.addEventListener('click', downloadSvg);

    dom.copyPayloadBtn.addEventListener('click', copyCurrentPayload);
    dom.rerollRandomBtn.addEventListener('click', rerollRandom);

    dom.toggleReaderBtn.addEventListener('click', function () {
      const next = !state.readerOpen;
      setReaderOpen(next, next);
      track('qr_reader', { mode: state.mode, open: next });
    });
    dom.checkReadBtn.addEventListener('click', function () {
      setReaderOpen(true, true);
      track('qr_reader', { mode: state.mode, open: true, from: 'selfcheck' });
    });

    dom.segBtns.forEach(function (btn) {
      btn.addEventListener('click', function () { setAnatomyView(btn.dataset.view); });
    });

    window.addEventListener('resize', scheduleRedraw, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(scheduleRedraw);
      observer.observe(dom.qrFrame);
      observer.observe(dom.specimen);
      observer.observe(dom.anatomyCanvas.parentElement);
      observer.observe(dom.modalQrCanvas.parentElement);
    }
  }

  /**
   * 页面入口：准备静态内容、默认样本与首屏绘制。
   */
  function init() {
    dom = collectDom();
    if (!dom.qrCanvas || !dom.qrFrame) return;
    if (typeof window.QRCode === 'undefined') {
      console.error('qrcode.min.js 未加载，无法生成二维码');
      return;
    }

    renderStatic();
    bindEvents();
    ensurePayload('letter');
    updateAnatomyLegend();
    renderModeUI();

    window.requestAnimationFrame(function () {
      drawHeroQr();
      drawAnatomy();
      scheduleSelfCheck();
      scheduleRedraw();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
