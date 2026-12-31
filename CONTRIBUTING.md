# 参与贡献

## 三种入口

| 入口 | 用来做什么 |
|---|---|
| **Issue** | 安装问题、Bug、误召回/漏召回反例、使用场景、架构缺口 |
| **Discussion** | 开放式讨论、使用经验分享、方向探讨 |
| **Pull Request** | 你已经改了文档或代码，请求合并 |

不需要先写正式方案，也不需要一次做对。开始改代码前请先看 [`AGENTS.md`](AGENTS.md) 与 [`TODO.md`](TODO.md)。

---

## 提 Issue

点 **New issue**，写清几件事即可：
- 我碰到的问题（含 Node 版本、系统、客户端：DSH / Codex / Claude Code）；
- 怎么复现（请先脱敏）；
- 预期结果 vs 实际结果。

哪怕只给出一个可复现的记忆串味或漏召回反例，也非常有价值。

---

## 提 PR

1. **Fork** 仓库或开新分支；
2. 保持改动小而清晰；
3. 如果改了代码，先跑一遍：
   ```bash
   npm run build
   npx tsc -p tsconfig.tests.json
   npm test
   ```
4. PR 描述写清四行：
   ```text
   改了什么：
   为什么：
   怎么验证：
   已知风险：
   ```

---

## 不要求

- 不要求先写长篇设计文档；
- 不要求熟悉仓库里的全部模块；
- 不要求一次改很多（小而完整、能验证最容易合并）；
- 不要求同意现有所有设计——带着反例来挑战同样受欢迎。

---

## 发布到 npm（维护者）

```bash
npm login
npm run pack:release           # 生成并校验 release/ 下的三个 .tgz
npm publish ./release/pa-memory-core-0.2.2.tgz --access public
npm publish ./release/pa-memory-mcp-0.2.2.tgz --access public
npm publish ./release/dsh-pa-memory-0.2.2.tgz --access public
```

发布时请上传 `release/` 里的 tarball 而不是包目录，这样 `bundledDependencies` 才会被打进去；注意路径要写 `./release/...`，否则 npm 会把 `release/...` 误认成 GitHub 仓库简写。如果账号开启了 2FA，npm 会要求输入验证器的一次性密码。`dsh-pa-memory` 与 `pa-memory-mcp` 的发布包各自内置同版本的 `pa-memory-core`，因此两者都能在空目录单独安装；发布前请确认三个包的版本一致。

---

## 隐私与协议

- 本项目采用 [Apache-2.0](LICENSE) 开源协议，参考其他项目时只借鉴机制，不复制 AGPL 或受限许可证代码。
- 严禁在提交、Issue 或 PR 中包含真实个人信息、聊天导出、本地数据库、`sk-...` 密钥或本机绝对用户名路径。
