# BLUE MOON

一个基于 Electron 的桌面音乐播放器（应用内名称仍为 BLUEM · 蓝音）。

聚合网易云音乐、QQ 音乐、波点音乐、Spotify 的检索与播放，Apple Music 作为试听兜底；
内置横屏「Rhine」式重排界面、滚动歌词、歌词点击跳转、外语歌词中文翻译、收藏分页、歌单导入等功能。

> 说明：仓库只包含源码。第三方版权素材（美术、字体、曲库试听直链）没有上传，见下方「恢复素材」。

## 功能

- 多平台检索：网易云 / QQ 音乐 / 波点 / Spotify / 本地，默认检索网易云
- 扫码登录网易云、QQ 音乐；登录后解锁音质选项、导入歌单、同步收藏与点赞
- 播放：整首 / 试听、歌单队列、上一首 / 下一首、进度与音量、播放模式
- 歌词：自动获取、滚动高亮、**点击某一句跳到对应时间**、**外语歌词显示官方中文翻译**
- 界面：横屏重排（档案 / 歌词 / 队列）、统一滚动条、分页、隐藏系统标题栏的自定义窗口条
- 中文字体统一（可替换），英文与数字保持原字体

## 目录结构

```
main.js            Electron 主进程：本地静态服务（127.0.0.1:51730 起）+ 无边框窗口
platforms.js       各音乐平台接口：检索 / 推荐 / 专辑 / 播放地址 / 歌词 / 扫码登录 / 音质 / 歌单
preload.js         预加载脚本，只暴露平台接口，不暴露 Node 能力
web/               播放器前端（原生 JS + CSS，无构建步骤）
  index.html       入口
  app.js           播放、收藏、歌单、分页、歌词、设置
  platforms-ui.js  平台切换、账号面板、歌词翻译、检索状态
  library-import.js 导入平台歌单 / 同步喜欢
  album.js         专辑页
  rhine-*.js/.css  横屏重排与动效
  window-frame.js/.css  自定义窗口条（拖动 / 最小化 / 最大化 / 关闭）
  cjk-font.css     中文字体（按 unicode-range 只接管中日韩字符）
  catalog.json     内置曲库（未上传，见 catalog.example.json）
```

## 运行

需要 Node.js 18+ 与 Electron。

```bash
npm install
npm install --save-dev electron   # 项目本身不带 Electron 依赖
npx electron .
```

- 首次启动后，在「设置」里扫码登录各平台。
- Apple Music 完整播放需要在 `web/apple-music.config.js` 填入 developerToken（留空则只用 30 秒试听）。
- 账号凭据保存在系统用户目录（`%APPDATA%/BLUEM`），不会进入仓库。

## 恢复素材

仓库不含以下内容，请自行放到对应位置：

| 路径 | 说明 |
| --- | --- |
| `web/art/*.png / *.jpg / *.webp / *.svg / *.mp4` | 界面美术（封面、角色、背景视频等） |
| `web/art/p3r-logo.png` | 窗口图标 |
| `web/fonts/*.otf / *.ttf` | 标题与正文字体 |
| `web/fonts/qingniao-meihei.ttf` | `cjk-font.css` 使用的中文字体 |
| `web/catalog.json` | 内置曲库，格式见 `web/catalog.example.json` |

缺少这些文件时应用仍可启动，图片会显示为空白、中文会回退到系统字体。

## 已知限制

- 播放地址、歌词等接口为各平台网页端接口的非官方调用，仅供学习交流，请勿用于商业用途。
- 波点音乐没有公开的网页播放接口，只做登录与检索，播放会跳转到官方页面。
- 试听片段的歌词跳转会被限制在片段时长内。

## 第三方许可

- `web/art/urbanist.ttf`：Urbanist 字体，SIL Open Font License 1.1（见 `web/art/Urbanist-OFL.txt`）。
- Electron：MIT。
- 其余美术、字体、曲目试听直链版权归各自权利人所有，未随仓库分发。
