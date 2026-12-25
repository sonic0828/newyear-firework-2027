# 告别 2026 · 点亮 2027 跨年许愿烟花

一个可在线打开、放烟花、许愿并导出纪念素材的跨年互动网页。

在线体验：https://sonic0828.github.io/newyear-firework-2027/

## 功能

- **动态年份**：自动根据系统时间切换「告别旧年 / 点亮新年」（1–3 月保持跨年过渡，4–12 月切换至下一年度）。
- **自由放花与彩蛋**：轻点夜空绽放礼花，划出长弧线触发流星雨；支持解锁 5 个隐藏彩蛋（进度保存在浏览器 `localStorage`）。
- **10 秒专属烟花秀**：选择「想告别」「想点亮」「致送对象」，播放告别消散 → 心愿爆发 → 新年终章的三幕式烟花秀，并定格为带朱砂印章、日期与「宜：」短签的实体票根。
- **一键分享与导出**：
  - **复制专属链接**：生成 `?f=0&h=0&r=0&play=1` 直达链接，朋友点开即自动播放同一组祝福。
  - **存票根 PNG**：导出 `1080×1920` 高清纪念海报。
  - **导出 4 秒 GIF**：浏览器端纯 JS 快速编码轻量动图，方便发社交平台。
  - **录 10 秒视频**：实时录制含烟花音效的 `.webm` / `.mp4` 视频。

## 致谢与许可

- 烟花物理与多形态礼花算法参考并衍生自开源项目 [NianBroken/Firework_Simulator](https://github.com/NianBroken/Firework_Simulator)（Apache-2.0）。
- 中文字体子集基于 [Noto Sans SC](https://github.com/notofonts/noto-cjk)（SIL Open Font License 1.1），许可文本见 `fonts/OFL-NotoSansSC.txt`。
- 本项目采用 [Apache-2.0](LICENSE) 许可协议。
