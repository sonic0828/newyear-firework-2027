// 合规烦恼词库、风格 ① 暗沉压力泡配色、隐藏 SSR 彩蛋球、毒舌神评与动态挑衅战报生成器
// 严格控制在轻松打工/生活自嘲范围，不含敏感或极端负面词

export const WORRY_ITEMS = [
  { word: '内耗', bless: '暴富', colorKey: 'gold', fireworkStyle: 'willow', orbTint: '#252138', rim: '#ffbe55', tagColor: '#ffcf66' },
  { word: '加班', bless: '涨薪', colorKey: 'amber', fireworkStyle: 'chrysanthemum', orbTint: '#2c1e28', rim: '#ff8c42', tagColor: '#ff9b52' },
  { word: '焦虑', bless: '顺遂', colorKey: 'cyan', fireworkStyle: 'ring', orbTint: '#172638', rim: '#58deff', tagColor: '#66e3ff' },
  { word: '熬夜', bless: '早睡', colorKey: 'violet', fireworkStyle: 'ring', orbTint: '#221936', rim: '#bd84ff', tagColor: '#c792ff' },
  { word: '孤单', bless: '脱单', colorKey: 'pink', fireworkStyle: 'heart', orbTint: '#2f1a2d', rim: '#ff6ea8', tagColor: '#ff7fb5' },
  { word: '画饼', bless: '上岸', colorKey: 'mint', fireworkStyle: 'chrysanthemum', orbTint: '#162b2c', rim: '#4ce8a8', tagColor: '#5cf0b5' },
  { word: '穷', bless: '进财', colorKey: 'gold', fireworkStyle: 'willow', orbTint: '#2b241c', rim: '#ffd562', tagColor: '#ffd96a' },
  { word: '水逆', bless: '好运', colorKey: 'cyan', fireworkStyle: 'ring', orbTint: '#16233b', rim: '#75d2ff', tagColor: '#7ad6ff' },
  { word: '拖延', bless: '暴瘦', colorKey: 'pink', fireworkStyle: 'ring', orbTint: '#2e1b29', rim: '#ff769c', tagColor: '#ff82a5' },
  { word: '早八', bless: '免考', colorKey: 'amber', fireworkStyle: 'chrysanthemum', orbTint: '#2b211d', rim: '#ffa854', tagColor: '#ffb262' },
];

export const SSR_ITEM = {
  word: '全年水逆',
  shortLines: ['全年', '水逆'],
  countKey: '水逆',
  bless: '锦鲤附体',
  colorKey: 'gold',
  fireworkStyle: 'willow',
  orbTint: '#3b2108',
  rim: '#ffe97a',
  tagColor: '#ffe066',
  isSsr: true,
};

export const WORRY_MAP = Object.create(null);
for (let i = 0; i < WORRY_ITEMS.length; i++) {
  WORRY_MAP[WORRY_ITEMS[i].word] = WORRY_ITEMS[i];
}

export const SHARE_HINT = '发给那个也在内耗的人';

const TITLE_BY_TOP = {
  内耗: '反内耗爆破手',
  加班: '准点下班捍卫者',
  焦虑: '2027 情绪稳定大师',
  熬夜: '熬夜终结者',
  孤单: '桃花引爆专家',
  画饼: '碎饼上岸先锋',
  穷: '财神特邀爆破手',
  水逆: '水逆退散大法师',
  拖延: '立刻行动满级玩家',
  早八: '早八粉碎机',
};

const DIAGNOSIS_BY_TOP = {
  内耗: '建议把想太多的脑子炸进太平洋',
  加班: '老板画的饼全炸成涨薪礼花',
  焦虑: '坏情绪清零，2027 稳稳拿捏',
  熬夜: '凌晨三点精神支柱（明年早睡）',
  孤单: '桃花雷达已开机，准备脱单',
  画饼: '专治职场大饼，明年直接上岸',
  穷: '2027 财神重点抢救对象',
  水逆: '霉运原地蒸发，好运连轴转',
  拖延: '立刻行动满级，明年直接开挂',
  早八: '早八克星，睡到自然醒体质',
};

export function pickRandomWorry(excludeSet) {
  const candidates = [];
  for (let i = 0; i < WORRY_ITEMS.length; i++) {
    const item = WORRY_ITEMS[i];
    if (!excludeSet || !excludeSet.has(item.word)) candidates.push(item);
  }
  const pool = candidates.length > 0 ? candidates : WORRY_ITEMS;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function resolveBattleTitle(roundTotal, topWord) {
  if (!roundTotal || roundTotal <= 0) return '佛系零内耗大师';
  if (roundTotal >= 45) return '2027 情绪清空核弹手';
  if (topWord && TITLE_BY_TOP[topWord]) return TITLE_BY_TOP[topWord];
  return '2027 情绪稳定大师';
}

export function resolveBattleReport(blitz, topList) {
  const roundTotal = (blitz && blitz.roundTotal) || 0;
  const clearPct = (blitz && blitz.clearPct) || 0;
  const ssrUnlocked = !!(blitz && blitz.ssrUnlocked);
  const counts = (blitz && blitz.roundCounts) || {};

  if (roundTotal <= 0) {
    return {
      title: '佛系零内耗大师',
      stamp: '零烦恼',
      stampTone: 'calm',
      diagnosis: '2026 心如止水 · 一个烦恼都没沾身',
      cta: '一个都没炸，我 2026 真的零烦恼（才怪）',
    };
  }

  const topWord = topList && topList.length > 0 ? topList[0].word : '内耗';
  const topCount = topList && topList.length > 0 ? topList[0].count : 0;
  const topPct = Math.round((topCount * 100) / Math.max(1, roundTotal));
  const isObsessed = roundTotal >= 10 && topCount / roundTotal >= 0.8;
  let uniqueCount = 0;
  const keys = Object.keys(counts);
  for (let i = 0; i < keys.length; i++) {
    if ((counts[keys[i]] | 0) > 0) uniqueCount += 1;
  }
  const isAllTen = uniqueCount >= 10;

  let stamp = '';
  let stampTone = '';
  if (ssrUnlocked) {
    stamp = 'SSR 锦鲤认证';
    stampTone = 'ssr';
  } else if (clearPct === 100) {
    stamp = '完美清零';
    stampTone = 'perfect';
  } else if (isObsessed) {
    stamp = '执念爆破王';
    stampTone = 'obsessed';
  } else if (clearPct > 100) {
    stamp = '超频爆破';
    stampTone = 'overclock';
  } else if (clearPct >= 80) {
    stamp = '差一点!';
    stampTone = 'near';
  }

  const title = clearPct === 100
    ? '100% 完美清零 · 强迫症封神'
    : resolveBattleTitle(roundTotal, topWord);

  let diagnosis = '';
  if (isObsessed) {
    diagnosis = '专炸「' + topWord + '」' + topCount + '次 · 怨气已穿透大气层';
  } else if (isAllTen) {
    diagnosis = '10 系烦恼全清满贯 · 明年全还你好运';
  } else {
    diagnosis = '含' + topWord + '量 ' + topPct + '% · ' + (DIAGNOSIS_BY_TOP[topWord] || '坏情绪清零，明年稳稳拿捏');
  }

  let cta = '';
  if (clearPct === 100) {
    cta = '刚好 100% 完美清零！评论区还有谁？';
  } else if (clearPct > 100) {
    cta = '手速炸穿 ' + clearPct + '%！敢来评论区晒战报吗';
  } else {
    cta = '还差 ' + (100 - clearPct) + '% 清零！不服来破我的记录';
  }

  return { title, stamp, stampTone, diagnosis, cta };
}
