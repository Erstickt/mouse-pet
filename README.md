# DSH Mouse Pet

挂在鼠标上的一根绳子，绳子下面挂着一只贱兮兮的猫。你动鼠标，它就跟着晃；甩得猛了会晕，晕完会生气；你不动它就吐舌头、亮屁股，久了会睡着。

支持 Windows 和 macOS，猫的样子、绳子、台词都可以自定义。

## 运行

需要 Node.js 18 以上。

```bash
npm install
npm start
```

启动后没有窗口，只在系统托盘（macOS 是菜单栏）多一个猫头图标。设置有两种打开方式：右键托盘图标，或者直接右键点猫（见下面"抓猫"）。

如果 `npm install` 卡在下载 Electron（国内网络常见），指定镜像再装：

```bash
ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/ npm install
```

- 不需要任何系统权限，也不需要辅助功能授权。
- macOS 上没有 Dock 图标；Windows 上不占任务栏。
- 猫是画在透明窗口里的，鼠标能直接穿过去，不会挡住你点东西。

## 抓猫

猫挂在鼠标下面，鼠标一动它就跟着动，所以平时点不到它。想点它，得先把它"抓住"：

1. 鼠标从上方往下够到猫身上，猫会**僵住不动**（盯着你看），这一块区域同时变成可点击的。
2. 在猫身上**点右键**，弹出菜单：打开设置… / 隐藏宠物 / 退出。
3. 鼠标移开，猫继续跟着你晃。

几点说明：

- 只有猫**端正地挂着**、鼠标**从上方往下靠近**时才算够到。被甩得横过来或者倒着的时候抓不住，所以平时鼠标从猫旁边路过不会把它卡住。
- 鼠标往下够的时候绳子会松，猫会掉得慢一点，方便你够到它。
- 猫被按住的时候点左键，它会不爽地回一句。

设置窗口也可以从托盘菜单打开，或者用 `--settings` 参数启动：

```bash
dsh-mouse-pet --settings
```

## 托盘菜单

| 项目 | 说明 |
| --- | --- |
| 打开设置… | 图形界面的设置窗口 |
| 显示宠物 | 隐藏 / 显示 |
| 皮肤 | 7 套内置猫 + 你自己放进去的图片皮肤 |
| 贱萌程度 | 0 乖（不闹、不说话）到 3 放肆 |
| 绳长 | 100 / 170 / 260 / 380 像素 |
| 猫的大小 | 0.8 / 1 / 1.3 |
| 气泡台词 | 开 / 关 |
| 开机自启 | 开 / 关 |
| 打开配置文件… | 打开 `config.json` 所在位置 |
| 打开皮肤文件夹… | 放自定义皮肤的地方 |
| 重载配置 | 手动改完 `config.json` 后点一下（保存文件也会自动生效） |
| 退出 | |

## 猫都会干什么

- **待机**：贱笑，眼睛跟着鼠标转，偶尔眨眼。
- **吐舌头 / 斜眼 / 转身亮屁股**：待机时随机犯贱，程度越高越频繁。
- **被甩起来**：鼠标快移或猫摆得厉害时，表情变成"呜呼"。
- **甩晕**：来回猛甩大约一秒会晕，晕完生气（"信不信我挠你"）。
- **落地**：鼠标移到屏幕底部，绳子松了，猫会一屁股坐下并抬头看你。
- **睡觉**：鼠标不动约 25 秒就睡着，冒 Zzz。
- **被按住**：鼠标往下够到它身上就僵住不动，眼神跟着鼠标走；左键戳它会不爽。

贱萌程度设为 0 时，猫只会安静地挂着，不做小动作也不说话。

## 自定义

所有用户数据都在用户数据目录里：

- macOS：`~/Library/Application Support/dsh-mouse-pet/`
- Windows：`%APPDATA%\dsh-mouse-pet\`

### 配色

`config.json` 里的 `cat.colors` 可以覆盖内置皮肤的任意颜色：

```json
{
  "cat": {
    "skin": "orange",
    "colors": { "fur": "#7fd1b9", "harness": "#ff4d6d", "eye": "#ffd23f" }
  }
}
```

可改的字段：`fur` `fur2` `stripe` `tailTip` `earInner` `eye` `nose` `tongue` `outline` `harness` `trim`，三花还有 `patchA` `patchB`，暹罗还有 `point` `paw`。颜色写成 `#rrggbb`。

### 台词

`speech.lines` 按类别覆盖默认台词，每类是一个字符串数组：

```json
{
  "speech": {
    "lines": {
      "idle": ["就这？", "你行不行啊"],
      "annoyed": ["再甩我试试？"]
    }
  }
}
```

类别：`idle` `taunt` `butt` `swing` `dizzy` `annoyed` `sleep` `landed` `wake` `poke`（被戳的时候）。没写的类别用默认台词。

### 图片皮肤

在皮肤文件夹里新建一个目录，里面放 `skin.json` 和图片，然后在托盘菜单里选它。

```
skins/
  my-cat/
    skin.json
    idle.png
    swing1.png
    swing2.png
    dizzy.png
```

```json
{
  "name": "我的猫",
  "anchor": [0.5, 0.08],
  "com": [0.5, 0.55],
  "scale": 1,
  "fps": 6,
  "states": {
    "idle": ["idle.png"],
    "swing": ["swing1.png", "swing2.png"],
    "dizzy": ["dizzy.png"]
  }
}
```

- `anchor`：绳子系在图片的哪个位置（占图片宽高的比例，0~1）。猫会以这里为挂点被拎起来。
- `com`：猫的重心（同样占图片宽高的比例）。猫是绕重心摆的，所以要标在身体中间偏下。
- `scale`：整体放大倍数；`fps`：多张图时的播放帧率。
- `states`：每个状态一张或多张图。状态名有 `idle`（待机）、`swing`（被甩）、`dizzy`（晕）、`annoyed`（生气）、`sleep`（睡）、`taunt`（吐舌头）、`butt`（转身亮屁股）、`landed`（落地）。**只有 `idle` 是必须的**，其他状态缺图时自动用 `idle`。
- 图片建议用透明底 PNG，尺寸 200×200 左右即可。

### 配置文件字段

```json
{
  "pet": { "enabled": true, "openAtLogin": false, "hotkey": "" },
  "rope": { "length": 170, "segments": 16, "width": 3, "color": "#d9a760", "outline": "#6b4423", "anchorX": 0, "anchorY": 0 },
  "cat": { "skin": "orange", "size": 1, "autoScale": true, "colors": {} },
  "physics": { "gravity": 1, "damping": 1, "swing": 1 },
  "behavior": { "cheeky": 2, "speech": true, "sleepAfter": 25, "dizzy": 1, "antic": true },
  "speech": { "font": "", "lines": {} }
}
```

- `pet.hotkey`：显示 / 隐藏的全局快捷键，例如 `"CommandOrControl+Shift+P"`，留空则不注册。
- `rope.anchorX` / `anchorY`：绳子相对鼠标的偏移（像素），想让绳子系在鼠标别的地方时用。
- `cat.autoScale`：按屏幕高度自动放大猫（1080p 为 1 倍）。
- `physics.gravity` 重力、`damping` 阻尼、`swing` 摆动幅度，都是 1 为默认。
- `behavior.sleepAfter`：鼠标不动多少秒后睡着。
- `behavior.dizzy`：多容易晕，0 表示不会晕。
- `behavior.antic`：是否做"亮屁股"这类小动作。
- `speech.font`：气泡字体，留空用系统默认中文字体。

写错的字段会被忽略并回到默认值，数值超出范围会被夹回范围内，不会把程序搞崩。

## 打包

```bash
npm run build:mac    # macOS：dmg + zip
npm run build:win    # Windows：安装包 + 免安装 exe
npm run build        # 两个平台一起
```

产物在 `dist/`。在 macOS 上可以交叉打包 Windows 版；Windows 版没有签名，第一次运行会有 SmartScreen 提示，选"更多信息 → 仍要运行"即可。

打包要下载一些辅助工具，卡住时同样可以走镜像：

```bash
ELECTRON_BUILDER_BINARIES_MIRROR=https://registry.npmmirror.com/-/binary/electron-builder-binaries/ npm run build
```

## 开发

```bash
npm run sim      # 不开窗口，用脚本化的鼠标轨迹跑物理 + 行为状态机
npm run render   # 把所有皮肤 × 表情、动作姿势渲染成 PNG（.tmp/）
npm run icons    # 重新生成应用图标和托盘图标
npm run e2e      # 真的把应用跑起来，用假鼠标轨迹驱动并截图（.tmp/e2e/）
```

想测打包好的应用，把可执行文件路径交给它：

```bash
DSH_PET_E2E_BIN="$PWD/dist/mac-arm64/DSH Mouse Pet.app/Contents/MacOS/DSH Mouse Pet" npm run e2e
```

代码结构：

- `src/main.js`：主进程。每块屏幕一个透明置顶窗口，轮询鼠标位置，托盘菜单，配置读写。
- `src/preload.js`：渲染进程和主进程之间的桥。
- `src/renderer/physics.js`：绳子 + 猫的物理（固定步长 Verlet，绳段只抗拉）。
- `src/renderer/cat.js`：纯代码矢量画的猫，9 种表情。
- `src/renderer/behavior.js`：猫的"脑子"，状态机。
- `src/renderer/overlay.js`：把上面三样接到画布上，只通过 `api` 和外界通信，所以也能在浏览器里预览。"抓猫"的判定也在这里。
- `src/renderer/settings.html` / `settings.js`：图形设置窗口。
- `src/shared/`：默认值、内置皮肤、配置读写（主进程和渲染进程共用）。
- `tools/`：开发工具。
