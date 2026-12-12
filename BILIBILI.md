# B 站动态发布计划

规则：**每 3 次小版本更新，发一条 B 站动态**（版本号 +0.01 记一次小更新）。

- 计数以本文件为准：`已累计` 每发一版 +1，发完动态清零。
- 发布后把实际发出的文案、日期、链接补进「发布记录」。
- 动态文案由我在交付时顺手写好，放在下面「待发草稿」里，复制即可发。
- 配图从 `.shots/` 里挑（该目录不进仓库，需要的话我可以单独导出到 `dist/`）。

---

## 自动发布（当前做法：CDP 专用窗口，不碰你的 Cookie 文件）

日常浏览器的 Cookie 库是独占锁的（Edge 复制不出来、直播姬那份是 AES-GCM 且没有 `Local State` 拿不到密钥），所以改成「开一个专用配置目录的 Edge，你在里面扫码登录一次，脚本在页面里调接口」。

```bash
node tools/bili-cdp.cjs launch                        # 起专用窗口（.bili-profile，调试端口 9333）
node tools/bili-cdp.cjs status                        # 看是否已登录
node tools/bili-post.cjs --file post.txt --yes        # 发一条（已登录后直接发）
node tools/bili-cdp.cjs close                         # 关窗口（登录态留在 .bili-profile 里，下次开回来还登着）
```

- 登录态存在 `gunforge/.bili-profile/`（已进 `.gitignore`），Cookie **不会**离开浏览器，也不会写进仓库或聊天记录。
- 接口：`POST https://api.bilibili.com/x/dynamic/feed/create/dyn?csrf=<bili_jct>`，正文 `application/json`、body 为 `{"dyn_req": {...}}`。
  - 之前踩过的坑：用 `application/x-www-form-urlencoded` 塞 `dyn_req=...` 会返回 `code=-400 请求错误`，必须走 JSON。
- 删除：`node tools/bili.cjs delete <dyn_id_str> --yes`（走 cookie 文件那条路，或直接在动态右上角「…」→ 删除）。

<details>
<summary>备选方案：手工给 Cookie</summary>

仓库里还留着零依赖脚本 `tools/bili.cjs`，用浏览器 Cookie 走同一套接口：

```bash
node tools/bili.cjs whoami                        # 只检查登录态，不发文
node tools/bili.cjs post "文案"                    # 预览（默认不发）
node tools/bili.cjs post "文案" --yes              # 真的发出去
node tools/bili.cjs post --file post.txt --yes     # 从文件读文案
node tools/bili.cjs delete <dyn_id_str> --yes      # 删一条动态
```

凭据写在 `gunforge/tools/.bili-cookie.json`（`SESSDATA` / `bili_jct` / `DedeUserID`，已进 `.gitignore`）。Cookie 等价于账号登录态，最稳的是用小号，用完就在 B 站「退出所有设备」。
</details>

**风险提示**：脚本走网页接口，触发风控会返回 `-352`（风控校验）或 `-101`（未登录），隔一阵再试；目前只支持**纯文本动态**。

---

## 状态

| 项目 | 值 |
| --- | --- |
| 已累计小更新 | **3 / 3**（v0.16 引导+图鉴、v0.17 枪械个性+熔炉曲线、v0.18 副本词缀） |
| 下一次该发 | **现在**：草稿 #2（带视频），见下 |
| 上次发布 | 2026-12-06 · 草稿 #1 · [1278583176777695241](https://t.bilibili.com/1278583176777695241) |

---

## 待发草稿 #2（配视频，待发）

**形式**：视频动态（B 站「发动态」→ 上传视频）。视频文件 dist\GUNFORGE-v0.18-promo.mp4（1920×1080 / 30fps / 22.5 秒 / 2.1 MB，静音）。封面可用 dist\promo\f0.png。

**正文**：

【枪匠 GUNFORGE】三个版本一起进来，做了个 20 秒速览

v0.16 先把新人留住：顶部 6 步新手引导，再加一本 95 项的收集图鉴（做过的才显示名字）。
v0.17 两件事：熔炉温度容差随档位收紧（T1 ±120°C，T5 只剩 ±34°C），以及十把枪各给一个特性——铁砧同目标越打越疼、长钉爆头 2.7 倍、雷铸穿透不衰减。
v0.18 每局副本随机一个词缀：疾行 / 装甲 / 汹涌 / 赏金（带风险），或者平稳 / 操练（纯收益），结算按词缀给掉落和经验。

纯前端写的 FPS，浏览器打开就能玩，不用装东西：
https://wduoren.github.io/gunforge/

#独立游戏# #FPS# #游戏开发# #枪械# #开源游戏#

**发布后**：把链接补到下面的记录表，计数清零。

---

## 发布记录

| # | 日期 | 覆盖版本 | 链接 |
| --- | --- | --- | --- |
| 1 | 2026-12-06 12:35 | v0.13 护甲/蓝图/解锁链 · v0.14 更新日志 · v0.15 精英与危险区 | [1278583176777695241](https://t.bilibili.com/1278583176777695241) |

<details>
<summary>草稿 #1 原文（已发布，留档）</summary>

配图：`gunforge/.shots/v13_armor.png`（护甲制造页）、`.shots/alarm2.png`（危险区光环）、`.shots/st_final.png`（开始界面）
（已导出到 `dist/bili-01/`）

```
【枪匠 GUNFORGE】又攒了三轮更新 🎯

最近加的东西有点多，挑重点说：

· 护甲系统：5 档共 15 件护甲和鞋，能用半成品组装、随机品质、能拆解；护甲减伤害、抗控（减速/击退），鞋子加移速
· 蓝图要靠捡：配方默认锁着，拿到配方里任意一种半成品，图纸才会揭开
· 副本按档位解锁：更高档要先清完低一档；煤场不限，随时能去刷燃料
· 精英怪少了（低档副本更少），但技能前摇拉到 1.35~1.75 秒；站进危险圈时脚下会亮一圈红光提醒

顺便，游戏里加了「日志」按钮，每个版本改了什么都能翻。

纯前端写的 FPS，双击网页就能玩、不用装东西：
https://wduoren.github.io/gunforge/

求反馈：枪感、刷本节奏、精英频率，哪个最别扭都行。

#独立游戏# #FPS# #游戏开发# #枪械# #开源游戏#
```

</details>

**发布检查清单**（下次照做）：
- [ ] 链接可访问（`Invoke-WebRequest https://wduoren.github.io/gunforge/` 返回 200）
- [ ] 配图不含调试信息（`?rects=1` 那类截屏不要用）
- [ ] 文案里的版本号与实际线上版本一致（线上 `index.html` 的 `brand-sub`）
- [ ] 发完把链接填进上面的记录表、状态表计数清零

---

## 后续节奏（自动计数）

每发一版我会做三件事：`DATA.changelog` 加一条、`CHANGELOG.md` 加一节、**本文件的计数 +1**。
到 3 就在交付时给出下一条动态草稿，并把「状态」表改成 `待发草稿 #N`。

当前节奏参考（版本间隔不长）：

- v0.13 护甲 / 蓝图 / 解锁链
- v0.14 更新日志
- v0.15 精英更少 + 前摇更长 + 危险区警示
- 之后每 3 个版本一条，大约两周一条动态
