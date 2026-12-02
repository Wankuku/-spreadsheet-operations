/**
 * 加密构建脚本
 *
 * 用法：
 *   node tools/encrypt.js <密码>
 *   例：node tools/encrypt.js guanxi2026
 *
 * 作用：把 src/ 下的明文题库、维度、类型文案打包成 JSON，
 *       用 PBKDF2 + AES-256-GCM 加密，输出到 secure/payload.js。
 *
 * 输出文件里只有密文，没有密码、没有明文。密码本身不落盘。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PASSWORD = process.argv[2];
if (!PASSWORD) {
  console.error('❌ 缺少密码。用法：node tools/encrypt.js <密码>');
  process.exit(1);
}

const ITERATIONS = 210000; // PBKDF2 迭代次数

/* ── 读取明文源 ── */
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

const plaintext = JSON.stringify(payloadData);

/* ── 加密 ── */
const salt = crypto.randomBytes(16);
const iv = crypto.randomBytes(12);
const key = crypto.pbkdf2Sync(PASSWORD, salt, ITERATIONS, 32, 'sha256');

const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
const tag = cipher.getAuthTag();

const blob = {
  v: 1,
  iter: ITERATIONS,
  salt: salt.toString('base64'),
  iv: iv.toString('base64'),
  // 密文尾部追加 GCM 认证标签
  data: Buffer.concat([encrypted, tag]).toString('base64')
};

/* ── 输出 ── */
const out = '/* 自动生成，请勿手改。重新生成：node tools/encrypt.js <密码> */\n' +
            'window.SECURE_PAYLOAD = ' + JSON.stringify(blob) + ';\n';

const outPath = path.join(__dirname, '..', 'secure', 'payload.js');
fs.writeFileSync(outPath, out, 'utf8');

console.log('✅ 已生成', outPath);
console.log('   题目数量：', payloadData.questions.length);
console.log('   密文大小：', (out.length / 1024).toFixed(1), 'KB');
console.log('   迭代次数：', ITERATIONS);
console.log('   ⚠️ 密码未写入任何文件，请自行保管。忘记密码只能重新加密。');
