# 腾讯云 CPS 赞助位投放说明

站点已经接好一套**配置驱动 + 全局注入**的赞助位，改物料只动 `components/promo.js`，不改任何 demo 页面。
本文说明：现在放在哪、为什么不放在别处、怎么换、怎么算收益。

- 组件：`components/promo.js`（挂载 + 三个槽位 + tab 切换）、`components/promo.css`（样式）
- 本文位置：`components/promo.README.md`（与组件同目录，改物料前先读）
- 测试：`node components/promo.test.js`（纯逻辑，117 条）
- 物料：`images/workbuddy/`（960×540）、`images/tencent-cloud/`（640×343）
- 投放链接：腾讯云官方 CPS 跳转，带 `cps_key`，**不要改参数**

## 两条物料，读者自己切

同一张赞助卡里有 tab：

| 物料 id | tab | 卖给谁 | 落地页 |
| --- | --- | --- | --- |
| `workbuddy` | AI 办公 | 关心 AI 工具、想把办公流程自动化的人 | `redirect=6871` |
| `cloud` | 云产品特惠 | **没有 AI 场景、但想买台服务器/数据库/COS/CDN/短信的人** | `redirect=2446` |

两条文案都是腾讯云给的原文，直接抄，不要改写（写错价格或产品名，出了事是对不上账的）：

```js
// workbuddy
title: 'WorkBuddy 全场景 AI 办公工作台'
lines: ['团队旗舰版低至 198 元/月']

// cloud
title: '云服务器、云数据库、COS、CDN、短信等云产品特惠热卖中'
lines: []
```

加 tab 的理由：只放 AI 物料时，那部分「我不需要 AI，但我需要机器」的读者是纯浪费的曝光。
切 tab 比再塞第二个广告位好——同一块位置，两种需求，页面不变长。

行为约定：
- 默认展示哪条：页面主题决定（`CONTEXT` 表）；读者手动切过之后，**以读者的选择为准**（存 `localStorage: nf_promo_offer`）。
- 同页的侧栏卡与横卡**共用一次选择**，切一次两边同步（`switchOffer()` 会刷新所有 `[data-nf-promo-card]`）。
- 埋点：`promo_tab` 记录「谁从哪条切到哪条」，`promo_click` 带 `offer` 字段，能分别算两条物料的 CTR。

---

## 一、结论：三个位置

| 槽位 | 出现在哪 | 看到的人 | 触发时机 |
| --- | --- | --- | --- |
| `rail` | 全部 demo 详情页右侧 sticky 侧栏，第三张卡 | 桌面端（≥1281px） | 页面壳建好即渲染 |
| `inline` | 详情页「继续探索」**之后**的横向卡 | 全设备（含手机） | 「继续探索」渲染完成后插入 |
| `band` | 首页「精选」行之后、分类列表之前 | 全设备 | 首页壳建好即渲染 |

表格里的三个槽位都会渲染 tab；线上效果与「不要放的位置」见第二节，换文案/换链接见第四节。

**为什么是这三个**：`rail` 抓「正在看内容」的桌面读者（长页面滚动时一直在视野里）；`inline` 抓「这篇看完了」的读者（全场唯一一个共有的读完时刻，且手机也能看到）；`band` 抓首页一次曝光。三个位置合计每页最多 2 个（首页 1 个），不会出现「整页都是广告」。

---

## 二、页面结构决定了能放哪

`components/header.js` 会给所有页面套一层壳（`components/header.js` L122 `boot()`）：

```
.site-stage
├── .site-content        ← 页面原有内容被搬进来
└── .site-rail           ← 桌面端 280px sticky 侧栏
```

加上 `buildRelatedFooter()` 在正文末尾追加的 `.related-footer`（「继续探索」），能用的位置只有四个：

| 候选位置 | 能不能放 | 判断 |
| --- | --- | --- |
| 首屏 / 标题下方 | ❌ | 违反 AGENTS.md「首屏可见核心交互」：读者是来找 demo 的，先给广告会掉跳出率 |
| demo 交互区内部（卡片之间、图表旁） | ❌ | 打断「拖一下→看见结果」的主线，收益远低于掉的那些互动数据 |
| 正文末尾（「继续探索」之后） | ✅ | 读者已经拿到答案，这是唯一不打断任何流程的位置 |
| 侧栏第三张卡 | ✅ | 和站内其它 rail 卡同一套视觉，滚动时常驻，不抢占内容 |
| 首页分类列表之前 | ✅ | 首页只有一个入口页的作用，一条横幅不伤结构（放在页脚等于没人看见，见下） |
| 导航栏 | ❌ | 导航是工具，塞推广会让整站看起来像导流站，也挡了「排行榜/博客」的入口 |
| 搜索中 / 搜索结果 / 排行榜页 | ❌ | 用户带着明确任务来，插入即干扰；且这三类页面曝光本来就少 |

**首页为什么不放页脚**：首页 8 个分类、247 张卡片，页脚在 3 万像素之后（实测 `#nf-promo-band` 原位置 `top≈32445px`）。贴在页脚等于 0 曝光。所以 `mountBand()` 默认插在 `#categoriesContainer` 之前（约第一屏末），页脚只做兜底。

**移动端为什么要单独保证**：≤1280px 时 `.site-rail` 在详情页直接 `display:none`（header.css 移动端规则），所以只做侧栏卡片等于丢掉手机流量——而中文技术读者的入口大量来自手机。`inline` 就是为这个补的：手机实测 362px 宽、无横向滚动、按钮高 38px 可点。

---

## 三、三个槽位的实现细节

### rail — 侧栏第三张卡

- 复用 `.rail-card` / `.rail-kicker` / `.rail-links`，和其它两张卡同一套视觉语言，不像贴上去的横幅
- 只在详情页出；首页不出（首页的 `.site-rail` 在手机端 `order:-1` 会顶到首屏最上面，那是宣传位最不该出现的位置）
- 文案两行以内，宽度 280px 实测正好

### inline — 读完时刻的横向卡

- 插在 `.related-footer` 之后（`nf:related-ready` 事件触发），**不是**插在正文中间
- 右侧 300px 创意图（`banner.jpg`），窄屏不渲染图（`matchMedia('(min-width: 900px)')` + CSS 双保险），手机只留文字 + 按钮
- 带关闭按钮：点掉后 `localStorage` 记 7 天（`nf_promo_dismiss_workbuddy`），期间不再出现；侧栏卡不受影响
- 横卡进视野（≥30%）时侧栏那张淡出（`yieldRailToInline`），同一屏不重复出现同一份物料；滚回去侧栏卡自动恢复
- 链接 `rel="sponsored noopener noreferrer"`、`target="_blank"`——联盟链接的标准写法，也是搜索引擎要求的标注

### band — 首页横幅

- 插在「精选」行之后、分类列表之前
- 和 `inline` 同一套 DOM 结构，只是更宽（`grid-template-columns: 1fr 360px`），不重复写样式

### 事件时序（为什么不会闪、不会漏）

`header.js` 在两处派发自定义事件，`promo.js` 收到才挂载：

```js
// header.js boot() 末尾
dispatchShellEvent('nf:shell-ready');   // 壳建好了（.site-rail 就绪）
// buildRelatedFooter() 追加完 .related-footer 之后
dispatchShellEvent('nf:related-ready'); // 「继续探索」就绪
```

「继续探索」是 `fetch(data/demos.json)` 之后才插的，早挂载会让赞助卡排在它前面（读者刚读完正文先撞广告）。所以 `promo.js` 等 `nf:related-ready` 再插；如果那次 fetch 失败 / 分类匹配不到（`buildRelatedFooter` 提前 return），1.8s 兜底直接插到容器末尾。两个事件都丢了也不影响页面——所有挂载都在 `try/catch` 里。

---

## 四、怎么改

物料在 `components/promo.js` 顶部的 `OFFERS`，加一条就是加一个 tab：

```js
var OFFERS = [
  {
    id: 'workbuddy',                 // 埋点里的 offer 字段，改了就断历史数据
    tab: 'AI 办公',                   // tab 文字（侧栏 280px，别超过 6 个字）
    tabIcon: 'ti-sparkles',          // Tabler 图标
    kicker: '赞助 · 腾讯云',
    title: 'WorkBuddy 全场景 AI 办公工作台',   // 用腾讯云给的原文
    lines: ['团队旗舰版低至 198 元/月'],
    cta: '查看详情',
    url: 'https://cloud.tencent.com/act/cps/redirect?...&cps_key=...',  // 带 cps_key，别动参数
    art: 'images/workbuddy/banner.jpg',
    artAlt: '...'
  },
  { id: 'cloud', tab: '云产品特惠', /* ... */ }
];
```

| 想做的事 | 改哪 |
| --- | --- |
| 换文案 | 对应 `OFFERS[i].title` / `lines`——**只填投放方给的原文**，不要自己拟 |
| 换链接 | `OFFERS[i].url`（**保留 `cps_key`**；不要追加自定义 `utm_*`，有掉归属的风险，归因用自家埋点） |
| 换图 | 覆盖 `images/workbuddy/`、`images/tencent-cloud/`；腾讯云给的素材四周常带黑边，**先裁掉再压**（现在这张是从 `560_300.png` 裁到内容框后缩到 640×343） |
| 加第三条物料 | 往 `OFFERS` 里 push 一条，tab 自动多一个；超过 3 条要重新看侧栏卡的宽度 |
| 只撤某个槽位 | 删对应 `mountRail()` / `mountInline()` / `mountBand()` 调用 |
| 全站撤掉 | `CONFIG.enabled = false` |
| 换某页的默认物料 / 文案 | `CONTEXT['<demo-slug>']`，slug 规则同 `NFTrack`（`/pages/x.html` → `x`，`/pages/x/` → `x`） |

改完跑 `node components/promo.test.js`，120 条全绿再提交。

### 强相关页面（已经配好的）

`CONTEXT` 只做一件事：决定**这个页面先给读者看哪条物料**（值就是 `OFFERS` 的 id）。
它**不改文案**——文案一律用腾讯云给的原文，别在页面级自己写。

| 主题 | 默认物料 | 配了哪些 slug |
| --- | --- | --- |
| AI / 工具成本 | `workbuddy` | `ai-tools-value`、`subscription-audit`、`scaling-law`、`opus5-prompt-leak` |
| 服务器 / 数据库 / 网络 | `cloud` | `rpc-chain`、`cascade-failure`、`sqlite-lab`、`sqlite-rag-lab`、`uuid-collision-lab`、`crud-race`、`seckill-lab`、`dns-resolve`、`idle-heartbeat`、`websocket-transport`、`http-binary-vs-text`、`amdahls-law` |

道理：同样的位置，把读者本来就在关心的东西放在默认那一条，点击率会明显更高；但**文案必须用投放方给的原文**，
自己编的文案既可能说错（价格、能力），也和联盟后台的物料对不上，出问题找不到人负责。

加新页面：往 `CONTEXT` 里加一条 `'<slug>': 'cloud'` 即可，不用碰别的代码。

> 注意：`CONTEXT` 里的 slug 必须对应真实存在的页面，否则永远不会命中。
> 之前 `k8s-controllers` 就是这种情况（`data/demos.json` 里有卡片，但页面文件不存在）。

---

## 五、收益怎么量

`promo.js` 会通过 `window.NFTrack` 上报四个事件（同时镜像到 umami 面板，都是低频事件）：

| 事件 | props | 用来回答 |
| --- | --- | --- |
| `promo_view` | `{promo, slot, offer, demo}` | 每个槽位、每条物料被看到多少次（IntersectionObserver，可见 45% 才算） |
| `promo_click` | `{promo, slot, offer, demo}` | 哪个槽位、哪条物料、哪类 demo 真的有人点 |
| `promo_tab` | `{promo, slot, offer, demo}` | 多少人主动切 tab、切去了哪条——**这条高就说明「AI 那套接不住这批读者」** |
| `promo_dismiss` | `{promo, slot, offer, demo}` | 读者主动关掉的比例——这条高就说明位置太吵 |

**先看 CTR，再看收益**：`promo_click / promo_view` 按 `slot` × `offer` 分组，就知道该把预算集中到哪个位置、哪条物料上。
特别看 `promo_tab` 的占比：如果切到 `cloud` 的人明显多，说明这站读者的真实需求是机器而不是 AI 办公，
那就该把 `cloud` 提成默认（改 `OFFERS` 顺序即可，测试里有断言）。

CPS 侧的成交只能在腾讯云联盟后台看，两条物料是不同落地页，可以分开对账。

注意：`NFTrack` 只在 `/pages/*` 有 slug，首页的 `band` 事件没有 `demo` 字段（`trackProps()` 里判断了），按 `slot='band'` 单独统计即可。

---

## 六、几句实话

- **这个物料的受众和本站读者只是部分重合**：读者来算概率、看 demo，不一定是「团队要买 AI 办公套件」的人。所以别指望高转化，把它当成「读完一篇后顺手一个入口」，位置越克制、越少干扰，长期收益反而更稳。
- **曝光不值钱，点击才值钱**。三个槽位里真正有量的是 `inline`（移动端唯一可见）和 `rail`（桌面常驻），首页 `band` 主要吃新访客的第一印象，别指望它。
- **别为了这个加第五个、第六个广告位**。本站的优势是「打开就能玩」，一旦首页首屏出现两处推广，长期流量会比这点佣金贵得多。
