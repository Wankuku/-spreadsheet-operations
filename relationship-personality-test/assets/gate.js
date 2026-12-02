/* ═══════════════════════════════════════
   门禁 · 密码解密
   ───────────────────────────────────────
   页面本身不含任何题目。题库以 AES-256-GCM 密文形式存放在
   secure/payload.js 中，只有输入正确密码才能解密出题目。
   密码错误 → 认证标签校验失败 → 拿不到任何内容。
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

  /* ── base64 → Uint8Array ── */
  function b64ToBytes(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  /* ── 用密码派生密钥并解密 ── */
  async function decryptWith(password) {
    var blob = window.SECURE_PAYLOAD;
    if (!blob) throw new Error('PAYLOAD_MISSING');

    var enc = new TextEncoder();
    var baseKey = await crypto.subtle.importKey(
      'raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']
    );

    var key = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: b64ToBytes(blob.salt),
        iterations: blob.iter,
        hash: 'SHA-256'
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    // 密码错误时这里会抛异常（GCM 认证失败）
    var plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(blob.iv) },
      key,
      b64ToBytes(blob.data)
    );

    return JSON.parse(new TextDecoder().decode(plainBuf));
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

    var password = (input.value || '').trim();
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
      var data = await decryptWith(password);
      try { sessionStorage.setItem(STORAGE_KEY, password); } catch (err) { /* 忽略 */ }
      boot(data);
    } catch (err) {
      setLoading(false);
      setMsg('密码不正确，请检查后重试', 'error');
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

    decryptWith(saved).then(function (data) {
      boot(data);
    }).catch(function () {
      try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) {}
    });
  })();

  input.focus();

})();
