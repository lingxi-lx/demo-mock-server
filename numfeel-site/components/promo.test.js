/**
 * promo 纯逻辑单元测试（Node 直接运行，无测试框架）。
 * 运行：node components/promo.test.js
 * 只测纯函数，不测 DOM。
 */
var promo = require('./promo.js');

var passed = 0;
var failed = 0;

function assert(condition, msg) {
  if (condition) {
    passed++;
    console.log('\u2705 ' + msg);
  } else {
    failed++;
    console.error('\u274c ' + msg);
  }
}

function assertEqual(actual, expected, msg) {
  assert(actual === expected, msg + ' (got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected) + ')');
}

var OFFERS = promo.OFFERS;

// ── computePrefix ───────────────────────────────────────────
assertEqual(promo.computePrefix('/pages/benfords-law.html'), '../', '单文件页前缀 ../');
assertEqual(promo.computePrefix('/pages/sample-inference/index.html'), '../../', '目录页前缀 ../../');
assertEqual(promo.computePrefix('/index.html'), '', '首页前缀为空');
assertEqual(promo.computePrefix(null), '', 'null 输入容错');

// ── deriveSlug（必须与 NFTrack / zhihu-link 同规则） ────────
assertEqual(promo.deriveSlug('/pages/benfords-law.html'), 'benfords-law', '单文件页面推导 slug');
assertEqual(promo.deriveSlug('/pages/sample-inference/'), 'sample-inference', '目录结尾推导 slug');
assertEqual(promo.deriveSlug('/pages/sample-inference/index.html'), 'sample-inference', '目录 index.html 推导 slug');
assertEqual(promo.deriveSlug('/pages/Ai-Tools-Value.html'), 'ai-tools-value', 'slug 统一转小写');
assertEqual(promo.deriveSlug('/pages/ai-tools-value'), 'ai-tools-value', 'clean URL 推导 slug');
assertEqual(promo.deriveSlug('/'), null, '根路径无 slug');
assertEqual(promo.deriveSlug('/pages/index.html'), null, 'pages 下的 index.html 不算 demo');
assertEqual(promo.deriveSlug('/pages/foo.bar.html'), null, '非法文件名无 slug');
assertEqual(promo.deriveSlug(null), null, 'null 输入容错');

// ── 物料配置自检 ───────────────────────────────────────────
assertEqual(OFFERS.length, 2, '两条物料：AI 办公 + 云产品');
assertEqual(OFFERS[0].id, 'workbuddy', '第一条是 AI 办公（默认）');
assertEqual(OFFERS[1].id, 'cloud', '第二条是云产品');
OFFERS.forEach(function(offer) {
  assert(offer.url.indexOf('https://cloud.tencent.com/act/cps/redirect') === 0, offer.id + ' 用腾讯云官方 CPS 跳转');
  assert(offer.url.indexOf('cps_key=98a7051c059c797936ef03f35455e2c5') !== -1, offer.id + ' 保留 cps_key');
  assert(offer.title && offer.title.length > 0, offer.id + ' 标题非空');
  assert(Array.isArray(offer.lines), offer.id + ' lines 必须是数组（可以为空）');
  assert(offer.art && offer.art.indexOf('images/') === 0, offer.id + ' 有创意图');
  assert(offer.tab && offer.tabIcon, offer.id + ' 有 tab 标题和图标');
  assert(offer.tab.length <= 6, offer.id + ' tab 标题够短（侧栏 280px）');
});
assertEqual(OFFERS[0].url.indexOf('redirect=6871') !== -1, true, 'AI 物料指向 6871');
assertEqual(OFFERS[1].url.indexOf('redirect=2446') !== -1, true, '云产品物料指向 2446');
assert(OFFERS[0].url !== OFFERS[1].url, '两条物料链接不同（归属分开算）');

// ── isKnownOffer ───────────────────────────────────────────
assertEqual(promo.isKnownOffer('cloud', OFFERS), true, '已知物料');
assertEqual(promo.isKnownOffer('nope', OFFERS), false, '未知物料');
assertEqual(promo.isKnownOffer(null, OFFERS), false, 'null 物料');
assertEqual(promo.isKnownOffer('cloud', null), false, '物料表缺失容错');

// ── resolveOffer：默认选择 ─────────────────────────────────
var plain = promo.resolveOffer('benfords-law', null, OFFERS);
assertEqual(plain.id, 'workbuddy', '普通页面默认 AI 办公');
assertEqual(plain.title, OFFERS[0].title, '普通页面用默认标题');

var home = promo.resolveOffer(null, null, OFFERS);
assertEqual(home.id, 'workbuddy', '首页（无 slug）默认 AI 办公');

// 页面主题指定
var ai = promo.resolveOffer('ai-tools-value', null, OFFERS);
assertEqual(ai.id, 'workbuddy', 'AI 主题页默认 AI 办公');
assertEqual(ai.title, OFFERS[0].title, '文案永远用物料原文，不做页面级改写');

var cloudPage = promo.resolveOffer('rpc-chain', null, OFFERS);
assertEqual(cloudPage.id, 'cloud', '服务器主题页默认云产品');
assertEqual(cloudPage.title, OFFERS[1].title, '服务器主题页同样用物料原文');

var silentCloudPage = promo.resolveOffer('sqlite-lab', null, OFFERS);
assertEqual(silentCloudPage.id, 'cloud', '只改默认物料的页面也生效');
assertEqual(silentCloudPage.title, OFFERS[1].title, '文案用物料默认文案');

// 读者上次的选择优先于页面主题
var saved = promo.resolveOffer('ai-tools-value', 'cloud', OFFERS);
assertEqual(saved.id, 'cloud', '读者上次选了云产品，AI 主题页也尊重读者选择');
assertEqual(saved.title, OFFERS[1].title, '读者选择优先，文案仍是原文');

assertEqual(promo.resolveOffer('ai-tools-value', 'bogus', OFFERS).id, 'workbuddy', '非法保存值被忽略，回落到页面默认');
assertEqual(promo.resolveOffer('unknown-page', 'cloud', OFFERS).id, 'cloud', '未知页面也能用读者保存的选择');
assertEqual(promo.resolveOffer('unknown-page', null, OFFERS).id, 'workbuddy', '未知页面回落到第一条');
assertEqual(promo.resolveOffer(null, null, []).id, 'workbuddy', '空物料表回落到内置 OFFERS');

// 返回的是副本：改返回值不能污染配置
var mutable = promo.resolveOffer('benfords-law', null, OFFERS);
mutable.lines[0] = '被改坏了';
assertEqual(OFFERS[0].lines[0] === '被改坏了', false, 'resolveOffer 返回文案副本，不污染配置');

// ── buildHref：CPS 链接必须原样输出 ────────────────────────
assertEqual(promo.buildHref(OFFERS[0].url), OFFERS[0].url, '投放链接原样返回');
assertEqual(promo.buildHref(OFFERS[1].url), OFFERS[1].url, '云产品链接原样返回');
assertEqual(promo.buildHref(undefined), '', '空链接返回空串');

// ── isDismissed ────────────────────────────────────────────
var now = 1700000000000;
var day = 24 * 60 * 60 * 1000;
assertEqual(promo.isDismissed(0, now, 7), false, '没关闭过 = 未关闭');
assertEqual(promo.isDismissed(null, now, 7), false, 'null 时间戳 = 未关闭');
assertEqual(promo.isDismissed(now, now, 7), true, '刚关闭 = 已关闭');
assertEqual(promo.isDismissed(now - 6 * day, now, 7), true, '6 天前关闭 = 仍在免打扰期');
assertEqual(promo.isDismissed(now - 8 * day, now, 7), false, '8 天前关闭 = 免打扰期已过');

// ── shouldRender ───────────────────────────────────────────
var homeCtx = { isHome: true, hasRail: true, dismissed: false };
var detailCtx = { isHome: false, hasRail: true, dismissed: false };
assertEqual(promo.shouldRender('band', homeCtx), true, '首页出 band');
assertEqual(promo.shouldRender('rail', homeCtx), false, '首页不出侧栏卡（移动端会顶到首屏）');
assertEqual(promo.shouldRender('inline', homeCtx), false, '首页不出 inline（由 band 承担）');
assertEqual(promo.shouldRender('rail', detailCtx), true, '详情页出侧栏卡');
assertEqual(promo.shouldRender('inline', detailCtx), true, '详情页出 inline');
assertEqual(promo.shouldRender('band', detailCtx), false, '详情页不出 band');
assertEqual(promo.shouldRender('rail', { isHome: false, hasRail: false, dismissed: false }), false, '没有侧栏就不出侧栏卡');
assertEqual(promo.shouldRender('inline', { isHome: false, hasRail: true, dismissed: true }), false, '关闭后不再出 inline');
assertEqual(promo.shouldRender('unknown', detailCtx), false, '未知槽位不投放');
assertEqual(promo.shouldRender('rail', null), false, 'ctx 缺失不投放');

// ── trackProps ─────────────────────────────────────────────
var props = promo.trackProps('inline', 'benfords-law', 'cloud');
assertEqual(props.promo, 'tencent-cloud', '埋点带投放标识');
assertEqual(props.slot, 'inline', '埋点带槽位');
assertEqual(props.offer, 'cloud', '埋点带物料 id');
assertEqual(props.demo, 'benfords-law', '埋点带 demo slug');
assertEqual('demo' in promo.trackProps('band', null, 'workbuddy'), false, '首页埋点不带 demo 字段');
['rail', 'inline', 'band'].forEach(function(slot) {
  assert(slot.length <= 64, '槽位 ' + slot + ' 满足 props 长度限制');
});
OFFERS.forEach(function(offer) {
  assert(offer.id.length <= 64, '物料 id ' + offer.id + ' 满足 props 长度限制');
});

// ── 配置自检 ───────────────────────────────────────────────
assertEqual(typeof promo.CONFIG.enabled, 'boolean', '有全站开关 CONFIG.enabled（撤广告改 false）');
assertEqual(promo.CONFIG.enabled, true, '默认开启投放');
assertEqual(promo.CONFIG.dismissDays, 7, '关闭后免打扰 7 天');
assertEqual(promo.CONFIG.offers === OFFERS, true, 'CONFIG.offers 指向同一份物料表');
assertEqual(promo.STORAGE_KEYS.dismiss, 'nf_promo_dismiss', '关闭态存储 key 稳定');
assertEqual(promo.STORAGE_KEYS.offer, 'nf_promo_offer', '读者选择存储 key 稳定');

// ── 页面上下文表自检 ───────────────────────────────────────
var ctxTable = promo.CONTEXT;
assert(Object.keys(ctxTable).length >= 10, '上下文表至少覆盖 10 个页面');
Object.keys(ctxTable).forEach(function(slugKey) {
  assert(/^[a-z0-9][a-z0-9-]{0,63}$/.test(slugKey), slugKey + ' 是合法 slug（能匹配 deriveSlug 结果）');
  assert(promo.isKnownOffer(ctxTable[slugKey], OFFERS), slugKey + ' 映射到已知物料');
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);
