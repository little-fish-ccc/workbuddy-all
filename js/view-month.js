/* 点卯 · 月历视图 */
(function () {
  'use strict';
  var DM = (window.DM = window.DM || {});
  var U = DM.util;

  var el = {};
  var view = { y: 0, m: 0 };

  function $(id) { return document.getElementById(id); }

  function init() {
    el.grid = $('monthGrid');
    el.title = $('monthTitle');
    el.view = $('viewMonth');
    var now = new Date();
    view.y = now.getFullYear();
    view.m = now.getMonth();

    $('mPrev').addEventListener('click', function () { shift(-1); });
    $('mNext').addEventListener('click', function () { shift(1); });

    el.grid.addEventListener('click', function (e) {
      var c = e.target.closest('.mcell');
      if (!c || !c.dataset.date) return;
      if (DM.app) DM.app.openDate(c.dataset.date);
    });

    render();
  }

  function shift(n) {
    view.m += n;
    if (view.m < 0) { view.m = 11; view.y--; }
    if (view.m > 11) { view.m = 0; view.y++; }
    render();
  }

  /* 当天总时长分四档：≤2h / 2–5h / 5–8h / 8h 以上 */
  var HEAT_W = [0, 30, 55, 78, 100];
  function heatOf(min) {
    if (!min) return 0;
    if (min <= 120) return 1;
    if (min <= 300) return 2;
    if (min <= 480) return 3;
    return 4;
  }

  /* 当天总时长文案，给长按/悬停提示用 */
  function durTxt(min) {
    var h = Math.floor(min / 60), mm = min % 60;
    if (!h) return mm + ' 分钟';
    return h + ' 小时' + (mm ? ' ' + mm + ' 分' : '');
  }

  function render() {
    var y = view.y, m = view.m;
    el.title.textContent = y + '年' + (m + 1) + '月';

    var first = new Date(y, m, 1);
    var lead = (first.getDay() + 6) % 7;      // 周一为首
    var start = new Date(y, m, 1 - lead);
    var today = U.todayKey();
    var selected = DM.state ? DM.state.date : today;

    /* 只补齐到今天为止的重复实例：未来那些等翻到那天再生成，免得满屏「未完成」 */
    if (DM.repeat) {
      var fromK = U.dateKey(start);
      var toK = U.addDays(fromK, 41);
      if (toK > today) toK = today;
      if (toK >= fromK) DM.repeat.ensure(fromK, toK);
    }

    var html = '';
    for (var i = 0; i < 42; i++) {
      var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      var key = U.dateKey(d);
      var out = d.getMonth() !== m;
      var st = DM.store.stats(key);
      var cls = 'mcell' + (out ? ' out' : '');
      if (key === today) cls += ' today';
      if (key === selected) cls += ' sel';

      var heat = st.totalMin ? heatOf(st.totalMin) : 0;
      var pct = heat ? HEAT_W[heat] : 0;      // 条长按档位给，不再换算「占一天几成」

      /* 状态各一枚小圆点，同时存在就一起排 */
      var dots = '';
      if (st.undone) dots += '<i class="dot u"></i>';
      if (st.moved) dots += '<i class="dot m"></i>';
      if (st.dropped) dots += '<i class="dot g"></i>';
      if (st.delayed) dots += '<i class="dot y"></i>';

      /* 圆点行与时长条各自固定占位，格子之间才对得齐 */
      var heatHtml = '<div class="heat' + (heat ? ' h' + heat + ' on' : '') + '"' +
        (heat ? ' title="当天共 ' + durTxt(st.totalMin) + '" aria-label="当天共 ' + durTxt(st.totalMin) + '"' : '') +
        '>' + (heat ? '<i style="width:' + pct + '%"></i>' : '') + '</div>';

      html += '<div class="' + cls + '" data-date="' + key + '">' +
        '<span class="dnum">' + d.getDate() + '</span>' +
        '<div class="dots">' + dots + '</div>' +
        heatHtml +
        '</div>';
    }
    el.grid.innerHTML = html;
  }

  function refresh() { render(); }

  DM.month = { init: init, render: render, refresh: refresh, view: view };
})();
