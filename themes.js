// 双主题数据配置：顶部 ACTIVE_THEME 切换即可在「元旦跨年」与「除夕春节」间一键复用。
// 自动取系统时间计算告别年份/新年年份（1–3 月仍维持 y-1 → y，4–12 月切换为 y → y+1）。
// 遵循 impeccable 文案原则：称呼无语病、精炼有情绪张力、配专属朱砂印章词与「宜：」短签。

export const ACTIVE_THEME = 'newyear2027';

export function resolveFestivalYears(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth(); // 0..11
  const d = now.getDate();
  const prevYear = m <= 2 ? y - 1 : y;
  const nextYear = prevYear + 1;
  const dateStamp = `${y}.${String(m + 1).padStart(2, '0')}.${String(d).padStart(2, '0')}`;
  return {
    prevYear,
    nextYear,
    prevYearLabel: String(prevYear),
    yearLabel: String(nextYear),
    dateStamp,
  };
}

function buildThemes(now = new Date()) {
  const yrs = resolveFestivalYears(now);
  const P = yrs.prevYearLabel;
  const N = yrs.yearLabel;
  const dateStamp = yrs.dateStamp;

  return {
    newyear2027: {
      id: 'newyear2027',
      yearLabel: N,
      prevYearLabel: P,
      dateStamp,
      title: `告别 ${P} · 点亮 ${N}`,
      subtitle: '点一签，先散旧岁，再燃新年',
      detailCta: '开启 10 秒专属烟花秀 ›',
      detailTitle: '轻点夜空放礼花，或划弧连放',
      showButtonLabel: '燃放 10 秒专属烟花秀',
      showIntroText: `${P}，再见了`,
      ticketTitle: `${N} 跨年限定 · 烟花纪念票根`,
      ticketVenue: '城市天台 · 跨年烟花志',
      farewellPrefix: `告别 ${P}`,
      hopePrefix: `你好 ${N}`,
      dawnEggLine: '旧章翻篇，天亮了',
      lanterns: false,

      palette: {
        skyStops: ['#040711', '#091126', '#111d3d', '#1e2040', '#0c1020'],
        horizonGlow: 'rgba(255, 178, 96, 0.20)',
        riverTop: '#0a1226',
        riverBottom: '#050811',
        cityFar: '#0b1328',
        cityMid: '#080e1f',
        cityNear: '#050813',
        rooftop: '#03050b',
        rooftopRim: 'rgba(244, 208, 134, 0.34)',
        paperText: '#fbf6ea',
        mutedWarm: 'rgba(244, 232, 204, 0.76)',
        accentGold: '#f2c76e',
        accentGoldBright: '#ffe3a3',
        accentGoldHairline: 'rgba(242, 199, 110, 0.32)',
        accentTextDark: '#160f04',
        stampRed: '#d9483b',
        farewellHex: '#a8d4ff',
        winWarm: '#ffcf75',
        winAmber: '#ffae5c',
        winCool: '#a4d6ff',
        winRose: '#f7b2c4',
      },

      // Feed 6 颗祈愿签（2 列 × 3 行）：主词 + 右上角 2 字极简意象角标
      feedWishes: [
        {
          id: 'restart',
          label: '事业重启',
          tag: '破局',
          stamp: '重启大吉',
          farewell: '散去 · 失业与内耗',
          hopeWord: '重新开始',
          blessing: `旧章翻篇，${N} 轻装重启`,
          style: 'willow',
          colorKey: 'gold',
          accent: '#ffd06b',
        },
        {
          id: 'wealth',
          label: '暴富自由',
          tag: '进财',
          stamp: '八方来财',
          farewell: '散去 · 穷忙与加班',
          hopeWord: '暴富',
          blessing: `财源滚滚，${N} 赚得舒心`,
          style: 'crackle',
          colorKey: 'amber',
          accent: '#ffae5c',
        },
        {
          id: 'love',
          label: '甜蜜脱单',
          tag: '赴约',
          stamp: '良缘已至',
          farewell: '散去 · 孤单与错过',
          hopeWord: '脱单',
          blessing: `双向奔赴，${N} 有人并肩`,
          style: 'heart',
          colorKey: 'pink',
          accent: '#ff96bc',
        },
        {
          id: 'study',
          label: '学业上岸',
          tag: '折桂',
          stamp: '金榜题名',
          farewell: '散去 · 焦虑与熬夜',
          hopeWord: '上岸',
          blessing: `长夜终明，${N} 逢考必过`,
          style: 'crossette',
          colorKey: 'cyan',
          accent: '#7ee6ff',
        },
        {
          id: 'health',
          label: '健康平安',
          tag: '安康',
          stamp: '岁岁安康',
          farewell: '散去 · 疲惫与病痛',
          hopeWord: '安康',
          blessing: `无病无忧，${N} 平安顺遂`,
          style: 'floral',
          colorKey: 'mint',
          accent: '#7cf2c0',
        },
        {
          id: 'beauty',
          label: '变美发光',
          tag: '生辉',
          stamp: '光芒万丈',
          farewell: '散去 · 容貌与自卑',
          hopeWord: '发光',
          blessing: `自在舒展，${N} 越活越亮`,
          style: 'strobe',
          colorKey: 'violet',
          accent: '#c9a6ff',
        },
      ],

      farewellWords: ['失业', '内耗', '焦虑', '加班', '孤单', '遗憾'],
      hopeWords: ['重新开始', '暴富', '脱单', '上岸', '健康', '变美'],
      hopeMeta: {
        重新开始: { style: 'willow', colorKey: 'gold', accent: '#ffd06b', stamp: '重启大吉', yi: '宜：轻装重启' },
        暴富: { style: 'crackle', colorKey: 'amber', accent: '#ffae5c', stamp: '八方来财', yi: '宜：接财纳福' },
        脱单: { style: 'heart', colorKey: 'pink', accent: '#ff96bc', stamp: '良缘已至', yi: '宜：奔赴所爱' },
        上岸: { style: 'crossette', colorKey: 'cyan', accent: '#7ee6ff', stamp: '金榜题名', yi: '宜：金榜题名' },
        健康: { style: 'floral', colorKey: 'mint', accent: '#7cf2c0', stamp: '岁岁安康', yi: '宜：岁岁安康' },
        变美: { style: 'strobe', colorKey: 'violet', accent: '#c9a6ff', stamp: '光芒万丈', yi: '宜：自信生辉' },
      },

      // 修复称呼语病：按钮文案与票根抬头分离
      recipients: [
        { id: 'self', chip: '致自己', cardTo: `致 ${N} 的自己` },
        { id: 'parents', chip: '致爸妈', cardTo: '致 亲爱的爸妈' },
        { id: 'lover', chip: '致恋人', cardTo: '致 心爱的你' },
        { id: 'friend', chip: '致闺蜜', cardTo: '致 亲爱的闺蜜' },
      ],

      cardMessages: {
        self: {
          重新开始: `把旧章节留在昨夜的风里，${N} 的每一页，由你亲手起笔。`,
          暴富: `熬过的苦都不会白费，${N} 愿你钱包饱满，步履生风。`,
          脱单: `先稳稳抱住自己，${N} 终有满眼是你的人踏光而来。`,
          上岸: `灯光熄灭前的每一笔，都将照亮你 ${N} 的坦途。`,
          健康: `好好吃饭，安稳入睡，${N} 愿你身轻如风、眼里有光。`,
          变美: `别再苛责镜中的自己，${N} 自信舒展、自带光芒。`,
        },
        parents: {
          重新开始: `谢谢你们一直兜住我的跌倒，${N} 换我带你们去看远方。`,
          暴富: `愿爸妈衣食丰足、心里踏实，${N} 每一天都笑声朗朗。`,
          脱单: `谢谢你们从不催促只盼我欢喜，${N} 愿家里多一分热闹。`,
          上岸: `谢谢你们安静守候我的努力，${N} 我定把好消息带回家。`,
          健康: '新年不求大富大贵，只愿爸妈岁岁常安康、无疾无忧。',
          变美: '时光请走慢些，愿爸妈永远精神矍铄、容光焕发。',
        },
        lover: {
          重新开始: `无论顺风还是逆浪，${N} 都想与你一起重启更好的人生。`,
          暴富: `愿我们既并肩奋斗也共享好运，${N} 逐个兑现小约定。`,
          脱单: `人海拥挤而你正好走来，${N} 仍想牵着你去看每场烟花。`,
          上岸: `你只管奔赴心里的山海，${N} 我在终点为你亮灯鼓掌。`,
          健康: `别把自己绷得太紧，${N} 愿你平安喜乐、夜夜好眠。`,
          变美: '世间烟火璀璨，但在我眼里，你永远最耀眼。',
        },
        friend: {
          重新开始: `所有低谷都留在 ${P}，${N} 咱们轻装上阵、越活越飒！`,
          暴富: '新一年一起发大财、接好运，烦恼全部随烟火散尽！',
          脱单: `愿你 ${N} 遇见坚定偏爱，而我也永远站在你身后。`,
          上岸: `咬牙扛住的你超耀眼，${N} 祝你一战成硕、高分上岸！`,
          健康: `少熬夜、多开心，${N} 愿你元气满满、岁岁平安顺遂。`,
          变美: `美貌和福气都偏心你，${N} 继续自信发光、惊艳四季！`,
        },
      },

      easterEggs: [
        { id: 'egg_2027', name: `${N} 数字阵`, desc: '看完整场 10 秒烟花秀' },
        { id: 'egg_meteor', name: '满屏流星雨', desc: '在夜空划出长弧线' },
        { id: 'egg_dawn', name: '破晓金柳', desc: '告别失业/内耗并点亮重新开始' },
        { id: 'egg_hearts', name: '双心星环', desc: '点亮脱单或左右对称放花' },
        { id: 'egg_golden_rain', name: '万金星雨', desc: '累计燃放 12 发烟花' },
      ],
    },

    // 除夕 / 春节一键复用主题
    spring2027: {
      id: 'spring2027',
      yearLabel: N,
      prevYearLabel: P,
      dateStamp,
      title: '除夕电子烟花 · 迎财神',
      subtitle: '送走旧岁烦忧，点亮满屏福气',
      detailCta: '开启 10 秒除夕礼花秀 ›',
      detailTitle: '轻点夜空放礼花，或划弧连放',
      showButtonLabel: '燃放 10 秒除夕礼花秀',
      showIntroText: '旧岁千般皆翻篇',
      ticketTitle: `${N} 除夕限定 · 纳福纪念票根`,
      ticketVenue: '除夕天台 · 电子礼花志',
      farewellPrefix: '送走旧岁',
      hopePrefix: '新春纳福',
      dawnEggLine: '紫气东来，万象更新',
      lanterns: true,
      palette: {
        skyStops: ['#12050c', '#240814', '#360f1c', '#481720', '#160912'],
        horizonGlow: 'rgba(255, 134, 72, 0.24)',
        riverTop: '#1c0b16',
        riverBottom: '#0b0509',
        cityFar: '#1e0d15',
        cityMid: '#15080f',
        cityNear: '#0e050a',
        rooftop: '#070305',
        rooftopRim: 'rgba(255, 198, 102, 0.36)',
        paperText: '#fff6e8',
        mutedWarm: 'rgba(255, 224, 192, 0.78)',
        accentGold: '#f4c762',
        accentGoldBright: '#ffe49e',
        accentGoldHairline: 'rgba(244, 199, 98, 0.34)',
        accentTextDark: '#260b06',
        stampRed: '#e04133',
        farewellHex: '#b8d8ff',
        winWarm: '#ffd278',
        winAmber: '#ff9b70',
        winCool: '#ffc8a2',
        winRose: '#ff7a70',
      },
      feedWishes: [
        { id: 'restart', label: '迎财神', tag: '纳福', stamp: '财神到家', farewell: '送走 · 穷忙与疲惫', hopeWord: '福', blessing: `财神敲门，${N} 福运满满`, style: 'willow', colorKey: 'gold', accent: '#ffcf6b' },
        { id: 'wealth', label: '发大财', tag: '招财', stamp: '日进斗金', farewell: '送走 · 账单与焦虑', hopeWord: '发', blessing: `八方来财，${N} 富贵盈门`, style: 'crackle', colorKey: 'amber', accent: '#ff9852' },
        { id: 'health', label: '阖家安', tag: '团圆', stamp: '阖家安康', farewell: '送走 · 奔波与操劳', hopeWord: '安康', blessing: `阖家团圆，${N} 岁岁平安`, style: 'floral', colorKey: 'mint', accent: '#7bf2be' },
        { id: 'love', label: '遇良人', tag: '佳期', stamp: '喜结良缘', farewell: '送走 · 孤单与等待', hopeWord: '良缘', blessing: `花好月圆，${N} 幸福美满`, style: 'heart', colorKey: 'pink', accent: '#ff8fb8' },
        { id: 'study', label: '步步高', tag: '青云', stamp: '步步高升', farewell: '送走 · 迷茫与内耗', hopeWord: '高升', blessing: `前程似锦，${N} 步步高升`, style: 'crossette', colorKey: 'cyan', accent: '#7ce7ff' },
        { id: 'beauty', label: '更好看', tag: '喜色', stamp: '鸿运当头', farewell: '送走 · 烦恼与熬夜', hopeWord: '好运', blessing: `红光满面，${N} 越来越顺`, style: 'strobe', colorKey: 'violet', accent: '#e0aaff' },
      ],
      farewellWords: ['失业', '内耗', '焦虑', '加班', '孤单', '遗憾'],
      hopeWords: ['迎财神', '发大财', '阖家安', '遇良人', '步步高', '更好看'],
      hopeMeta: {
        迎财神: { style: 'willow', colorKey: 'gold', accent: '#ffcf6b', stamp: '财神到家', yi: '宜：迎祥纳福' },
        发大财: { style: 'crackle', colorKey: 'amber', accent: '#ff9852', stamp: '日进斗金', yi: '宜：日进斗金' },
        阖家安: { style: 'floral', colorKey: 'mint', accent: '#7bf2be', stamp: '阖家安康', yi: '宜：团圆安康' },
        遇良人: { style: 'heart', colorKey: 'pink', accent: '#ff8fb8', stamp: '喜结良缘', yi: '宜：喜结良缘' },
        步步高: { style: 'crossette', colorKey: 'cyan', accent: '#7ce7ff', stamp: '步步高升', yi: '宜：步步高升' },
        更好看: { style: 'strobe', colorKey: 'violet', accent: '#e0aaff', stamp: '鸿运当头', yi: '宜：鸿运当头' },
      },
      recipients: [
        { id: 'self', chip: '致自己', cardTo: `致 ${N} 的自己` },
        { id: 'parents', chip: '致长辈', cardTo: '致 亲爱的长辈' },
        { id: 'lover', chip: '致爱人', cardTo: '致 心爱的你' },
        { id: 'friend', chip: '致挚友', cardTo: '致 亲爱的挚友' },
      ],
      cardMessages: {
        self: {
          迎财神: `旧岁烦忧随烟消散，${N} 财神到门、万事顺意。`,
          发大财: '愿新的一年财源广进，每一分努力都有丰厚回响。',
          阖家安: `平安是福，团圆是暖，${N} 愿全家岁岁安康。`,
          遇良人: `春风十里不如你，${N} 愿温暖良缘如期而至。`,
          步步高: `辞旧迎新起新程，${N} 事业学业节节高升。`,
          更好看: `除夕红光映笑颜，${N} 自在闪耀、鸿运当头。`,
        },
        parents: {
          迎财神: `祝您新春大吉、福寿绵长，${N} 喜气盈门！`,
          发大财: `祝您财源茂盛、生活红火，${N} 越过越富足！`,
          阖家安: '愿您身体健康、笑口常开，全家平安顺遂一整年。',
          遇良人: '愿家中喜事连连，天天欢声笑语不停歇。',
          步步高: '祝家里人人好运连连、事事顺心如意！',
          更好看: '愿您永远精神矍铄、容光焕发、岁岁欢愉！',
        },
        lover: {
          迎财神: '新的一年，和最爱的人一起接满天福气和财运。',
          发大财: `愿我们一起红红火火，${N} 把好日子越过越好。`,
          阖家安: '万家灯火时，有你就是最安心的团圆。',
          遇良人: `岁岁年年共烟火，${N} 依旧偏爱你。`,
          步步高: '携手迈向新一年，愿我们并肩站上更高处。',
          更好看: '除夕烟火再美，也不及此刻笑着的你。',
        },
        friend: {
          迎财神: `${N} 一起迎财神、接好运，暴富不迷路！`,
          发大财: '新年快乐！愿你钱包越鼓越快、烦恼统统清空。',
          阖家安: '祝你和家人团圆美满、平安顺遂、常乐无忧。',
          遇良人: '愿新的一年桃花朵朵开，有人懂你陪你过四季。',
          步步高: '新年新气象，祝你一路开挂、步步高升！',
          更好看: `除夕快乐！${N} 继续耀眼开心、好运爆棚！`,
        },
      },
      easterEggs: [
        { id: 'egg_2027', name: `${N} 数字阵`, desc: '看完整场 10 秒礼花秀' },
        { id: 'egg_meteor', name: '满屏流星雨', desc: '在夜空划出长弧线' },
        { id: 'egg_dawn', name: '紫气金柳', desc: '送走旧忧迎财神/新起点' },
        { id: 'egg_hearts', name: '双心星环', desc: '点亮良缘或左右对称放花' },
        { id: 'egg_golden_rain', name: '万金星雨', desc: '累计燃放 12 发烟花' },
      ],
    },
  };
}

export const THEMES = buildThemes();

export function getTheme(id = ACTIVE_THEME, now = null) {
  const pool = now ? buildThemes(now) : THEMES;
  return pool[id] || pool.newyear2027;
}
