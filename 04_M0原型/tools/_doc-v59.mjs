// 一次性：交接文档更新到 v59（录制器内嵌 ?rec=1）
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const p = join(ROOT, '03_数据与原型', '交接文档.md');
let s = readFileSync(p, 'utf8');
const rep = (a, b, label) => {
  if (!s.includes(a)) { console.log(`⚠ 未命中: ${label}`); return; }
  s = s.split(a).join(b);
};
rep('当前版本：**v58**', '当前版本：**v59**', 'version');
rep('2026-10-23 13:5x（**v58 部署后**）', '2026-10-23 14:1x（**v59 部署后**）', 'date');
rep(
  '（待提交）v58：官方附魔「迅捷/华彩」接入（羽翼护符/亮片/华美发束 改忠实）；遗物大全与获得弹窗的描述兜底修复',
  '（待提交）v59：战斗录制器内嵌游戏页面 —— 访问 ?rec=1 自动录制，右下角「导出日志」按钮\n（v58 已提交：官方附魔「迅捷/华彩」；遗物大全与获得弹窗的描述兜底修复）',
  'commit log',
);
const anchor = '46. **v57 按用户选择题删除**';
const idx = s.indexOf(anchor);
if (idx >= 0) {
  const rest = s.slice(idx);
  const endMatch = rest.match(/\n(?=\d+\. \*\*|## )/);
  const at = endMatch ? idx + endMatch.index : s.length;
  const add = [
    '',
    '47. **录制器内嵌页面（v59）**：`web/template.html` 末尾内置 `initBattleRecorder()`，访问 `http://47.105.123.182:8728/?rec=1` 自动开启（右下角「● 战斗录制中 / 导出日志」按钮，不改变正常玩家体验——不带参数不加载）。F12 的 Console 手动粘贴 `tools/battle-recorder.user.js` 同样可用（首次粘贴若提示 allow pasting，输入 `allow pasting` 回车）。导出 JSON 后用 `node tools/_replay-battle-log.mjs <文件>` 回放对比。',
  ].join('\n');
  s = s.slice(0, at) + add + s.slice(at);
}
writeFileSync(p, s, 'utf8');
console.log('doc v59 updated');
