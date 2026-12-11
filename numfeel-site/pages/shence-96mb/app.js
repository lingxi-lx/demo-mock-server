/**
 * 沈策 96MB 文档分析 · DOM / 交互层
 * 计算逻辑在 engine.js；数据在 data.js。
 */
(function () {
  'use strict';

  var D = null;
  var E = null;
  var topMap = {};
  var heatCounts = [];
  var heatGeom = null;
  var dayState = { index: 0 };
  var fieldChart = null;
  var currentBugCat = 'date';
  var reduceMotion = false;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmt(n) { return E ? E.formatNumber(n) : String(n); }

  function safeTrack(name, props) {
    try {
      if (window.NFTrack && window.NFTrack.track) {
        window.NFTrack.track(name, props || {});
      }
    } catch (e) {}
  }

  function safeTrackOnce(name, props) {
    try {
      if (window.NFTrack && window.NFTrack.trackOnce) {
        window.NFTrack.trackOnce(name, props || {});
      }
    } catch (e) {}
  }

  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var args = arguments;
      var self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  }

  function heatColor(count) {
    if (count <= 2) return '#1a120e';
    if (count <= 6) return '#2a1a12';
    if (count <= 10) return '#46271a';
    if (count <= 14) return '#6a381d';
    if (count <= 18) return '#8f4822';
    if (count <= 22) return '#b25a29';
    if (count <= 26) return '#d07830';
    if (count <= 29) return '#e9b45a';
    return '#ffd700';
  }

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    D = window.SHENCE_DATA;
    E = window.ShenceEngine;
    if (!D || !E) {
      console.error('缺少 data.js 或 engine.js');
      return;
    }
    reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    D.top.forEach(function (row) { topMap[row.t] = row.c; });
    heatCounts = E.decodeHeat(D.heat);

    renderHero();
    renderVolume();
    renderHeatmap();
    renderTopSentences();
    renderCoverage();
    renderDayCard();
    renderFieldChart();
    renderTimeline();
    renderAnachronisms();
    renderBug();
    renderLength();
    initModal();
    initProgress();
    initReveal();
    initTracking();
  }

  /* ═══════════ 00 · HERO ═══════════ */

  function renderHero() {
    animateCounters();
    drawMiniHeat();
    window.addEventListener('resize', debounce(drawMiniHeat, 160));
  }

  function animateCounters() {
    var nodes = document.querySelectorAll('[data-count]');
    Array.prototype.forEach.call(nodes, function (node) {
      var target = Number(node.getAttribute('data-count'));
      if (reduceMotion || !target) {
        node.textContent = fmt(target);
        return;
      }
      var start = null;
      var duration = 1300;
      function tick(ts) {
        if (!start) start = ts;
        var p = Math.min(1, (ts - start) / duration);
        var eased = 1 - Math.pow(1 - p, 3);
        node.textContent = fmt(Math.round(target * eased));
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  function drawMiniHeat() {
    var canvas = $('fileMiniheat');
    if (!canvas) return;
    var w = canvas.clientWidth || canvas.parentNode.clientWidth;
    var h = 64;
    if (!w) return;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var n = heatCounts.length;
    for (var x = 0; x < w; x++) {
      var from = Math.floor(x / w * n);
      var to = Math.max(from + 1, Math.floor((x + 1) / w * n));
      var max = 0;
      for (var i = from; i < to; i++) {
        if (heatCounts[i] > max) max = heatCounts[i];
      }
      ctx.fillStyle = heatColor(max);
      ctx.fillRect(x, 0, 1, h);
    }
    ctx.fillStyle = 'rgba(255,215,0,0.12)';
    ctx.fillRect(0, 0, w, 1);
  }

  /* ═══════════ 01 · 体量 ═══════════ */

  function renderVolume() {
    var sections = D.sections;
    var total = D.meta.chars;
    var big = sections.filter(function (s) { return s.n === '卷三' || s.n === '卷十'; });
    var others = sections.filter(function (s) { return s.n !== '卷三' && s.n !== '卷十'; });
    var otherChars = others.reduce(function (a, s) { return a + s.chars; }, 0);

    var strip = $('volumeStrip');
    var segs = [
      { name: '卷十 · 后编', pct: big[1].pct, chars: big[1].chars, color: 'linear-gradient(90deg,#7d3a1b,#c96b33)' },
      { name: '卷三 · 编年', pct: big[0].pct, chars: big[0].chars, color: 'linear-gradient(90deg,#c99a3a,#e3b35c)' },
      { name: '其余 10 卷', pct: otherChars / total * 100, chars: otherChars, color: 'rgba(242,228,207,0.22)' }
    ];
    strip.innerHTML = segs.map(function (s) {
      var label = s.pct >= 8 ? s.name + ' ' + s.pct.toFixed(1) + '%' : '';
      return '<div class="volume-seg" style="flex-basis:' + s.pct + '%;background:' + s.color +
        ';min-width:' + (s.pct < 4 ? 6 : 0) + 'px" title="' + esc(s.name + '：' + fmt(s.chars) + ' 字符（' + s.pct.toFixed(2) + '%）') + '">' +
        (label ? '<span>' + esc(label) + '</span>' : '') + '</div>';
    }).join('');

    $('volumeLegend').innerHTML =
      '<span><i style="background:#c96b33"></i>卷十 · 后编 63.62%</span>' +
      '<span><i style="background:#e3b35c"></i>卷三 · 编年 34.52%</span>' +
      '<span><i style="background:rgba(242,228,207,.22)"></i>其余 10 卷 1.86%</span>';

    var max = Math.max.apply(null, sections.map(function (s) { return s.chars; }));
    var rows = sections.map(function (s) {
      var width = Math.max(2, Math.min(100, Math.sqrt(s.chars / max) * 100));
      return '<div class="volume-row' + (s.pct >= 30 ? ' is-big' : '') + '" title="' + esc(s.n + ' · ' + s.title) + '">' +
        '<div class="vname">' + esc(s.n) + ' <small>' + esc(s.title) + '</small></div>' +
        '<div class="vtrack"><div class="vfill" style="width:' + width + '%"></div></div>' +
        '<div class="vnum"><b>' + s.pct.toFixed(2) + '%</b><span class="vchars"> · ' + fmt(s.chars) + '</span></div>' +
        '</div>';
    }).join('');
    $('volumeTable').innerHTML = rows + '<p class="works-note" style="margin-top:2px">条形按平方根缩放，否则小卷看不见；旁边的百分比才是真实占比。</p>';
  }

  /* ═══════════ 02 · 重复 ═══════════ */

  function renderHeatmap() {
    var base = $('heatmap');
    var overlay = $('heatOverlay');
    var wrap = base.parentNode;
    if (!base || !wrap) return;

    function draw() {
      var width = wrap.clientWidth;
      if (!width) return;
      var dpr = window.devicePixelRatio || 1;
      var cell = width < 480 ? 2 : (width < 560 ? 3 : Math.max(3, Math.floor(width / 178)));
      var cols = Math.floor(width / cell);
      var rows = Math.ceil(heatCounts.length / cols);
      var height = rows * cell;
      heatGeom = { cell: cell, cols: cols, rows: rows, width: width, height: height };

      [base, overlay].forEach(function (c) {
        c.width = width * dpr;
        c.height = height * dpr;
        c.style.width = '100%';
        c.style.height = height + 'px';
        var ctx = c.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
      });

      var ctx = base.getContext('2d');
      ctx.fillStyle = '#120d0a';
      ctx.fillRect(0, 0, width, height);
      for (var i = 0; i < heatCounts.length; i++) {
        var x = (i % cols) * cell;
        var y = Math.floor(i / cols) * cell;
        ctx.fillStyle = heatColor(heatCounts[i]);
        var gap = cell >= 3 ? 1 : 0;
        ctx.fillRect(x, y, cell - gap, cell - gap);
      }
      // 年份分隔线
      ctx.strokeStyle = 'rgba(242,228,207,0.10)';
      ctx.lineWidth = 1;
      for (var i2 = 360; i2 < heatCounts.length; i2 += 360) {
        var yy = Math.floor(i2 / cols) * cell;
        ctx.beginPath();
        ctx.moveTo(0, yy + 0.5);
        ctx.lineTo(width, yy + 0.5);
        ctx.stroke();
      }
    }

    function indexAt(evt) {
      if (!heatGeom) return -1;
      var rect = base.getBoundingClientRect();
      var x = (evt.clientX - rect.left) / rect.width * heatGeom.width;
      var y = (evt.clientY - rect.top) / rect.height * heatGeom.height;
      var col = Math.floor(x / heatGeom.cell);
      var row = Math.floor(y / heatGeom.cell);
      if (col < 0 || col >= heatGeom.cols || row < 0 || row >= heatGeom.rows) return -1;
      var i = row * heatGeom.cols + col;
      return i < heatCounts.length ? i : -1;
    }

    base.addEventListener('mousemove', function (evt) {
      var i = indexAt(evt);
      var tooltip = $('heatTooltip');
      if (i < 0) {
        tooltip.hidden = true;
        drawOverlay(-1);
        return;
      }
      var date = E.dayIndexToDate(i);
      var count = heatCounts[i];
      tooltip.hidden = false;
      tooltip.innerHTML = esc(date.label) + '<br>' + count + ' / 31 个字段命中前 100 句';
      var wrapRect = wrap.getBoundingClientRect();
      var tx = evt.clientX - wrapRect.left + 12;
      var ty = evt.clientY - wrapRect.top + 12;
      if (tx + 210 > wrapRect.width) tx = evt.clientX - wrapRect.left - 200;
      if (ty + 52 > wrapRect.height) ty = evt.clientY - wrapRect.top - 48;
      tooltip.style.left = tx + 'px';
      tooltip.style.top = ty + 'px';
      drawOverlay(i);
      $('heatReadout').textContent = date.label + ' · ' + count + '/31';
    });

    base.addEventListener('mouseleave', function () {
      $('heatTooltip').hidden = true;
      drawOverlay(-1);
    });

    base.addEventListener('click', function (evt) {
      var i = indexAt(evt);
      if (i < 0) return;
      var near = E.nearestSample(D.samples, i);
      var count = heatCounts[i];
      safeTrack('day_open', { idx: i, year: E.dayIndexToDate(i).year, top: count });
      openModal(near.sample, near.delta, i);
    });

    function drawOverlay(i) {
      if (!heatGeom) return;
      var ctx = overlay.getContext('2d');
      ctx.clearRect(0, 0, heatGeom.width, heatGeom.height);
      if (i < 0) return;
      var x = (i % heatGeom.cols) * heatGeom.cell;
      var y = Math.floor(i / heatGeom.cols) * heatGeom.cell;
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, heatGeom.cell - 1, heatGeom.cell - 1);
    }

    draw();
    window.addEventListener('resize', debounce(draw, 180));

    $('randomDay').addEventListener('click', function () {
      var s = D.samples[Math.floor(Math.random() * D.samples.length)];
      safeTrack('day_random', { idx: s.i, year: E.dayIndexToDate(s.i).year });
      openModal(s, 0, s.i);
    });
    $('jumpFirst').addEventListener('click', function () {
      openModal(D.samples[0], 0, D.samples[0].i);
    });
    $('jumpLast').addEventListener('click', function () {
      var s = D.samples[D.samples.length - 1];
      openModal(s, 0, s.i);
    });
  }

  function renderTopSentences() {
    var box = $('topSentences');
    var rows = D.top.slice(0, 10);
    box.innerHTML = rows.map(function (r, i) {
      return '<button class="top-sentence" data-rank="' + (i + 1) + '">' +
        '<span class="rank">#' + (i + 1) + '</span>' +
        '<span class="count">' + fmt(r.c) + '</span>' +
        '<span class="txt">' + esc(r.t) + '</span>' +
        '</button>';
    }).join('');

    Array.prototype.forEach.call(box.querySelectorAll('.top-sentence'), function (btn, i) {
      btn.addEventListener('click', function () {
        Array.prototype.forEach.call(box.querySelectorAll('.top-sentence'), function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        var r = rows[i];
        $('sentenceDetail').innerHTML =
          '<b style="color:var(--paper)">' + esc(r.t) + '</b><br>' +
          '出现 ' + fmt(r.c) + ' 次（' + r.p.toFixed(1) + '% 的字段行）；字段：' + esc(r.f.join('、')) + '。';
        safeTrack('sentence_view', { rank: i + 1, count: r.c });
      });
    });
  }

  function renderCoverage() {
    var rows = D.coverage.map(function (c) {
      var label = c.n === 10000 ? '1 万句' : (c.n === 1 ? '1 句' : c.n + ' 句');
      return '<div class="cov-row"><span>' + label + '</span>' +
        '<div class="cov-track"><div class="cov-fill" style="width:' + c.pct + '%"></div></div>' +
        '<b>' + c.pct.toFixed(1) + '%</b></div>';
    }).join('');
    $('coverageBars').innerHTML = rows;
  }

  /* ═══════════ 03 · 语法 ═══════════ */

  function dayCardHTML(sample, opts) {
    opts = opts || {};
    var date = E.dayIndexToDate(sample.i);
    var rows = E.buildDayRows(sample, topMap);
    var hits = rows.filter(function (r) { return r.count > 0; }).length;
    var meta = sample.p + ' · ' + sample.w + ' · ' + hits + '/31 个字段命中高频句';
    if (opts.delta > 0) {
      meta += ' · 抽样日，距你点的这一天 ±' + opts.delta + ' 天';
    }
    var onlyTop = opts.onlyTop !== undefined
      ? opts.onlyTop
      : ($('dayOnlyTop') && $('dayOnlyTop').checked);
    var html = '<div class="day-sheet' + (onlyTop ? ' only-top' : '') + '">' +
      '<div class="day-head">' +
      '<div class="day-date">' + esc(sample.d) + '</div>' +
      '<div class="day-meta">' + esc(meta) + '</div>' +
      '</div><div class="day-rows">';
    rows.forEach(function (r) {
      html += '<div class="day-row' + (r.count ? ' is-top' : '') + '">' +
        '<div class="label">' + esc(r.name) + '</div>' +
        '<div class="text">' + esc(r.text) +
        (r.count ? '<span class="hit">×' + fmt(r.count) + '</span>' : '') +
        '</div></div>';
    });
    html += '</div>';
    if (sample.a) {
      html += '<div class="day-extra"><b>附</b>' + esc(sample.a) + '</div>';
    }
    if (sample.s) {
      html += '<div class="day-extra"><b>小结</b>' + esc(sample.s) + '</div>';
    }
    html += '</div>';
    return html;
  }

  function renderDayCard() {
    var card = $('dayCard');
    var range = $('dayYear');
    var label = $('dayYearLabel');

    function show(index, opts) {
      index = Math.max(0, Math.min(D.samples.length - 1, index));
      dayState.index = index;
      var sample = D.samples[index];
      var date = E.dayIndexToDate(sample.i);
      card.innerHTML = dayCardHTML(sample, opts);
      var year = date.year;
      range.value = year;
      label.textContent = '永嘉' + E.cnNum(year) + '年';
      $('dayPrev').disabled = index === 0;
      $('dayNext').disabled = index === D.samples.length - 1;
      $('dayPrev').style.opacity = index === 0 ? 0.4 : 1;
      $('dayNext').style.opacity = index === D.samples.length - 1 ? 0.4 : 1;
    }

    $('dayPrev').addEventListener('click', function () { show(dayState.index - 1); });
    $('dayNext').addEventListener('click', function () { show(dayState.index + 1); });
    $('dayRandom').addEventListener('click', function () {
      var idx = Math.floor(Math.random() * D.samples.length);
      show(idx);
      safeTrack('day_random', { idx: D.samples[idx].i, year: E.dayIndexToDate(D.samples[idx].i).year });
    });
    $('dayOnlyTop').addEventListener('change', function () {
      card.querySelector('.day-sheet').classList.toggle('only-top', this.checked);
    });
    range.addEventListener('input', function () {
      label.textContent = '永嘉' + E.cnNum(Number(this.value)) + '年';
    });
    range.addEventListener('change', function () {
      var year = Number(this.value);
      var target = (year - 14) * 360;
      var near = E.nearestSample(D.samples, target);
      var idx = D.samples.indexOf(near.sample);
      show(idx);
    });

    show(0);
  }

  function renderFieldChart() {
    var fields = D.fields.filter(function (f) {
      return E.FIELDS.indexOf(f.n) >= 0;
    }).sort(function (a, b) { return a.distinct - b.distinct; }).slice(0, 12);

    if (!window.Chart) {
      renderFieldFallback(fields);
      return;
    }

    var ctx = $('fieldChart').getContext('2d');
    var colors = fields.map(function (f) {
      if (f.distinct <= 20) return '#c96b33';
      if (f.distinct <= 100) return '#e3b35c';
      return '#ffd700';
    });

    fieldChart = new window.Chart(ctx, {
      type: 'bar',
      data: {
        labels: fields.map(function (f) { return f.n; }),
        datasets: [{
          data: fields.map(function (f) { return f.distinct; }),
          backgroundColor: colors,
          borderRadius: 3,
          barThickness: 13
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: reduceMotion ? 0 : 800 },
        scales: {
          x: {
            type: 'logarithmic',
            min: 1,
            grid: { color: 'rgba(242,228,207,0.07)' },
            ticks: { color: 'rgba(242,228,207,0.5)', font: { size: 10 } },
            title: { display: true, text: '写法数量（对数）', color: 'rgba(242,228,207,0.38)', font: { size: 10 } }
          },
          y: {
            grid: { display: false },
            ticks: { color: '#f2e4cf', font: { size: 11 } }
          }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(11,8,6,0.96)',
            borderColor: 'rgba(255,215,0,0.3)',
            borderWidth: 1,
            titleColor: '#ffd700',
            bodyColor: '#f2e4cf',
            callbacks: {
              label: function (c) {
                var f = fields[c.dataIndex];
                return f.distinct + ' 种写法 / ' + fmt(f.total) + ' 次出现';
              }
            }
          }
        },
        onClick: function (evt) {
          var els = fieldChart.getElementsAtEventForMode(evt, 'nearest', { intersect: true }, true);
          if (!els.length) return;
          var f = fields[els[0].index];
          showFieldDetail(f, els[0].index);
          safeTrack('field_focus', { idx: els[0].index, distinct: f.distinct });
        }
      }
    });

    showFieldDetail(fields[0], 0);
  }

  function renderFieldFallback(fields) {
    $('fieldDetail').innerHTML = '<b>Chart.js 未加载</b><br>' + fields.map(function (f) {
      return f.n + '：' + f.distinct + ' 种';
    }).join('　');
  }

  function showFieldDetail(f, idx) {
    var top = f.top.map(function (t) {
      return '<span style="color:var(--paper-dim)">' + esc(t[0]) + '</span> <span style="color:var(--gold)">×' + fmt(t[1]) + '</span>';
    }).join('<br>');
    $('fieldDetail').innerHTML =
      '<b style="color:var(--paper);font-size:13px">' + esc(f.n) + '</b>　' +
      f.distinct + ' 种写法 / ' + fmt(f.total) + ' 次出现<br>' +
      '<span style="color:var(--paper-faint);font-size:10px">TOP 3</span><br>' + top;
  }

  /* ═══════════ 04 · 时间 ═══════════ */

  function renderTimeline() {
    var events = [
      { y: 28, text: '割眉' },
      { y: 36, text: '咳起' },
      { y: 37, text: '雁门' },
      { y: 38, text: '守城' },
      { y: 39, text: '沉河' }
    ];
    var box = $('timeEvents');
    box.innerHTML = events.map(function (e) {
      var p = (e.y - 14) / (88 - 14) * 100;
      return '<button class="event-mark" style="left:' + p + '%" data-year="' + e.y +
        '" title="永嘉' + E.cnNum(e.y) + '年 · ' + e.text + '">' +
        '<i></i></button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.event-mark'), function (btn) {
      btn.addEventListener('click', function () {
        var y = Number(btn.getAttribute('data-year'));
        $('yearRange').value = y;
        updateYear(y, true);
      });
    });

    var ticks = $('yearTicks');
    ticks.innerHTML = D.years.map(function (r) {
      return '<button class="year-tick' + (r.qa ? ' qa' : '') + '" data-year="' + r.y +
        '" title="永嘉' + E.cnNum(r.y) + '年' + (r.qa ? ' · 时间顺序对不上' : '') + '"></button>';
    }).join('');
    Array.prototype.forEach.call(ticks.querySelectorAll('.year-tick'), function (btn) {
      btn.addEventListener('click', function () {
        var y = Number(btn.getAttribute('data-year'));
        $('yearRange').value = y;
        updateYear(y, true);
      });
    });

    $('yearRange').addEventListener('input', function () {
      updateYear(Number(this.value), false);
    });
    $('yearRange').addEventListener('change', function () {
      updateYear(Number(this.value), true);
    });

    updateYear(14, false);
  }

  function updateYear(year, track) {
    var row = null;
    for (var i = 0; i < D.years.length; i++) {
      if (D.years[i].y === year) { row = D.years[i]; break; }
    }
    if (!row) return;
    $('timeYear').textContent = '永嘉' + E.cnNum(year) + '年';
    $('timeAge').textContent = '他 ' + E.ageAtYear(year) + ' 岁';

    var chipKeys = [
      ['duanmei', '断眉沈'],
      ['shoucheng', '守城'],
      ['ke', '咳'],
      ['zhuibing', '追兵']
    ];
    $('timeCounters').innerHTML = chipKeys.map(function (k) {
      var v = E.cumulativeCount(D.years, k[0], year);
      return '<span class="time-chip' + (v ? ' hot' : '') + '">' + k[1] + ' <b>' + fmt(v) + '</b></span>';
    }).join('');

    var badge = row.qa ? '<span class="qtag">时间顺序对不上</span>' : '';
    $('yearQuote').innerHTML =
      '<div class="qdate">' + badge + esc(row.qd) + '</div>' +
      '<div class="qtext">' + esc(row.q) + '</div>' +
      '<div class="qfield">字段：' + esc(row.qf || '—') + ' · 这一年的一个样本</div>';

    var ticks = $('yearTicks').querySelectorAll('.year-tick');
    Array.prototype.forEach.call(ticks, function (t) { t.classList.remove('is-now'); });
    if (ticks[year - 14]) ticks[year - 14].classList.add('is-now');
    if (track) safeTrack('year_view', { year: year, qa: row.qa ? 1 : 0 });
  }

  function renderAnachronisms() {
    var rows = D.anachronisms.map(function (a) {
      var share = a.total ? a.before / a.total * 100 : 0;
      var foot = '设定要永嘉' + E.cnNum(a.event) + '年才发生 · 在此之前已出现 ' + fmt(a.before) + ' 次 / 共 ' + fmt(a.total) + ' 次';
      return '<div class="anach-row">' +
        '<div class="anach-top"><span>' + esc(a.label) + '</span><b>' + share.toFixed(1) + '%</b></div>' +
        '<div class="anach-track"><div class="anach-fill" style="width:' + share + '%"></div></div>' +
        '<div class="anach-foot">' + esc(foot) + '</div>' +
        '</div>';
    }).join('');
    $('anachBars').innerHTML = rows;
  }

  /* ═══════════ 05 · 模板痕迹 ═══════════ */

  function renderBug() {
    var cats = D.undefined.cats;
    $('bugBig').textContent = fmt(D.undefined.total);

    $('bugCards').innerHTML = cats.map(function (c) {
      return '<button class="bug-card' + (c.id === currentBugCat ? ' active' : '') + '" data-cat="' + c.id + '">' +
        '<b>' + fmt(c.count) + '</b><span>' + esc(c.name) + '</span></button>';
    }).join('');
    Array.prototype.forEach.call($('bugCards').querySelectorAll('.bug-card'), function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-cat');
        currentBugCat = id;
        Array.prototype.forEach.call($('bugCards').querySelectorAll('.bug-card'), function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        showBugDetail(id);
        safeTrack('bug_view', { cat: id, count: D.undefined.cats.filter(function (c) { return c.id === id; })[0].count });
      });
    });
    showBugDetail(currentBugCat);

    var wall = $('bugWall');
    wall.innerHTML = D.undefined.dates.map(function (key, i) {
      var parts = key.split('-');
      var y = Number(parts[0]);
      var m = Number(parts[1]);
      var t = (y - 14) / 74;
      var hue = Math.round(12 + t * 30);
      var light = Math.round(34 + t * 22);
      return '<button class="bug-dot" data-key="' + key + '" data-i="' + i + '" ' +
        'style="background:hsl(' + hue + ', 64%, ' + light + '%)" ' +
        'title="永嘉' + E.cnNum(y) + '年' + (m === 1 ? '正' : E.cnNum(m)) + '月 · 初十 → 初undefined"></button>';
    }).join('');
    Array.prototype.forEach.call(wall.querySelectorAll('.bug-dot'), function (dot) {
      dot.addEventListener('click', function () {
        var parts = dot.getAttribute('data-key').split('-');
        var y = Number(parts[0]);
        var m = Number(parts[1]);
        $('bugDetail').innerHTML =
          '<b style="color:var(--paper)">永嘉' + E.cnNum(y) + '年' + (m === 1 ? '正' : E.cnNum(m)) + '月</b><br>' +
          '初十 → <code>初undefined</code><br>' +
          '<span style="color:var(--paper-faint)">第 ' + (Number(dot.getAttribute('data-i')) + 1) + ' 个坏日期</span>';
      });
    });
  }

  function showBugDetail(id) {
    var cat = D.undefined.cats.filter(function (c) { return c.id === id; })[0];
    if (!cat) return;
    var examples = cat.examples.map(function (e) {
      return '<div style="margin-top:5px"><span style="color:var(--paper-faint);font-family:var(--mono);font-size:9px">L' +
        e.line + '</span>　' + esc(e.text) + '</div>';
    }).join('');
    var note = '';
    if (cat.id === 'date') {
      note = '<div style="margin-top:8px;color:var(--paper-faint);font-size:10px;line-height:1.6">原文序列：初一…初九 → 初undefined → 十一；它占的是初十的位置。</div>';
    }
    $('bugDetail').innerHTML =
      '<b style="color:var(--paper)">' + esc(cat.name) + ' · ' + fmt(cat.count) + ' 处</b>' +
      '<div style="margin-top:7px">' + examples + '</div>' + note;
  }

  /* ═══════════ 06 · 长度 ═══════════ */

  function renderLength() {
    var works = D.works;
    var max = works[works.length - 1].chars;
    $('worksBars').innerHTML = works.map(function (w, i) {
      var width = Math.max(1.5, w.chars / max * 100);
      return '<div class="work-row">' +
        '<div class="work-top"><span>' + esc(w.name) + '</span><b>' + fmt(w.chars) + ' 字符</b></div>' +
        '<div class="work-track"><div class="work-fill' + (i === works.length - 1 ? ' big' : '') +
        '" style="width:' + width + '%"></div></div></div>';
    }).join('');

    var ctx = $('ctxRange');
    function update() {
      var k = Number(ctx.value);
      var label = k >= 1024 ? (k / 1024).toFixed(0) + 'M' : String(k) + 'K';
      $('ctxLabel').textContent = label;
      var copies = E.contextCopies(D.meta.tokenEst, k * 1024);
      $('ctxCopies').textContent = copies;
      $('ctxNote').textContent = label + ' 的上下文，装下这份文档要 ' + copies + ' 个窗口。';
    }
    ctx.addEventListener('input', update);
    update();

    var gzipMB = (D.meta.gzipBytes / 1e6).toFixed(1);
    $('lengthStats').innerHTML =
      '<div><b>' + gzipMB + ' MB</b><span>gzip 后</span></div>' +
      '<div><b>' + Math.round(D.meta.tokenEst / 10000) + ' 万</b><span>token 粗估</span></div>' +
      '<div><b>' + (D.meta.distinct / D.meta.fieldLines * 100).toFixed(2) + '%</b><span>唯一文本占比</span></div>';
  }

  /* ═══════════ 弹层 ═══════════ */

  function initModal() {
    var modal = $('dayModal');
    $('modalClose').addEventListener('click', closeModal);
    modal.querySelector('[data-close]').addEventListener('click', closeModal);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) closeModal();
    });
  }

  function openModal(sample, delta, targetIndex) {
    var modal = $('dayModal');
    $('modalDay').innerHTML = dayCardHTML(sample, { delta: delta, onlyTop: false });
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    safeTrack('modal_open', { idx: sample.i, target: targetIndex || sample.i });
  }

  function closeModal() {
    $('dayModal').hidden = true;
    document.body.style.overflow = '';
  }

  /* ═══════════ 进度 / 入场 / 埋点 ═══════════ */

  function initProgress() {
    var bar = $('readProgress');
    var ticking = false;
    function update() {
      var h = document.documentElement;
      var max = h.scrollHeight - h.clientHeight;
      var pct = max > 0 ? h.scrollTop / max * 100 : 0;
      bar.style.width = pct + '%';
      ticking = false;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });
  }

  function initReveal() {
    var items = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) {
      Array.prototype.forEach.call(items, function (el) { el.classList.add('visible'); });
      return;
    }
    document.body.classList.add('reveal-ready');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08 });
    Array.prototype.forEach.call(items, function (el) { io.observe(el); });
  }

  function initTracking() {
    safeTrackOnce('session_start', {});
    window.addEventListener('pagehide', function () {
      safeTrack('session_end', { reason: 'leave' });
    });
  }
})();
