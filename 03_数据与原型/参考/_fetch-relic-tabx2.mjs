// 多方案尝试抓取 STS2 维基数据（WAF 403 时的备选路径）
import { writeFileSync } from 'node:fs';
const headers = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  'Referer': 'https://sts2.huijiwiki.com/',
};
const urls = [
  'https://sts2.huijiwiki.com/wiki/Special:Export/Data:Relic_BETA.tabx',
  'https://sts2.huijiwiki.com/Data:Relic_BETA.tabx',
  'https://sts2.huijiwiki.com/wiki/Relic',
  'https://sts2.huijiwiki.com/wiki/%E9%81%97%E7%89%A9',
  'http://sts2.huijiwiki.com/wiki/Data:Relic_BETA.tabx?action=raw',
  'https://sts2.huijiwiki.com/api.php?action=query&titles=Data:Relic_BETA.tabx&prop=revisions&rvprop=content&format=json',
];
for (const url of urls) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    const res = await fetch(url, { signal: ctrl.signal, headers, redirect: 'follow' });
    clearTimeout(timer);
    const txt = await res.text();
    const title = (txt.match(/<title>([^<]*)<\/title>/) || [])[1] ?? '';
    console.log(res.status, url, 'len', txt.length, 'title', JSON.stringify(title), 'head', JSON.stringify(txt.slice(0, 120)));
    if (res.ok && txt.length > 2000 && !txt.includes('请稍候')) {
      writeFileSync('C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/参考/_wiki_fetch_' + Date.now() + '.txt', txt);
      console.log('saved');
    }
  } catch (e) {
    console.log('ERR', url, e && e.message);
  }
}
