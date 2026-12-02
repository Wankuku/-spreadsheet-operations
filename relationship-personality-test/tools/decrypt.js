/**
 * 解密还原脚本（应急用）
 *
 * 用法：
 *   node tools/decrypt.js <密码>
 *
 * 作用：用密码解开 secure/payload.js，把明文题库还原到 src/。
 *       换机器、丢了 src/ 目录时用这个救回来。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PASSWORD = process.argv[2];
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
const blob = global.window.SECURE_PAYLOAD;

/* ── 解密 ── */
const salt = Buffer.from(blob.salt, 'base64');
const iv = Buffer.from(blob.iv, 'base64');
const combined = Buffer.from(blob.data, 'base64');

const tag = combined.subarray(combined.length - 16);
const ciphertext = combined.subarray(0, combined.length - 16);

const key = crypto.pbkdf2Sync(PASSWORD, salt, blob.iter, 32, 'sha256');

let plaintext;
try {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
} catch (e) {
  console.error('❌ 密码错误，或文件已损坏。');
  process.exit(1);
}

const data = JSON.parse(plaintext);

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
console.log('   题目数量：', data.questions.length);
console.log('   注意：还原出的文件是格式化 JSON，注释与排版已丢失。');
