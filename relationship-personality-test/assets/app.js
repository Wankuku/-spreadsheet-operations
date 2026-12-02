/* ═══════════════════════════════════════
   关系模式测试 · 主逻辑
   纯前端实现，无构建、无依赖
   ═══════════════════════════════════════ */

(function () {
  'use strict';

  /* ───────── 配置 ─────────
     showPaywall: 是否在结果页再设一道"解锁完整报告"的付费墙。
     默认 false —— 页面本身已有密码门禁，进来的人应看到完整结果。
     若将来要单独卖报告，改成 true。
  ───────────────────────── */
  var CONFIG = {
    showPaywall: false
  };

  /* ───────── 状态 ───────── */
  var state = {
    questions: [],
    index: 0,
    answers: {},      // { qid: 1..5 }
    unlocked: false
  };

  var el = {
    screens: {
      intro:  document.getElementById('screen-intro'),
      quiz:   document.getElementById('screen-quiz'),
      result: document.getElementById('screen-result')
    },
    progressBar:   document.getElementById('progress-bar'),
    progressNow:   document.getElementById('progress-now'),
    progressTotal: document.getElementById('progress-total'),
    quizIndex:     document.getElementById('quiz-index'),
    quizQuestion:  document.getElementById('quiz-question'),
    options:       document.getElementById('options'),
    btnBack:       document.getElementById('btn-back'),
    btnStart:      document.getElementById('btn-start'),
    resultRoot:    document.getElementById('result-root')
  };

  /* ───────── 工具 ───────── */
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function showScreen(name) {
    Object.keys(el.screens).forEach(function (k) {
      el.screens[k].classList.toggle('is-active', k === name);
    });
    window.scrollTo(0, 0);
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  /* ───────── 答题流程 ───────── */
  function startQuiz() {
    state.questions = shuffle(window.QUESTIONS);
    state.index = 0;
    state.answers = {};
    state.unlocked = false;
    el.progressTotal.textContent = state.questions.length;
    showScreen('quiz');
    renderQuestion();
  }

  function renderQuestion() {
    var q = state.questions[state.index];
    var picked = state.answers[q.id];

    el.quizIndex.textContent = pad2(state.index + 1);
    el.quizQuestion.textContent = q.text;
    el.progressNow.textContent = state.index + 1;
    el.progressBar.style.width = ((state.index) / state.questions.length * 100) + '%';

    el.options.innerHTML = '';
    window.LIKERT.forEach(function (opt) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option' + (picked === opt.value ? ' is-picked' : '');
      btn.innerHTML = '<span class="option-dot"></span><span>' + opt.label + '</span>';
      btn.addEventListener('click', function () { pick(q, opt.value); });
      el.options.appendChild(btn);
    });

    el.btnBack.disabled = state.index === 0;
  }

  function pick(q, value) {
    state.answers[q.id] = value;

    // 视觉反馈后进入下一题
    var buttons = el.options.querySelectorAll('.option');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('is-picked', i === value - 1);
    }

    setTimeout(function () {
      if (state.index < state.questions.length - 1) {
        state.index++;
        renderQuestion();
      } else {
        el.progressBar.style.width = '100%';
        finish();
      }
    }, 190);
  }

  function goBack() {
    if (state.index > 0) {
      state.index--;
      renderQuestion();
    }
  }

  /* ───────── 计分 ───────── */
  function computeScores() {
    var acc = {};
    window.DIMENSIONS.forEach(function (d) {
      acc[d.id] = { sum: 0, n: 0 };
    });

    window.QUESTIONS.forEach(function (q) {
      var raw = state.answers[q.id];
      if (raw == null) return;
      var v = q.reverse ? (6 - raw) : raw;
      acc[q.dim].sum += v;
      acc[q.dim].n += 1;
    });

    return window.DIMENSIONS.map(function (d) {
      var a = acc[d.id];
      var avg = a.n ? a.sum / a.n : 3;          // 1..5
      var pct = Math.round((avg - 1) / 4 * 100); // 0..100
      return {
        id: d.id, name: d.name, brief: d.brief,
        high: d.high, low: d.low,
        score: pct
      };
    });
  }

  function resolveType(scores) {
    var byId = {};
    scores.forEach(function (s) { byId[s.id] = s.score; });

    var allMid = scores.every(function (s) {
      return s.score >= 40 && s.score <= 60;
    });
    if (allMid) return findType('balance');

    var close = byId.closeness;
    var secure = byId.security;

    if (close >= 50 && secure >= 50) return findType('harbor');
    if (close >= 50 && secure < 50)  return findType('tide');
    if (close < 50 && secure >= 50)  return findType('island');
    return findType('islet');
  }

  function findType(id) {
    for (var i = 0; i < window.TYPES.length; i++) {
      if (window.TYPES[i].id === id) return window.TYPES[i];
    }
    return window.TYPES[0];
  }

  /* ───────── 雷达图 ───────── */
  function buildRadar(scores, color) {
    var W = 400, H = 400, cx = 200, cy = 200;
    var R = 118;
    var n = scores.length;
    var levels = 4;

    function pt(i, radius) {
      var ang = -Math.PI / 2 + (i * 2 * Math.PI / n);
      return [cx + radius * Math.cos(ang), cy + radius * Math.sin(ang)];
    }

    function poly(radius) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        var p = pt(i, radius);
        pts.push(p[0].toFixed(1) + ',' + p[1].toFixed(1));
      }
      return pts.join(' ');
    }

    var svg = '<svg class="radar-svg" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="十维度雷达图">';

    // 网格
    for (var lv = 1; lv <= levels; lv++) {
      var r = R * lv / levels;
      svg += '<polygon points="' + poly(r) + '" fill="none" stroke="#e8e0d6" stroke-width="1"/>';
    }
    // 轴线
    for (var a = 0; a < n; a++) {
      var ep = pt(a, R);
      svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + ep[0].toFixed(1) + '" y2="' + ep[1].toFixed(1) +
             '" stroke="#eee7de" stroke-width="1"/>';
    }

    // 数据多边形
    var dataPts = [];
    for (var d = 0; d < n; d++) {
      var val = Math.max(6, scores[d].score) / 100;
      var dp = pt(d, R * val);
      dataPts.push(dp[0].toFixed(1) + ',' + dp[1].toFixed(1));
    }
    svg += '<polygon points="' + dataPts.join(' ') + '" fill="' + color + '" fill-opacity="0.16" stroke="' + color +
           '" stroke-width="2" stroke-linejoin="round"/>';

    // 数据点
    for (var k = 0; k < n; k++) {
      var val2 = Math.max(6, scores[k].score) / 100;
      var pp = pt(k, R * val2);
      svg += '<circle cx="' + pp[0].toFixed(1) + '" cy="' + pp[1].toFixed(1) + '" r="3" fill="' + color + '"/>';
    }

    // 标签
    for (var t = 0; t < n; t++) {
      var lp = pt(t, R + 34);
      var ang2 = -Math.PI / 2 + (t * 2 * Math.PI / n);
      var dx = Math.cos(ang2);
      var anchor = Math.abs(dx) < 0.2 ? 'middle' : (dx > 0 ? 'start' : 'end');
      var dy = Math.sin(ang2);
      var baseline = Math.abs(dy) < 0.2 ? 'middle' : (dy > 0 ? 'hanging' : 'auto');
      svg += '<text x="' + lp[0].toFixed(1) + '" y="' + lp[1].toFixed(1) + '" text-anchor="' + anchor +
             '" dominant-baseline="' + baseline + '" font-size="12.5" fill="#6b625a" font-family="-apple-system, PingFang SC, Microsoft YaHei, sans-serif">' +
             scores[t].name + '</text>';
    }

    svg += '</svg>';
    return svg;
  }

  /* ───────── 结果渲染 ───────── */
  function finish() {
    var scores = computeScores();
    var type = resolveType(scores);
    renderResult(scores, type);
    showScreen('result');
  }

  function renderResult(scores, type) {
    var html = '';

    /* 头部 */
    html += '<div class="result-head">';
    html += '<p class="result-eyebrow">你的关系模式</p>';
    html += '<h1 class="result-type" style="color:' + type.color + '">' + type.name + '</h1>';
    html += '<p class="result-tagline">' + type.tagline + '</p>';
    html += '<p class="result-axis">' + type.axis + '</p>';
    html += '</div>';

    /* 雷达图 */
    html += '<div class="radar-wrap">' + buildRadar(scores, type.color) + '</div>';

    /* 维度条 */
    html += '<div class="dim-list"><h3>十维度得分</h3>';
    scores.forEach(function (s) {
      html += '<div class="dim-row">' +
                '<div class="dim-top">' +
                  '<span class="dim-name">' + s.name + '</span>' +
                  '<span class="dim-val">' + s.score + '</span>' +
                '</div>' +
                '<div class="dim-track">' +
                  '<div class="dim-fill" style="width:0;background:' + type.color + '"></div>' +
                '</div>' +
              '</div>';
    });
    html += '</div>';

    /* 付费墙 / 完整解读 */
    var unlocked = state.unlocked || !CONFIG.showPaywall;
    html += '<div id="report" class="' + (unlocked ? 'is-unlocked' : '') + '">';

    // 锁定态
    if (CONFIG.showPaywall) {
      html += '<div class="paywall">' +
                '<div class="paywall-icon">🔒</div>' +
                '<h3>完整解读未解锁</h3>' +
                '<p>包含：模式成因分析 · 你的 3 个优势 · 3 个容易卡住的地方<br>· 3 条具体相处建议</p>' +
                '<div class="code-row">' +
                  '<input class="code-input" id="code-input" type="text" placeholder="输入解锁码" autocomplete="off" spellcheck="false">' +
                  '<button class="btn btn-unlock" id="btn-unlock">解锁</button>' +
                '</div>' +
                '<div class="code-msg" id="code-msg"></div>' +
              '</div>';
    }

    // 解锁内容
    html += '<div class="locked-content">';
    html += '<div class="block"><h3>你的模式</h3><p>' + type.essence + '</p></div>';

    html += '<div class="block"><h3>你的优势</h3><ul>';
    type.strengths.forEach(function (x) { html += '<li>' + x + '</li>'; });
    html += '</ul></div>';

    html += '<div class="block"><h3>容易卡住的地方</h3><ul>';
    type.traps.forEach(function (x) { html += '<li>' + x + '</li>'; });
    html += '</ul></div>';

    html += '<div class="block"><h3>相处建议</h3><ul>';
    type.advice.forEach(function (x) { html += '<li>' + x + '</li>'; });
    html += '</ul></div>';

    // 维度详解：只挑最极端的 3 项
    var sorted = scores.slice().sort(function (a, b) {
      return Math.abs(b.score - 50) - Math.abs(a.score - 50);
    }).slice(0, 3);

    html += '<div class="block"><h3>最突出的三个维度</h3><ul>';
    sorted.forEach(function (s) {
      var text = s.score >= 50 ? s.high : s.low;
      html += '<li><strong>' + s.name + '（' + s.score + '）</strong>：' + text + '</li>';
    });
    html += '</ul></div>';

    html += '</div>'; // is-locked
    html += '</div>'; // report

    /* 操作 */
    html += '<div class="result-actions">' +
              '<button class="btn btn-outline" id="btn-copy">复制结果文案</button>' +
              '<button class="btn btn-outline" id="btn-restart">重新测一次</button>' +
            '</div>';

    html += '<p class="disclaimer">本测试为自我觉察工具，不构成心理诊断或专业建议。<br>结果描述基于你此刻的作答，会随状态变化。</p>';

    el.resultRoot.innerHTML = html;

    // 维度条动画
    requestAnimationFrame(function () {
      var fills = el.resultRoot.querySelectorAll('.dim-fill');
      scores.forEach(function (s, i) {
        if (fills[i]) fills[i].style.width = s.score + '%';
      });
    });

    bindResultEvents(scores, type);
  }

  /* ───────── 事件绑定 ───────── */
  function bindResultEvents(scores, type) {
    var input = document.getElementById('code-input');
    var btn = document.getElementById('btn-unlock');
    var msg = document.getElementById('code-msg');

    if (btn) {
      btn.addEventListener('click', function () { tryUnlock(input, msg); });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') tryUnlock(input, msg);
      });
    }

    var btnCopy = document.getElementById('btn-copy');
    if (btnCopy) {
      btnCopy.addEventListener('click', function () {
        var text = '我的关系模式是「' + type.name + '」——' + type.tagline + '。\n' + type.axis;
        if (navigator.clipboard) {
          navigator.clipboard.writeText(text).then(function () {
            btnCopy.textContent = '已复制 ✓';
            setTimeout(function () { btnCopy.textContent = '复制结果文案'; }, 1600);
          });
        }
      });
    }

    var btnRestart = document.getElementById('btn-restart');
    if (btnRestart) {
      btnRestart.addEventListener('click', function () { showScreen('intro'); });
    }
  }

  /* ───────── 卡密校验 ─────────
     当前为前端演示校验，仅用于跑通流程。
     ⚠️ 正式上线必须改为服务端校验：
        POST /api/unlock { code } → { valid: true }
     前端校验可以被绕过（改 JS 即可），不能用于真实收费。
  ─────────────────────────── */
  var DEMO_CODES = ['DEMO-2026', 'MULU-TEST'];

  function tryUnlock(input, msg) {
    var code = (input.value || '').trim().toUpperCase();
    if (!code) {
      msg.className = 'code-msg is-error';
      msg.textContent = '请输入解锁码';
      return;
    }

    // TODO: 替换为服务端校验
    var ok = DEMO_CODES.indexOf(code) !== -1;

    if (ok) {
      state.unlocked = true;
      msg.className = 'code-msg is-ok';
      msg.textContent = '解锁成功';
      var report = document.getElementById('report');
      if (report) report.classList.add('is-unlocked');
    } else {
      msg.className = 'code-msg is-error';
      msg.textContent = '解锁码无效，请检查后重试';
    }
  }

  /* ───────── 启动 ───────── */
  el.btnStart.addEventListener('click', startQuiz);
  el.btnBack.addEventListener('click', goBack);

  // 键盘：1-5 快速作答
  document.addEventListener('keydown', function (e) {
    if (!el.screens.quiz.classList.contains('is-active')) return;
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= 5) {
      var q = state.questions[state.index];
      if (q) pick(q, n);
    }
    if (e.key === 'Backspace') goBack();
  });

})();
