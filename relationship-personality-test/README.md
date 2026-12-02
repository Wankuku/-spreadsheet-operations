# relationship-personality-test

亲密关系模式测试 · H5 人格测试。

50 道原创题目，10 个维度，输出雷达图 + 类型解读。

**访问方式：发链接 + 密码。没有密码看不到任何题目。**

---

## 工作方式

```
index.html
  └─ 密码门禁（assets/gate.js）
        └─ 用密码派生密钥，AES-256-GCM 解密 secure/payload.js
              └─ 解密成功才加载 assets/app.js，进入测试
```

- 题库、维度、类型文案全部以**密文**存在 `secure/payload.js`
- 密码不写在任何文件里，只在你脑子里
- 密码错误 → GCM 认证标签校验失败 → 拿不到任何内容
- 纯静态，可直接部署到 GitHub Pages / Cloudflare Pages / 任何静态托管

## 目录

```
.
├── index.html                  入口：门禁 + 应用壳
├── assets/
│   ├── gate.js                 密码校验与解密，解密成功后才加载 app.js
│   ├── app.js                  答题流程、计分、雷达图、结果渲染
│   └── style.css               样式（移动优先，无外部依赖）
├── secure/
│   └── payload.js              加密后的题库（仓库里只有这个，没有明文）
├── src/                        ⚠️ 明文题库，已 gitignore，只在本机
│   ├── dimensions.js
│   ├── questions.js
│   └── types.js
├── tools/
│   ├── encrypt.js              改完题后重新加密
│   └── decrypt.js              用密码还原明文（换机器时救急）
└── docs/
    └── product-design.md       产品设计文档
```

## 改题目的完整流程

```bash
# 1. 改 src/ 下的文件
# 2. 重新加密（密码自己定，注意保管）
node tools/encrypt.js 你的密码

# 3. 本地预览
python -m http.server 8080
# 打开 http://localhost:8080 ，输入刚才的密码

# 4. 提交
git add -A && git commit -m "更新题库"
```

## 换机器 / 丢了 src/

明文没进仓库，靠密码还原：

```bash
node tools/decrypt.js 你的密码
```

还原出的 `src/*.js` 是格式化 JSON，注释和排版会丢失，但内容完整。

## 现状

| 模块 | 状态 |
|---|---|
| 题库（50 题 / 10 维，原创） | ✅ |
| 计分（含 18 道反向题） | ✅ |
| 类型判定（4 象限 + 均衡态） | ✅ |
| 雷达图（内联 SVG） | ✅ |
| 答题交互（进度 / 回退 / 键盘 1–5） | ✅ |
| 密码加密门禁 | ✅ |
| 结果页付费墙 | ⏸ 默认关闭（`app.js` 里 `CONFIG.showPaywall`） |
| 分享结果图 | ⚠️ 待做 |
| 作答数据统计 | ⚠️ 待做（需后端） |

## 安全边界（说清楚，别误判）

这套方案防的是：**没拿到密码的人打开链接**。

防不住的是：

- 拿到密码的人把题目截图/转录出去（任何方案都防不住）
- 密码被转发扩散（建议定期换密码，重新加密即可）
- 专业逆向（密文在本地，理论上可离线爆破，所以密码别用 6 位纯数字）

**它不是账号体系**。如果需要"一人一码、用过即废、能统计谁测过"，那必须上后端。

## 部署

静态托管即可，无需 Node 环境：

- **GitHub Pages**：Settings → Pages → Source 选分支根目录
- **Cloudflare Pages**：Build command 留空，Output directory 填 `.`

⚠️ 仓库当前是 **public**。`docs/product-design.md` 会公开维度模型和类型名称（不含 50 道题目原文）。如果这也不能接受，把 `docs/` 也加进 `.gitignore`。
