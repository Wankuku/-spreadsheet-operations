/**
 * 解密还原脚本（应急用）
 *
 * 用法：
 *   node tools/decrypt.js <任意一个有效密码>
 *
 * 作用：用密码解封主密钥，把明文题库还原到 src/。
 *       换机器、丢了 src/ 目录时用这个救回来。
 *       任何一个窗口的密码都可以，不要求是当期。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PASSWORD = (process.argv[2] || '').trim().toUpperCase();
if (!PASSWORD) {
  console.error('❌ 缺少密码。用法：node tools/decrypt.js <密码>');
  process.exit(1);
}

/* ── 读取密文 ── */
const payloadPath = path.join(__dirname, '..', 'secure', 'payload.js');
if (!fs.existsSync(payloadPath)) {
  console.error('❌ 找不到 secure/payload.js');
  process.exit(1);
}

global.window = {};
require(payloadPath);
const secure = global.window.SECURE;

if (!secure || !secure.slots) {
  console.error('❌ payload.js 格式不对，期望 v2（含 slots）');
  process.exit(1);
}

/* ── 逐个窗口尝试解封主密钥 ── */
let masterKey = null;
let hitSlot = null;

for (const slot of secure.slots) {
  try {
    const kek = crypto.pbkdf2Sync(PASSWORD, Buffer.from(slot.salt, 'base64'), secure.iter, 32, 'sha256');
    const combined = Buffer.from(slot.w, 'base64');
    const tag = combined.subarray(combined.length - 16);
    const ct = combined.subarray(0, combined.length - 16);

    const d = crypto.createDecipheriv('aes-256-gcm', kek, Buffer.from(slot.iv, 'base64'));
    d.setAuthTag(tag);
    masterKey = Buffer.concat([d.update(ct), d.final()]);
    hitSlot = slot;
    break;
  } catch (e) {
    // 这个窗口不对，继续
  }
}

if (!masterKey) {
  console.error('❌ 密码错误，或不在任何有效窗口内。');
  process.exit(1);
}

/* ── 用主密钥解题库 ── */
let data;
try {
  const combined = Buffer.from(secure.content.data, 'base64');
  const tag = combined.subarray(combined.length - 16);
  const ct = combined.subarray(0, combined.length - 16);

  const d = crypto.createDecipheriv('aes-256-gcm', masterKey, Buffer.from(secure.content.iv, 'base64'));
  d.setAuthTag(tag);
  data = JSON.parse(Buffer.concat([d.update(ct), d.final()]).toString('utf8'));
} catch (e) {
  console.error('❌ 主密钥解封成功，但内容解密失败，文件可能已损坏。');
  process.exit(1);
}

/* ── 还原到 src/ ── */
const srcDir = path.join(__dirname, '..', 'src');
fs.mkdirSync(srcDir, { recursive: true });

function wrap(comment, varName, value) {
  return comment + '\nwindow.' + varName + ' = ' + JSON.stringify(value, null, 2) + ';\n';
}

fs.writeFileSync(path.join(srcDir, 'dimensions.js'),
  wrap('/** 维度定义（解密还原） */', 'DIMENSIONS', data.dimensions), 'utf8');
fs.writeFileSync(path.join(srcDir, 'questions.js'),
  wrap('/** 题库（解密还原） */', 'QUESTIONS', data.questions) +
  '\nwindow.LIKERT = ' + JSON.stringify(data.likert, null, 2) + ';\n', 'utf8');
fs.writeFileSync(path.join(srcDir, 'types.js'),
  wrap('/** 结果类型（解密还原） */', 'TYPES', data.types), 'utf8');

console.log('✅ 已还原到 src/');
console.log('   命中窗口：#' + hitSlot.n + '（' + hitSlot.from + ' ~ ' + hitSlot.to + '）');
console.log('   题目数量：' + data.questions.length);
console.log('   注意：还原出的文件是格式化 JSON，注释与排版已丢失。');
