/* ═══════════════════════════════════════
   门禁 · 密码解密（48 小时轮换）
   ───────────────────────────────────────
   页面本身不含任何题目。

   secure/payload.js 的结构：
     content  —— 用主密钥 K 加密的题库（只有一份）
     slots[]  —— 每个 48 小时窗口一个密码，各自把 K 封装起来

   流程：密码 → PBKDF2 派生 → 解封某个 slot 拿到 K → 用 K 解题库。
   密码错 → 解封失败（GCM 认证不通过）→ 拿不到任何内容。
   ═══════════════════════════════════════ */

(function () {
  'use strict';

  var STORAGE_KEY = 'rpt_pw';

  var gate = document.getElementById('gate');
  var appRoot = document.getElementById('app-root');
  var input = document.getElementById('gate-input');
  var btn = document.getElementById('gate-btn');
  var msg = document.getElementById('gate-msg');
  var form = document.getElementById('gate-form');

  /* ── 工具 ── */
  function b64ToBytes(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function todayISO() {
    var d = new Date();
    function p(n) { return n < 10 ? '0' + n : String(n); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  async function deriveKek(password, saltB64, iterations) {
    var enc = new TextEncoder();
    var baseKey = await crypto.subtle.importKey(
      'raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64ToBytes(saltB64), iterations: iterations, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
  }

  /* ── 解封一个 slot，拿到主密钥 ── */
  async function unwrapSlot(password, slot, iterations) {
    var kek = await deriveKek(password, slot.salt, iterations);
    var buf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(slot.iv) },
      kek,
      b64ToBytes(slot.w)
    );
    return crypto.subtle.importKey(
      'raw', buf, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
    );
  }

  /* ── 用主密钥解出题库 ── */
  async function decryptContent(masterKey, content) {
    var buf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(content.iv) },
      masterKey,
      b64ToBytes(content.data)
    );
    return JSON.parse(new TextDecoder().decode(buf));
  }

  /* ── 用密码尝试解锁 ── */
  async function unlockWith(password) {
    var secure = window.SECURE;
    if (!secure || !secure.slots) throw new Error('PAYLOAD_MISSING');

    var today = todayISO();

    // 优先只试「当期窗口」，避免每次都跑 16 次 PBKDF2
    var active = secure.slots.filter(function (s) {
      return s.from <= today && today <= s.to;
    });

    // 用户设备时间异常时兜底：全量尝试
    var candidates = active.length ? active : secure.slots;

    for (var i = 0; i < candidates.length; i++) {
      try {
        var masterKey = await unwrapSlot(password, candidates[i], secure.iter);
        return await decryptContent(masterKey, secure.content);
      } catch (e) {
        // 这个窗口不对，继续试下一个
      }
    }
    throw new Error('BAD_PASSWORD');
  }

  /* ── 解密成功后装载应用 ── */
  function boot(data) {
    window.DIMENSIONS = data.dimensions;
    window.QUESTIONS = data.questions;
    window.TYPES = data.types;
    window.LIKERT = data.likert;

    var s = document.createElement('script');
    s.src = 'assets/app.js';
    s.onload = function () {
      gate.classList.add('is-gone');
      appRoot.hidden = false;
      setTimeout(function () { gate.style.display = 'none'; }, 420);
    };
    document.body.appendChild(s);
  }

  function setMsg(text, type) {
    msg.textContent = text || '';
    msg.className = 'gate-msg' + (type ? ' is-' + type : '');
  }

  function setLoading(on) {
    btn.disabled = on;
    btn.textContent = on ? '验证中…' : '进入测试';
    input.disabled = on;
  }

  async function handleSubmit(e) {
    if (e) e.preventDefault();

    var password = (input.value || '').trim().toUpperCase();
    if (!password) {
      setMsg('请输入访问密码', 'error');
      input.focus();
      return;
    }

    if (!window.crypto || !window.crypto.subtle) {
      setMsg('当前环境不支持加密解密，请用 https 或 localhost 打开', 'error');
      return;
    }

    setLoading(true);
    setMsg('');

    try {
      var data = await unlockWith(password);
      try { sessionStorage.setItem(STORAGE_KEY, password); } catch (err) { /* 忽略 */ }
      boot(data);
    } catch (err) {
      setLoading(false);
      setMsg('密码不正确，或已过期。请向发送者索取当前密码。', 'error');
      input.select();
      gate.classList.add('is-shake');
      setTimeout(function () { gate.classList.remove('is-shake'); }, 400);
    }
  }

  form.addEventListener('submit', handleSubmit);

  /* ── 刷新页面时自动重试（仅同一标签页会话内） ── */
  (function autoRetry() {
    var saved;
    try { saved = sessionStorage.getItem(STORAGE_KEY); } catch (e) { return; }
    if (!saved) return;

    unlockWith(saved).then(function (data) {
      boot(data);
    }).catch(function () {
      try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) {}
    });
  })();

  input.focus();

})();
