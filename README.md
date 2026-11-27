# Color Tendency Lab

FarShoreLab 的本地图片色彩分析工具。采样和分析在浏览器内完成，图片无需上传。

## 下载与使用

在 [GitHub Releases](https://github.com/FarShoreLab/color-tendency-lab/releases/latest) 下载所需版本的 HTML。

| 版本 | 文件 | 功能 |
| --- | --- | --- |
| **v0.4.2 Stable Groups** | `color-tendency-lab-v0.4.2.html` | 默认版本，支持多图分组、对比和背景剔除 |
| **v0.4.0 Groups** | `color-tendency-lab-v0.4.0.html` | 早期分组版，支持多图合并、对比和背景规则 |
| **初代 MVP** | `color-tendency-lab-mvp.html` | 单图分析，支持剪贴板粘贴和近白、近黑像素过滤 |

1. 双击 HTML 在浏览器打开，拖入或选择 PNG、JPG、WebP 图片。
2. 在 OKLCH、RGB、HSV、HSL 间切换。拖动旋转点云，滚轮缩放，在右侧查看主色卡和结论。
3. 分组版可新建一组再导入图片，打开「多组对比」。二维图可切换 HSV 的饱和度与明度分布（SV），或 OKLCH 的明度与彩度分布（LC）。

v0.4.0 的「按图片等权」仍按像素计数，遇到损坏图片时可能卡住导入。v0.4.2 使用「按图片等权」时，色卡百分比可能偏低。

## 从源码重建

安装 Node.js 后，在项目目录运行以下命令，`dist/` 中会生成三个可离线打开的单文件 HTML。

```sh
node build.mjs
```

`src/` 按版本存放源码。`template.html` 和 `styles.css` 定义页面和样式，`color.js` 负责色彩转换，`analysis.js` 负责采样与统计，`canvas.js` 绘制图表，`controls.js` 处理导入和交互。

## 许可证

GPL-3.0-or-later，与 FarShoreLab 开源插件一致。见 [LICENSE](LICENSE)。
