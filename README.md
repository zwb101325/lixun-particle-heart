<h1 align="center">李峋同款爱心</h1>

<p align="center">灵感来自《点燃我，温暖你》。把一句话写进会跳动的 3D 粒子爱心。</p>

<p align="center">
  <a href="https://zwb101325.github.io/Lighter_and_Princess_Heart_Code/"><strong>在线体验 ↗</strong></a>　·　<a href="#换一句话">换一句话</a>　·　<a href="#拆开看四层粒子">粒子图层</a>　·　<a href="#本地运行">本地运行</a>
</p>

<p align="center">
  <a href="https://zwb101325.github.io/Lighter_and_Princess_Heart_Code/">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/heart-still.png">
      <img src="docs/images/heartbeat.gif" width="880" alt="红色粒子爱心随心跳收放，转向两侧时能看到心形的厚度和中央的 LOVE">
    </picture>
  </a>
</p>

点击上方动图进入在线版。**拖动**爱心看侧面，用**滚轮**拉近或拉远，**双击**画面回到正面。想留住某一刻，点右上角的**暂停**按钮。

## 换一句话

打开右上角的 **☰ 设置**，在「中间文字」里输入名字、日期或两行短句。按回车换行，留空就能隐藏文字。中文和英文各有 8 款字体，混排时可以分别选择。

| 珊瑚红 · `#FF5152` | 薰衣草紫 · `#B785FF` | 冰川蓝 · `#5BE0F7` |
| :---: | :---: | :---: |
| ![珊瑚红爱心，分两行写着点燃我和温暖你](docs/images/coral.png) | ![薰衣草紫爱心，中央是连笔的 Love](docs/images/lavender.png) | ![冰川蓝爱心，中央是数字 520](docs/images/ice.png) |
| 点燃我<br>温暖你 | Love | 520 |
| 马善政毛笔体 · 圆角 50% | Pacifico · 圆角 100% | Georgia · 圆角 0% |

在「爱心颜色」里按 **−** 减到只剩一行，再点对应的色块，就能固定成图中的单色。想让颜色流动起来，点 **＋ 添加颜色**。例如选好红、紫、蓝并把「渐变周期」设为 12 秒，爱心会每隔 4 秒过渡到下一个颜色，按 **红 → 紫 → 蓝 → 红** 循环。

> 想把这句话送给朋友，可以截屏或录屏分享。在线链接打开的是同一个网页，不会把你输入的文字和配色一起传过去。

## 拆开看四层粒子

在「爱心图层」里关掉其他开关，一次只打开一层。下面四张图用的是同一个视角和同一刻的心跳。

| 基础轮廓 | 边缘扩散 | 中心扩散 | 外层光晕 |
| :---: | :---: | :---: | :---: |
| ![粒子勾勒出心形边线](docs/images/outline.png) | ![紧贴轮廓的密集粒子带](docs/images/edge.png) | ![沿心形表面向中央逐渐稀疏的粒子](docs/images/center.png) | ![围绕心形外缘的独立点云](docs/images/halo.png) |
| 勾出心形边线 | 让轮廓更饱满 | 越靠近中心越稀疏 | 随主体扩张向内靠拢 |

试着只打开「基础轮廓」和「外层光晕」，把跳动速度调到 **50 次/分**。你会看到轮廓向外撑开时，光晕往里收，轮廓收缩时，光晕又散开。「底部粒子」和「中间文字」也可以单独开关。

## 调整心跳和声音

- **跳动音效**可选心跳声或沙锤声。默认每分钟跳动 75 次，改变跳动速度，音效会跟着节拍走。
- **背景音乐**提供 4 首曲目，也可以在下拉框里选「上传音乐…」。本地音频只在当前页面播放，刷新后需要重新选择。如果刚打开网页时没有声音，先点一下画面。
- **重置参数**恢复跳动速度、跳动幅度、颗粒数量、颗粒大小和颗粒圆角。只想恢复角度和缩放时，点「重置视图」即可。

## 本地运行

项目使用原生 HTML、CSS 和 JavaScript，无需安装前端依赖。安装 Git 和 Python 3 后，在终端运行以下命令。

```bash
git clone https://github.com/zwb101325/Lighter_and_Princess_Heart_Code.git
cd Lighter_and_Princess_Heart_Code
python -m http.server 8000 --bind 127.0.0.1
```

打开 [本地预览](http://127.0.0.1:8000/)。如果手上已有仓库文件，直接在 `index.html` 所在目录运行最后一条命令即可。

<details>
<summary>从哪里开始读代码？</summary>

| 想了解的部分 | 对应文件 |
| --- | --- |
| 三维心形、粒子分布和渲染 | [particle-cloud.js](particle-cloud.js) · 优先使用 WebGL，无法创建 WebGL 上下文时使用 Canvas 2D |
| 心跳节奏、文字采样、颜色循环和视角 | [heart.js](heart.js) |
| 底部漂浮的粒子 | [floating-dust.js](floating-dust.js) |
| 音乐播放和音效控制 | [player.js](player.js) · [beat-sample.js](beat-sample.js) |
| 设置面板和页面样式 | [index.html](index.html) · [style.css](style.css) |

</details>
