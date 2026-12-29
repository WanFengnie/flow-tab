# Flow Tab - 极简新标签页

>  一个极简的 Chrome / Chromium 新标签页扩展 (Manifest V3)

![Preview](icons/image.png)



## 安装与使用

### 1. 下载并解压

**方式一：下载发行包**

打开 [Releases](https://github.com/WanFengnie/flow-tab/releases/latest)，在页面下方的 **Assets** 中下载 `flow-tab-v*.zip`

**方式二：下载主分支 ZIP**

点击 [下载主分支 ZIP](https://github.com/WanFengnie/flow-tab/archive/refs/heads/main.zip)，或在仓库首页选择 **Code → Download ZIP**，下载 `flow-tab-main.zip`

任选一种方式，解压到固定目录，打开文件夹，找到与 `newtab.html` 放在一起的 `manifest.json`，加载后请保留这个文件夹，不要移动或删除

### 2. 打开扩展管理页

在浏览器地址栏输入对应的地址，按回车

- Chrome　`chrome://extensions`
- Edge　`edge://extensions`

### 3. 开启开发者模式并加载扩展

1. 在扩展管理页开启 **开发者模式**（Developer mode）
2. 点击 **加载已解压的扩展程序**（Load unpacked）
3. 选择直接包含 `manifest.json` 的文件夹，使用主分支 ZIP 时通常是解压后的 `flow-tab-main` 文件夹
4. 如果提示找不到清单文件，打开刚才选中的目录，检查是否还要再进入一层

### 4. 打开新标签页

确认扩展列表中的 Flow Tab 已启用，按 `Ctrl + T` 打开新标签页

如果浏览器询问是否保留对新标签页的更改，选择保留

### 更新

先备份原目录，将新版文件解压到原目录并覆盖同名文件，确认 `manifest.json` 仍在原来的位置

打开扩展管理页，点击 Flow Tab 的重新加载按钮，再按 `Ctrl + T` 打开新标签页

## 搜索联想与历史记录

右下角设置里的「联网搜索联想」和「记住并显示搜索历史」默认开启，可分别关闭

- 使用 Google、百度或必应时，输入搜索词会向当前搜索引擎请求联想，GitHub 和自定义搜索引擎不请求联网联想
- 搜索历史保存在本机，最多保留最近 20 条，可逐条删除
- 快捷站点自动图标只读取浏览器缓存，手动填写图片网址时会从该地址加载

[问题反馈](https://github.com/WanFengnie/flow-tab/issues) · [MIT 许可](https://github.com/WanFengnie/flow-tab/blob/main/LICENSE)
