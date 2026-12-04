// 二次整理：把末尾 92-95 条移入第七节，并拆开粘连的 90/91 条
import { readFileSync, writeFileSync } from 'node:fs';
const p = 'C:/Users/10709/Desktop/AI/卡牌对战游戏/03_数据与原型/交接文档.md';
let s = readFileSync(p, 'utf8');

// 1) 取出末尾 92-95 条
const i92 = s.indexOf('92. **修复（v89）**');
if (i92 < 0) throw new Error('92 not found');
const tailPart = s.slice(i92).trim();
s = s.slice(0, i92).trimEnd() + '\n\n';

// 2) 拆开粘连的 90/91
const glue = '（v87）**：顶栏新增「测试台」按钮。';
const idx = s.indexOf(glue);
if (idx < 0) throw new Error('glue not found');
const lineEnd = s.indexOf('\n', idx);
const line = s.slice(s.lastIndexOf('\n', idx) + 1, lineEnd);
const cut = line.indexOf('91. **测试台入口调整（v88）**');
if (cut > 0) {
  const first = line.slice(0, cut).trimEnd();
  const second = line.slice(cut).trim();
  s = s.replace(line, first + '\n\n' + second);
}

// 3) 插入到第八节之前
const eight = s.indexOf('## 八、最近提交记录');
s = s.slice(0, eight) + tailPart + '\n\n' + s.slice(eight);

writeFileSync(p, s, 'utf8');
console.log('ok, lines:', s.split('\n').length);
