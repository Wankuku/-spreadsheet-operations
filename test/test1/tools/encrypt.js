/**
 * 加密构建脚本 · 48 小时轮换密码
 *
 * 用法：
 *   node tools/encrypt.js
 *   node tools/encrypt.js --start 2026-12-02 --slot-days 2 --count 16
 *
 * 原理（密钥封装）：
 *   1. 生成一把随机主密钥 K
 *   2. 用 K 把题库加密一次 → 密文 C（页面里只有这一份内容）
 *   3. 每个 48 小时窗口生成一个独立密码 P_i，
 *      用 PBKDF2(P_i) 派生的密钥把 K 封装成 wrapped_i
 *   4. 页面收到密码后，逐个尝试解封 → 解出 K → 用 K 解 C
 *
 * 好处：
 *   - 题库只加密一次，页面体积小
 *   - 每个窗口的密码互相独立，拿到当期密码推不出其他窗口的密码
 *   - 窗口过期后该密码自动失效，无需重新部署
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/* ───────── 参数 ───────── */
const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf('--' + name);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
}

const START_DATE = arg('start', new Date().toISOString().slice(0, 10)); // YYYY-MM-DD
const SLOT_DAYS  = parseInt(arg('slot-days', '2'), 10);                // 每窗口天数
const COUNT      = parseInt(arg('count', '16'), 10);                   // 生成多少个窗口
const ITERATIONS = 150000;

/**
 * 简化模式：--simple <密码>
 * 只生成一个长期有效的密码，不做 48 小时轮换。
 * 用于测试阶段。正式上线用轮换模式。
 */
const SIMPLE_PASSWORD = arg('simple', null);

/* ───────── 读取明文源 ───────── */
global.window = {};
require(path.join(__dirname, '..', 'src', 'dimensions.js'));
require(path.join(__dirname, '..', 'src', 'questions.js'));
require(path.join(__dirname, '..', 'src', 'types.js'));

const payloadData = {
  dimensions: global.window.DIMENSIONS,
  questions: global.window.QUESTIONS,
  types: global.window.TYPES,
  likert: global.window.LIKERT
};

if (!payloadData.questions || payloadData.questions.length !== 50) {
  console.error('❌ 题库异常，期望 50 题，实际：', payloadData.questions ? payloadData.questions.length : 0);
  process.exit(1);
}

/* ───────── 主密钥 + 内容加密 ───────── */
const masterKey = crypto.randomBytes(32);
const contentIv = crypto.randomBytes(12);

const contentCipher = crypto.createCipheriv('aes-256-gcm', masterKey, contentIv);
const contentEnc = Buffer.concat([
  contentCipher.update(JSON.stringify(payloadData), 'utf8'),
  contentCipher.final()
]);
const contentTag = contentCipher.getAuthTag();
const contentBlob = Buffer.concat([contentEnc, contentTag]).toString('base64');

/* ───────── 密码生成 ───────── */
// 去掉易混淆字符：0/O、1/I/L
const CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomPassword() {
  const bytes = crypto.randomBytes(8);
  let s = '';
  for (let i = 0; i < 8; i++) s += CHARSET[bytes[i] % CHARSET.length];
  return s.slice(0, 4) + '-' + s.slice(4);
}

function fmtDate(d) {
  return String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0');
}
function isoDate(d) {
  return d.getFullYear() + '-' +
         String(d.getMonth() + 1).padStart(2, '0') + '-' +
         String(d.getDate()).padStart(2, '0');
}

/* ───────── 生成窗口 ───────── */
const parts = START_DATE.split('-').map(Number);
const baseDate = new Date(parts[0], parts[1] - 1, parts[2]);

const slots = [];
const passwordRows = [];
const used = new Set();

/** 把主密钥用某个密码封装成一个 slot */
function makeSlot(n, password, from, to, label) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const kek = crypto.pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');

  const wrapCipher = crypto.createCipheriv('aes-256-gcm', kek, iv);
  const wrapped = Buffer.concat([wrapCipher.update(masterKey), wrapCipher.final()]);
  const wrapTag = wrapCipher.getAuthTag();

  slots.push({
    n: n,
    from: from,
    to: to,
    label: label,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    w: Buffer.concat([wrapped, wrapTag]).toString('base64')
  });

  passwordRows.push({ n: n, label: label, from: from, to: to, password: password });
}

if (SIMPLE_PASSWORD) {
  /* ── 简化模式：一个长期有效的密码 ── */
  makeSlot(1, SIMPLE_PASSWORD.toUpperCase(), '1970-01-01', '2999-12-31', '长期有效');
} else {
  /* ── 轮换模式：每 SLOT_DAYS 天一个密码 ── */
  for (let i = 0; i < COUNT; i++) {
    const start = new Date(baseDate);
    start.setDate(start.getDate() + i * SLOT_DAYS);

    const end = new Date(start);
    end.setDate(end.getDate() + SLOT_DAYS - 1);

    let password;
    do { password = randomPassword(); } while (used.has(password));
    used.add(password);

    makeSlot(i + 1, password, isoDate(start), isoDate(end),
             fmtDate(start) + '–' + fmtDate(end));
  }
}

/* ───────── 输出 payload.js ───────── */
const payloadJs =
  '/* 自动生成，请勿手改。重新生成：node tools/encrypt.js */\n' +
  'window.SECURE = ' + JSON.stringify({
    v: 2,
    iter: ITERATIONS,
    content: { iv: contentIv.toString('base64'), data: contentBlob },
    slots: slots
  }) + ';\n';

const outPath = path.join(__dirname, '..', 'secure', 'payload.js');
fs.writeFileSync(outPath, payloadJs, 'utf8');

/* ───────── 输出密码表 ───────── */
let md = '# 访问密码表\n\n';
md += '> 生成时间：' + new Date().toLocaleString('zh-CN') + '\n';
if (SIMPLE_PASSWORD) {
  md += '> 模式：**简化模式（测试用）** —— 一个长期有效的密码，不轮换。\n\n';
} else {
  md += '> 模式：**轮换模式（正式用）** —— 覆盖 ' + passwordRows[0].from + ' 至 ' +
        passwordRows[passwordRows.length - 1].to + '，每 ' + SLOT_DAYS + ' 天一个。\n\n';
}
md += '| # | 有效期 | 起始日 | 结束日 | 密码 |\n';
md += '|---|---|---|---|---|\n';
passwordRows.forEach(function (r) {
  md += '| ' + r.n + ' | ' + r.label + ' | ' + r.from + ' | ' + r.to + ' | `' + r.password + '` |\n';
});
md += '\n⚠️ 此文件含全部密码，已在 .gitignore 中排除，不要提交、不要外发整份表。\n';

const pwPath = path.join(__dirname, '..', 'secure', 'passwords.md');
fs.writeFileSync(pwPath, md, 'utf8');

/* ───────── 控制台输出 ───────── */
console.log('✅ 已生成', outPath);
console.log('   题库：' + payloadData.questions.length + ' 题');
if (SIMPLE_PASSWORD) {
  console.log('   模式：简化（长期有效，不轮换）');
} else {
  console.log('   模式：轮换 ' + COUNT + ' 个 × ' + SLOT_DAYS + ' 天 = ' + (COUNT * SLOT_DAYS) + ' 天');
}
console.log('   页面体积：' + (payloadJs.length / 1024).toFixed(1) + ' KB');
console.log('   密码表：' + pwPath);
console.log('');
console.log('┌────┬────────────────┬──────────────┐');
console.log('│ #  │ 有效期         │ 密码         │');
console.log('├────┼────────────────┼──────────────┤');
passwordRows.forEach(function (r) {
  const n = String(r.n).padEnd(2);
  const label = r.label.padEnd(14);
  console.log('│ ' + n + ' │ ' + label + ' │ ' + r.password.padEnd(12) + ' │');
});
console.log('└────┴────────────────┴──────────────┘');
