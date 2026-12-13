/**
 * NFPromo — 赞助位统一投放组件（腾讯云 CPS，两条物料 + tab 切换）。
 *
 * 设计原则（与 header.js / zhihu-link.js 保持一致）：
 * - 由 header.js 全局注入，所有页面自动具备能力，**不需要逐页改动**。
 * - 只占「页面读完之后」的位置，绝不插到首屏交互之前（AGENTS.md「首屏可见核心交互」）。
 * - 任何一步失败都静默跳过，绝不影响 demo 主流程、绝不阻塞渲染。
 *
 * 两条物料（OFFERS），读者自己切：
 *   workbuddy  AI 办公工作台 —— 默认，适合关心 AI 工具的人
 *   cloud      云服务器/数据库/COS/CDN/短信特惠 —— 没有 AI 场景、想买机器的人
 * 「AI 用不上，但我想要台服务器」这种读者，靠切 tab 接住，比硬塞一条 AI 物料有效。
 *
 * 三个槽位（slot）：
 *   rail   详情页右侧 sticky 侧栏第三张卡（≥1281px 可见，复用 .rail-card 样式）
 *   inline 详情页「继续探索」之后的横向赞助卡（全设备可见，可关闭，7 天内不再出现）
 *   band   首页「精选」行之后的横幅（全设备可见）
 *
 * 曝光/点击/切 tab 都通过 window.NFTrack 上报（同时镜像 umami），用来算每个槽位、
 * 每条物料、每个 demo 的 CTR——收益数据靠它说话。
 */
(function(global) {
  'use strict';

  // ── 投放物料 ──────────────────────────────────────────────────────────

  /**
   * 两条 CPS 物料。`url` 一律用带 cps_key 的官方跳转，决定佣金归属，
   * 不要追加/重排 query（分槽位归因靠自家埋点，不靠对方链接）。
   */
  var OFFERS = [
    {
      id: 'workbuddy',
      tab: 'AI 办公',
      tabIcon: 'ti-sparkles',
      // 文案直接用腾讯云给的原文：WorkBuddy 全场景 AI 办公工作台，团队旗舰版低至 198 元/月
      title: 'WorkBuddy 全场景 AI 办公工作台',
      lines: ['团队旗舰版低至 198 元/月'],
      cta: '查看详情',
      url: 'https://cloud.tencent.com/act/cps/redirect?redirect=6871&cps_key=98a7051c059c797936ef03f35455e2c5&from=console',
      shortUrl: 'https://curl.qcloud.com/UIZUxhyZ',
      art: 'images/workbuddy/banner.jpg',
      artAlt: '腾讯云 WorkBuddy 全场景 AI 办公工作台'
    },
    {
      id: 'cloud',
      tab: '云产品特惠',
      tabIcon: 'ti-server',
      // 文案直接用腾讯云给的原文：云服务器、云数据库、COS、CDN、短信等云产品特惠热卖中
      title: '云服务器、云数据库、COS、CDN、短信等云产品特惠热卖中',
      lines: [],
      cta: '查看详情',
      url: 'https://cloud.tencent.com/act/cps/redirect?redirect=2446&cps_key=98a7051c059c797936ef03f35455e2c5&from=console',
      shortUrl: 'https://curl.qcloud.com/IC5PkPY7',
      art: 'images/tencent-cloud/banner.jpg',
      artAlt: '腾讯云：云服务器、云数据库、COS、CDN、短信等云产品特惠热卖中'
    }
  ];

  var CONFIG = {
    /** 全站开关：改成 false 三个槽位全部消失，不用删代码 */
    enabled: true,
    /**
     * 卡片顶部的灰字标签。必须同时写清「谁投的」和「是广告」：
     * 手机端不显示创意图，品牌只剩这一行能看见，别删「腾讯云」。
     */
    kicker: '赞助 · 腾讯云 · 广告',
    /** 关闭横卡后的免打扰天数 */
    dismissDays: 7,
    offers: OFFERS
  };

  /**
   * 按页面主题挑选**默认**展示哪条物料（读者切过 tab 之后以读者的选择为准）。
   * 值就是 OFFERS 里的 id：AI 主题页默认 workbuddy，服务器/数据库/网络主题页默认 cloud。
   * 这里只管「先给谁看」，**不改文案**——文案一律用腾讯云给的原文，别在这编。
   */
  var CONTEXT = {
    // AI 主题页
    'ai-tools-value': 'workbuddy',
    'subscription-audit': 'workbuddy',
    'scaling-law': 'workbuddy',
    'opus5-prompt-leak': 'workbuddy',

    // 服务器 / 数据库 / 网络主题页：读者本来就在跟机器和账单打交道
    'rpc-chain': 'cloud',
    'cascade-failure': 'cloud',
    'sqlite-lab': 'cloud',
    'sqlite-rag-lab': 'cloud',
    'uuid-collision-lab': 'cloud',
    'crud-race': 'cloud',
    'seckill-lab': 'cloud',
    'dns-resolve': 'cloud',
    'idle-heartbeat': 'cloud',
    'websocket-transport': 'cloud',
    'http-binary-vs-text': 'cloud',
    'amdahls-law': 'cloud'
  };

  var STORAGE_KEYS = {
    dismiss: 'nf_promo_dismiss',
    offer: 'nf_promo_offer'
  };
  var SHELL_EVENT = 'nf:shell-ready';
  var RELATED_EVENT = 'nf:related-ready';
  /** related-footer 是异步 fetch 后才插的，等不到就兜底插到容器末尾 */
  var RELATED_FALLBACK_MS = 1800;

  // ── 纯函数（不碰 DOM，可被 Node 测试直接 require） ─────────────────────

  /**
   * 由 pathname 推导到站点根目录的相对前缀，规则与 header.js 完全一致。
   * @param {string} pathname location.pathname
   * @returns {string} '' | '../' | '../../'
   */
  function computePrefix(pathname) {
    if (typeof pathname !== 'string') {
      return '';
    }
    var idx = pathname.indexOf('/pages/');
    if (idx === -1) {
      return '';
    }
    var depth = pathname.slice(idx + '/pages/'.length).split('/').length;
    return depth >= 2 ? '../../' : '../';
  }

  /**
   * 依次剔除 `.html`、`index.html`、末尾斜杠，得到 demo slug，与 NFTrack / zhihu-link.js 同规则。
   * @param {string} pathname location.pathname
   * @returns {string|null}
   */
  function deriveSlug(pathname) {
    if (typeof pathname !== 'string') {
      return null;
    }
    var idx = pathname.indexOf('/pages/');
    if (idx === -1) {
      return null;
    }
    var rest = pathname.slice(idx + '/pages/'.length);
    if (!rest || rest === 'index.html') {
      return null;
    }
    var slug = rest.indexOf('/') !== -1
      ? rest.slice(0, rest.indexOf('/'))
      : rest.replace(/\.html$/, '');
    slug = slug.toLowerCase();
    return /^[a-z0-9][a-z0-9-]{0,63}$/.test(slug) ? slug : null;
  }

  /**
   * 该 id 是否是一条已配置的物料。
   * @param {string} id 物料 id
   * @param {Array<Object>} offers 物料数组
   * @returns {boolean}
   */
  function isKnownOffer(id, offers) {
    if (!id || !Array.isArray(offers)) {
      return false;
    }
    return offers.some(function(offer) {
      return offer.id === id;
    });
  }

  /**
   * 决定这个页面初始展示哪条物料、用哪套文案。
   *
   * 优先级：读者上次切的那条 > 页面主题指定的 > 第一条。
   * 读者自己切过就尊重读者——同一个访客在别的页面选了「云产品」，不该在这里跳回 AI。
   * 返回的文案永远来自 OFFERS 本身，不做任何页面级改写。
   *
   * @param {string|null} slug demo slug（首页为 null）
   * @param {string|null} savedId 上次选择的物料 id
   * @param {Array<Object>} offers 物料数组
   * @param {Object} [context] 页面上下文表，默认用本文件的 CONTEXT
   * @returns {{id:string, offer:Object, title:string, lines:string[]}}
   */
  function resolveOffer(slug, savedId, offers, context) {
    var list = Array.isArray(offers) && offers.length ? offers : OFFERS;
    var table = context || CONTEXT;
    // 上下文表只映射 slug -> 物料 id，不含任何文案
    var preferred = (slug && table && table[slug]) || null;

    var id;
    if (isKnownOffer(savedId, list)) {
      id = savedId;
    } else if (isKnownOffer(preferred, list)) {
      id = preferred;
    } else {
      id = list[0].id;
    }

    var offer = list.filter(function(item) {
      return item.id === id;
    })[0];

    return {
      id: id,
      offer: offer,
      title: offer.title,
      lines: (offer.lines || []).slice()
    };
  }

  /**
   * 关闭态是否仍在有效期内。
   * @param {number} dismissedAt 关闭时间戳（毫秒），0/缺失表示没关过
   * @param {number} now 当前时间戳
   * @param {number} days 免打扰天数
   * @returns {boolean}
   */
  function isDismissed(dismissedAt, now, days) {
    if (!dismissedAt || typeof dismissedAt !== 'number') {
      return false;
    }
    var ttl = (typeof days === 'number' ? days : CONFIG.dismissDays) * 24 * 60 * 60 * 1000;
    return now - dismissedAt < ttl;
  }

  /**
   * 该页该不该出某个槽位：首页只出 band，详情页出 rail + inline。
   * @param {string} slot 'rail' | 'inline' | 'band'
   * @param {{isHome:boolean, hasRail:boolean, dismissed:boolean}} ctx
   * @returns {boolean}
   */
  function shouldRender(slot, ctx) {
    if (!ctx) {
      return false;
    }
    if (slot === 'band') {
      return !!ctx.isHome;
    }
    if (ctx.isHome) {
      return false;
    }
    if (slot === 'rail') {
      return !!ctx.hasRail;
    }
    if (slot === 'inline') {
      return !ctx.dismissed;
    }
    return false;
  }

  /**
   * 埋点参数：slot 必带，offer 必带，slug 可能为空（首页）。
   * @param {string} slot 槽位
   * @param {string|null} slug demo slug
   * @param {string} offerId 物料 id
   * @returns {Object}
   */
  function trackProps(slot, slug, offerId) {
    var props = {promo: 'tencent-cloud', slot: slot, offer: offerId};
    if (slug) {
      props.demo = slug;
    }
    return props;
  }

  /**
   * 投放链接：**原样返回**。
   * CPS 链接里的 cps_key 决定佣金归属，擅自追加/重排 query 有掉归属的风险；
   * 分槽位/分物料归因走自家埋点，不动对方链接。
   * @param {string} url
   * @returns {string}
   */
  function buildHref(url) {
    return typeof url === 'string' ? url : '';
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      CONFIG: CONFIG,
      OFFERS: OFFERS,
      CONTEXT: CONTEXT,
      STORAGE_KEYS: STORAGE_KEYS,
      computePrefix: computePrefix,
      deriveSlug: deriveSlug,
      isKnownOffer: isKnownOffer,
      resolveOffer: resolveOffer,
      isDismissed: isDismissed,
      shouldRender: shouldRender,
      trackProps: trackProps,
      buildHref: buildHref
    };
    return;
  }

  // ── DOM 渲染 ──────────────────────────────────────────────────────────

  var pathname = (global.location && global.location.pathname) || '/';
  var prefix = computePrefix(pathname);
  var slug = deriveSlug(pathname);
  // 与 header.js 的 isHome 判定完全一致：根目录的 index.html（含干净 URL /）
  var currentPage = pathname.split('/').pop() || 'index.html';
  var isHome = currentPage === 'index.html' && pathname.indexOf('/pages/') === -1;

  var mounted = {};
  var relatedTimer = null;
  var railCard = null;

  function esc(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function track(name, slot, offerId) {
    var props = trackProps(slot, slug, offerId);
    try {
      // 进 numfeel-service 的事件表（能按 demo × slot × 物料算 CTR）
      if (global.NFTrack && typeof global.NFTrack.track === 'function') {
        global.NFTrack.track(name, props);
      }
      // 同时镜像到 umami 面板。这几个都是低频事件，不像 press 那样高频，镜像不会打爆看板
      // （见 AGENTS.md「如何给新 demo 加埋点」）。
      if (global.umami && typeof global.umami.track === 'function') {
        global.umami.track(name, props);
      }
    } catch (e) {
      // 埋点失败不影响投放，更不影响页面
    }
  }

  function readSavedOffer() {
    try {
      return global.localStorage.getItem(STORAGE_KEYS.offer);
    } catch (e) {
      return null;
    }
  }

  function saveOffer(id) {
    try {
      global.localStorage.setItem(STORAGE_KEYS.offer, id);
    } catch (e) {
      // ignore
    }
  }

  function currentResolved() {
    return resolveOffer(slug, readSavedOffer(), OFFERS, CONTEXT);
  }

  /** 卡片骨架：三个槽位共用，差别只在有没有创意图、tab 大小。 */
  function buildCardBody() {
    var cards = OFFERS.map(function(offer) {
      return '<button class="nf-promo-tab" type="button" role="tab" data-offer="' + esc(offer.id) + '" aria-selected="false">' +
          '<i class="ti ' + esc(offer.tabIcon) + '"></i>' +
          '<span>' + esc(offer.tab) + '</span>' +
        '</button>';
    }).join('');

    var wrap = document.createElement('div');
    wrap.className = 'nf-promo-body';
    wrap.innerHTML =
      '<span class="nf-promo-kicker">' + esc(CONFIG.kicker) + '</span>' +
      '<div class="nf-promo-tabs" role="tablist" aria-label="切换推广内容">' + cards + '</div>' +
      '<h3 class="nf-promo-title"></h3>' +
      '<div class="nf-promo-lines"></div>' +
      '<a class="nf-promo-cta" target="_blank" rel="sponsored noopener noreferrer" data-nf-promo-cta>' +
        '<span class="nf-promo-cta-text"></span>' +
        '<i class="ti ti-arrow-right"></i>' +
      '</a>';
    return wrap;
  }

  function buildArt() {
    var art = document.createElement('a');
    art.className = 'nf-promo-art';
    art.target = '_blank';
    art.rel = 'sponsored noopener noreferrer';
    art.tabIndex = -1;
    art.setAttribute('data-nf-promo-cta', '');
    art.innerHTML = '<img loading="lazy" decoding="async" width="960" height="540" alt="">';
    return art;
  }

  /**
   * 把某条物料应用到一个卡片实例上（切 tab、初始化都走这里）。
   * @param {Element} card 卡片根节点
   * @param {{id:string, offer:Object, title:string, lines:string[]}} resolved resolveOffer 的结果
   * @returns {void}
   */
  function applyOffer(card, resolved) {
    var offer = resolved.offer;
    var title = card.querySelector('.nf-promo-title');
    var lines = card.querySelector('.nf-promo-lines');
    var cta = card.querySelector('.nf-promo-cta');
    var art = card.querySelector('.nf-promo-art');

    card.setAttribute('data-offer', resolved.id);
    if (title) {
      title.textContent = resolved.title;
    }
    if (lines) {
      lines.innerHTML = resolved.lines.map(function(line) {
        return '<p>' + esc(line) + '</p>';
      }).join('');
    }
    if (cta) {
      cta.href = buildHref(offer.url);
      var label = cta.querySelector('.nf-promo-cta-text');
      if (label) {
        label.textContent = offer.cta;
      }
    }
    if (art) {
      art.href = buildHref(offer.url);
      var img = art.querySelector('img');
      if (img) {
        if (img.getAttribute('src') !== prefix + offer.art) {
          img.src = prefix + offer.art;
        }
        img.alt = offer.artAlt || '';
      }
    }
    card.querySelectorAll('.nf-promo-tab').forEach(function(tab) {
      var active = tab.getAttribute('data-offer') === resolved.id;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.setAttribute('tabindex', active ? '0' : '-1');
    });
  }

  /**
   * 切换物料：所有已挂载的卡片一起切，并记住这次选择。
   * 侧栏卡和底部横卡不共用同一个 DOM 节点，不同步的话滚上去会看到两张卡说法不一致。
   * @param {string} offerId 目标物料 id
   * @param {string} slot 触发切换的槽位（埋点用）
   * @returns {void}
   */
  function switchOffer(offerId, slot) {
    if (!isKnownOffer(offerId, OFFERS)) {
      return;
    }
    saveOffer(offerId);
    document.querySelectorAll('[data-nf-promo-card]').forEach(function(card) {
      applyOffer(card, resolveOffer(slug, offerId, OFFERS, CONTEXT));
    });
    track('promo_tab', slot, offerId);
  }

  function bindTabs(card, slot) {
    var tabs = card.querySelector('.nf-promo-tabs');
    if (!tabs) {
      return;
    }
    tabs.addEventListener('click', function(event) {
      var btn = event.target.closest ? event.target.closest('.nf-promo-tab') : null;
      if (!btn) {
        return;
      }
      event.preventDefault();
      switchOffer(btn.getAttribute('data-offer'), slot);
    });
  }

  function bindTrack(card, slot) {
    card.addEventListener('click', function(event) {
      var target = event.target;
      while (target && target !== card) {
        if (target.hasAttribute && target.hasAttribute('data-nf-promo-cta')) {
          track('promo_click', slot, card.getAttribute('data-offer'));
          return;
        }
        target = target.parentNode;
      }
    });
  }

  function bindView(card, slot) {
    try {
      if (!('IntersectionObserver' in global)) {
        track('promo_view', slot, card.getAttribute('data-offer'));
        return;
      }
      var observer = new global.IntersectionObserver(function(entries) {
        entries.forEach(function(entry) {
          if (entry.isIntersecting) {
            track('promo_view', slot, card.getAttribute('data-offer'));
            observer.disconnect();
          }
        });
      }, {threshold: 0.45});
      observer.observe(card);
    } catch (e) {
      // ignore
    }
  }

  /**
   * 创意图加载失败（图挂了 / 被拦）时，把卡片切成单列，避免右边留一块空白。
   * @param {Element} card 赞助卡
   * @returns {void}
   */
  function bindArtFallback(card) {
    var img = card.querySelector('.nf-promo-art img');
    if (!img) {
      return;
    }
    img.addEventListener('error', function() {
      card.classList.add('nf-promo-noart');
    }, {once: true});
  }

  function mountRail() {
    var rail = document.querySelector('.site-rail');
    if (!rail || document.getElementById('nf-promo-rail')) {
      return false;
    }
    var card = document.createElement('div');
    card.className = 'rail-card nf-promo-rail';
    card.id = 'nf-promo-rail';
    card.setAttribute('data-nf-promo-card', 'rail');
    // 侧栏卡不挂创意图：280px 宽的侧栏塞图会把卡片撑得又高又碎
    card.appendChild(buildCardBody());

    applyOffer(card, currentResolved());
    rail.appendChild(card);
    railCard = card;
    bindTabs(card, 'rail');
    bindTrack(card, 'rail');
    bindView(card, 'rail');
    return true;
  }

  function mountInline() {
    if (mounted.inline) {
      return false;
    }
    var container = document.querySelector('.site-content > .container') ||
                    document.querySelector('.site-content');
    if (!container || document.getElementById('nf-promo-inline')) {
      return false;
    }
    if (!shouldRender('inline', {isHome: isHome, hasRail: true, dismissed: readDismiss()})) {
      mounted.inline = true;
      return false;
    }

    var card = document.createElement('aside');
    card.className = 'nf-promo nf-promo-inline';
    card.id = 'nf-promo-inline';
    card.setAttribute('aria-label', '赞助内容');
    card.setAttribute('data-nf-promo-card', 'inline');
    card.appendChild(buildCardBody());
    // 创意图始终挂进 DOM，窄屏由 CSS（@media max-width:900px）隐藏：
    // 只在挂载时判断一次宽度的话，页面在窄窗口/预览面板里打开、之后被拉宽，图就永远补不上。
    card.appendChild(buildArt());
    card.insertAdjacentHTML('beforeend',
      '<button class="nf-promo-close" type="button" aria-label="关闭这条赞助内容">×</button>');

    applyOffer(card, currentResolved());

    var related = container.querySelector('.related-footer');
    if (related) {
      related.insertAdjacentElement('afterend', card);
    } else {
      container.appendChild(card);
    }

    bindClose(card);
    bindArtFallback(card);
    bindTabs(card, 'inline');
    bindTrack(card, 'inline');
    bindView(card, 'inline');
    yieldRailToInline(card);
    mounted.inline = true;
    if (relatedTimer) {
      global.clearTimeout(relatedTimer);
      relatedTimer = null;
    }
    return true;
  }

  /**
   * 读完时刻横卡进视野时，把侧栏那张淡出。
   * 同一份物料在同一屏出现两次，观感比收益更亏；横卡离视野后侧栏卡再回来。
   * @param {Element} inlineCard 底部横卡
   * @returns {void}
   */
  function yieldRailToInline(inlineCard) {
    if (!railCard || !('IntersectionObserver' in global)) {
      return;
    }
    try {
      var observer = new global.IntersectionObserver(function(entries) {
        entries.forEach(function(entry) {
          railCard.classList.toggle('nf-promo-tucked', entry.isIntersecting);
        });
      }, {threshold: 0.3});
      observer.observe(inlineCard);
    } catch (e) {
      // ignore
    }
  }

  function mountBand() {
    if (!isHome || document.getElementById('nf-promo-band')) {
      return false;
    }
    var content = document.querySelector('.site-content') || document.body;
    var gallery = content.querySelector('.home-gallery');
    // 首页有 8 个分类、几百张卡片，页脚在 3 万像素之后，贴页脚等于没人看见。
    // 所以默认插在「精选」行之后、分类列表之前（约第一屏末），页脚只做兜底。
    var anchor = (gallery && gallery.querySelector('#categoriesContainer')) || content.querySelector('.footer');

    var card = document.createElement('aside');
    card.className = 'nf-promo nf-promo-band';
    card.id = 'nf-promo-band';
    card.setAttribute('aria-label', '赞助内容');
    card.setAttribute('data-nf-promo-card', 'band');
    card.appendChild(buildCardBody());
    card.appendChild(buildArt());
    applyOffer(card, currentResolved());

    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(card, anchor);
    } else {
      content.appendChild(card);
    }

    bindArtFallback(card);
    bindTabs(card, 'band');
    bindTrack(card, 'band');
    bindView(card, 'band');
    return true;
  }

  function bindClose(card) {
    var btn = card.querySelector('.nf-promo-close');
    if (!btn) {
      return;
    }
    btn.addEventListener('click', function(event) {
      event.preventDefault();
      event.stopPropagation();
      card.remove();
      writeDismiss();
      track('promo_dismiss', 'inline', card.getAttribute('data-offer'));
    });
  }

  // ── 关闭态持久化（localStorage 不可用时静默降级） ──────────────────────

  function readDismiss() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEYS.dismiss);
      return isDismissed(parseInt(raw, 10), Date.now(), CONFIG.dismissDays);
    } catch (e) {
      return false;
    }
  }

  function writeDismiss() {
    try {
      global.localStorage.setItem(STORAGE_KEYS.dismiss, String(Date.now()));
    } catch (e) {
      // ignore
    }
  }

  // ── 启动 ──────────────────────────────────────────────────────────────

  /** 样式按需注入，避免每个页面都加一行 <link>；加载失败只是少点样式，不影响功能。 */
  function ensureStyles() {
    if (document.querySelector('link[data-nf-promo-css]')) {
      return;
    }
    var link = document.createElement('link');
    link.setAttribute('data-nf-promo-css', 'true');
    link.rel = 'stylesheet';
    link.href = prefix + 'components/promo.css';
    document.head.appendChild(link);
  }

  function mountAll() {
    try {
      if (CONFIG.enabled === false) {
        return;
      }
      if (isHome) {
        mountBand();
        return;
      }
      mountRail();
      // 「继续探索」是异步 fetch 之后才插进容器的。这里必须等它到位再插赞助卡，
      // 否则赞助卡会排在它前面，读者刚看完正文先撞上广告，观感最差。
      if (document.querySelector('.related-footer')) {
        mountInline();
        return;
      }
      document.addEventListener(RELATED_EVENT, mountInline, {once: true});
      // 兜底：related-footer 因分类匹配不到 / fetch 失败而没生成时，1.8s 后直接插到容器末尾
      relatedTimer = global.setTimeout(function() {
        relatedTimer = null;
        mountInline();
      }, RELATED_FALLBACK_MS);
    } catch (e) {
      // 投放失败绝不影响页面
    }
  }

  function boot() {
    ensureStyles();
    // header.js 已经挂好壳（含 .site-rail）就直接上，否则等它的自定义事件
    if (document.body && document.body.dataset.headerMounted === 'yes') {
      mountAll();
      return;
    }
    document.addEventListener(SHELL_EVENT, mountAll, {once: true});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, {once: true});
  } else {
    boot();
  }

  global.NFPromo = {
    config: CONFIG,
    offers: OFFERS,
    mountAll: mountAll,
    switchOffer: switchOffer,
    readDismiss: readDismiss,
    writeDismiss: writeDismiss,
    clearDismiss: function() {
      try {
        global.localStorage.removeItem(STORAGE_KEYS.dismiss);
        global.localStorage.removeItem(STORAGE_KEYS.offer);
      } catch (e) {
        // ignore
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
