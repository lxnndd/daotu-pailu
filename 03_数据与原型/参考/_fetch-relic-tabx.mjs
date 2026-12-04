// 抓取 STS2 中文维基的遗物数据表（Data:Relic_BETA.tabx）
import { writeFileSync } from 'node:fs';
const urls = [
  'https://sts2.huijiwiki.com/wiki/Data:Relic_BETA.tabx?action=raw',
  'https://sts2.huijiwiki.com/index.php?title=Data:Relic_BETA.tabx&action=raw',
  'https://sts2.huijiwiki.com/api.php?action=parse&page=Data:Relic_BETA.tabx&prop=wikitext&format=json',
  'https://sts2.huijiwiki.com/wiki/Data:Relic_BETA.tabx',
];
for (const url of urls) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 40000);
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    clearTimeout(timer);
    const txt = await res.text();
    console.log(url, '→', res.status, 'len', txt.length, 'head:', JSON.stringify(txt.slice(0, 200)));
    if (res.ok && txt.length > 1000) {
      writeFileSync('C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/参考/_relic_beta.tabx', txt);
      console.log('saved');
      break;
    }
  } catch (e) {
    console.log(url, 'ERR', e && e.message);
  }
}
