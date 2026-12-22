# akeel · classroom music + presentation

给 Akeel 的课堂站：**背景音乐 + PPT 演示 + 一个后台**。

- 演示（`/p/<slug>`）：浏览器里直接放 `.pptx`（翻页、全屏、动画；批注和 presenter 控制台已收掉），上面浮着**计时器**和**音乐**两个工具。
- 音乐（`/`）：按情绪选，片段池洗牌、3.5 秒交叉淡化，背景循环视频。

- 台前：一个情绪选一个，音乐片段池洗牌、3.5 秒交叉淡化，背景是一段首尾相接的循环视频。
- 台后：`/admin.html` 自己加场景、换循环视频、任意多首曲子，还可以上传 `.pptx`；文件上传到 Sealos OSS。
- 元数据在 SQLite；页面、接口、上传都在同一个 Node 服务里。

## 本地跑

```bash
npm install
ADMIN_PASSWORD=你的密码 npm start
# 播放器  http://localhost:3000
# 后台    http://localhost:3000/admin.html
```

不配 OSS 时，文件存到 `DATA_DIR/media`（默认 `./data/media`），直接能试。

## 后台能做什么

- 新增 / 改名 / 删除场景（`id` 是 URL 里用的短名，比如 `warmup`）
- 给每个场景上传、替换、移除一段循环视频
- 给每个场景加任意多首曲子，改标题，删掉
- 新建 / 改名 / 删除 presentation set（一份 PPT + 一个歌单 + 一个 `/p/<slug>` 地址）
- 每个 set 上传 / 替换 `.pptx`，加歌、改歌名、删歌
- 改完播放器里立刻生效（页面拉 `/api/catalog`）

## 演示模式

一个 **presentation set（演示集）= 一份 PPT + 一个歌单 + 一个 URL**。

- 后台 `Presentations` 里填名字（和可选的 path）→ 新建一个集；它会得到一个地址 `https://<site>/p/<slug>`（列表里有 `copy url`）；
- 每个集里上传 / 替换 `.pptx`，再 `Add tracks` 加歌，就是它的 **playlist**（按列表顺序播放，首尾相接、3.5 秒交叉淡化）；
- 上传 `.pptx` 时会做一次预处理：viewer 不支持文字填充的 alpha，所以把文字 run 的 `alpha` 按白底烘进颜色（deck 里自带的 Echo 重影就靠这个修掉）；
- 前台打开 `/p/<slug>`：浏览器直接解析 `.pptx`（[pptx-viewer](https://github.com/ChristopherVR/ooxml) 4.18.2）并放映，底部是一条半透明的**音乐条**（播放/暂停、上一首/下一首、可点的进度条、音量、静音、曲目名；点唱片圆章也能播放/暂停），左上角是可拖拽的**计时器**（三种样式：`paper` 纸面、`glass` 深色玻璃、`ring` 圆环——ring 时整个组件是一个圆形，进度弧就是它的边，深色磨砂半透明和 glass 同一色系；`Style · Paper` 按钮切换，支持 1/3/5/10 分钟、开始/暂停/继续/重置、到点提示音、拖拽、整体等比缩放（内容跟着变，0.8×–2.4×））；
- 放映是**纯幻灯片**模式：库自带的批注/白板/激光/ presenter 控制台/演示工具条全部收掉（同时拦截对应快捷键和右键菜单），页面顶部是自带的 `‹ n / N › ? EXIT` 小控制条（F = 进入/退出放映；? 显示快捷键）；顶栏的 ⛶ 只切浏览器全屏、不进入放映；`Esc` / `F` 退出；顶栏的 Music 链接已去掉；presenter 备注不再显示（需要的话以后做独立 presenter 窗口）；
- 支持 PPT 翻页笔（它就是个键盘）：PageDown/PageUp、←/→、↑/↓、Space/Shift+Space、Backspace、Home/End、n/p 都能翻页，放映时自己接管这些键，焦点停在计时器控件上也不影响；F5 / Shift+F5 = 从头 / 从当前页开始放映（避免浏览器刷新）；Esc 退出；

- 右上角 `TIMER / MUSIC` 胶囊可以拖动、`⌃` 收成 `•••` 圆点、点开恢复；工具的位置/大小/显隐存在 `localStorage`（`akeel.present.v2`）；
- 字体自托管在 `public/fonts/`（Noto Sans SC / Inter 子集，按这份 deck 的字符裁的），viewer 设了 `googleFonts: false`，不依赖 Google。

首页 `/` 原来的「情绪歌单」音乐页仍然保留，后台下面的 `Music scenes` 就是它用的场景卡。

前端用的是预打包的 `public/vendor/pptx-viewer.js`（4.18.2，约 17.3MB，gzip 后 5.9MB），升级组件后重新打包：

```bash
npm run vendor
```

## 存储

| 东西 | 放哪 |
|---|---|
| 场景、曲目、视频地址 | `DATA_DIR/akeel.db`（SQLite） |
| 音频 / 视频 / PPT 文件 | Sealos OSS，键 `{dev,prod}/{audio,video,deck}/...` |

环境变量（和 wksp2 / studio 同一账号）：

```bash
SEALOS_OSS_ENDPOINT=https://objectstorageapi.hzh.sealos.run
SEALOS_OSS_ACCESS_KEY=4lq7e2z5
SEALOS_OSS_SECRET_KEY=...
SEALOS_OSS_BUCKET=4lq7e2z5-chore
SEALOS_OSS_PUBLIC_URL=https://static-host-4lq7e2z5-chore.sealoshzh.site
```

要点：

- `PUBLIC_URL` 填桶控制台里的 `Current Domain`（如 `https://static-host-...sealoshzh.site`）；
- 对象键统一放在 `akeel/` 下：`akeel/{dev,prod}/{audio,video,deck}/...`；chore 桶是共用的，不要往根上放；
- 这组 key 不能 `MakeBucket`（AccessDenied），桶要先在 Sealos 对象存储控制台建好。

**为什么要 SQLite 了**：之前播放器只读，一份 JSON 就够；现在后台要写，才需要一个事务性的库。一个文件、一个卷，不引数据库服务。

## 部署

1. 推 GitHub，Actions 构建 `ghcr.io/<owner>/akeel:<sha>` 和 `:latest`；
2. Sealos 建应用，镜像填上面那个，端口 **3000**；
3. Sealos 挂一个持久卷到 `/data`（SQLite 和本地媒体都在这里）；
4. 环境变量：

```bash
DATA_DIR=/data
ADMIN_PASSWORD=换成强密码
SESSION_SECRET=随便一串随机字符
SEED_FROM_CATALOG=0
# 加上面五个 SEALOS_OSS_*
```

5. OSS 桶要设为可公开读，并配 CORS（`GET`/`HEAD`，允许站点域名）——播放器是 `fetch` 音频做交叉淡化和离线缓存的，没有 CORS 会取不到。

## 权限

后台是单一密码，登录后写一个 HttpOnly cookie。页面本身是公开的，后台只有 `/admin.html` 和 `/api/admin/*` 需要密码。密码别用 `changeme`。

## 目录

```
akeel/
├── server/
│   ├── index.js        Express：API、鉴权、上传
│   ├── db.js           SQLite 表和种子数据
│   └── storage.js      本地磁盘 / Sealos OSS
├── public/
│   ├── index.html      播放器
│   ├── app.js
│   ├── style.css
│   ├── admin.html      后台
│   ├── admin.js
│   ├── admin.css
│   └── sw.js           Service Worker（离线）
├── Dockerfile
├── package.json
└── README.md
```

## 种子数据

本地第一次启动时，如果 `public/catalog.json` 存在，会用它初始化三个场景（Warm-up / Focus / Discussion）。线上的镜像里 `SEED_FROM_CATALOG=0`，数据库是空的，用后台自己加。
