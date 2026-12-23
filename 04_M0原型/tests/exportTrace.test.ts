// v210 导出功能回归校验：
// 1) 构建产物（三层试玩.html）不存在战斗中/顶栏导出按钮 btnRecExport，也不存在 initBattleRecorder
// 2) ovTrace（导出对局记录）仅通过 traceHtml() 出现在胜利（showVictory）和失败（showDefeat）结算弹窗中
// 3) 页面全部 <script> 标签通过 new Function 语法校验（零 TS 语法 / 拼写错误）

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const html = readFileSync(join(ROOT, '三层试玩.html'), 'utf8');

test('页面不含任何战斗中/顶栏导出按钮或旧录制器弹窗', () => {
  assert.ok(!html.includes('btnRecExport'), '不应再生成顶栏 btnRecExport 按钮');
  assert.ok(!html.includes('initBattleRecorder'), '应移除旧的 300ms 轮询 initBattleRecorder');
  assert.ok(!html.includes('● 导出'), '顶栏不应出现「● 导出」文案');
});

test('导出按钮 ovTrace 仅在胜利与失败结算面板出现，且导出结构为 daotu-human-trace-v1 JSON', () => {
  const uiDir = join(ROOT, 'web', 'ui');
  const uiSrc = [
    readFileSync(join(ROOT, 'web', 'template.html'), 'utf8'),
    ...readdirSync(uiDir).filter((f) => f.endsWith('.js')).sort().map((f) => readFileSync(join(uiDir, f), 'utf8')),
  ].join('\n');
  assert.ok(uiSrc.includes("id=\"ovTrace\">导出对局记录</button>"));
  assert.ok(uiSrc.includes("format: 'daotu-human-trace-v1'"));

  // traceHtml 只被调用在 showVictory 和 showDefeat（外加 traceHtml 定义本身，共 3 处）
  const matches = uiSrc.match(/\btraceHtml\b/g) ?? [];
  assert.equal(matches.length, 3, `traceHtml 仅应在定义 + 胜利 + 失败 共 3 处出现，实际 ${matches.length}`);
  assert.ok(uiSrc.includes("wireTrace('victory')"));
  assert.ok(uiSrc.includes("wireTrace('defeat')"));
  assert.ok(uiSrc.includes("recStep('play_card'"));
  assert.ok(uiSrc.includes("recStep('choose_map_node'"));
  assert.ok(uiSrc.includes("recStep('event_choice'"));
  assert.ok(uiSrc.includes("recStep('shop_buy'"));
});

test('三层试玩.html 内嵌脚本纯 JS 零语法错误', () => {
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 1, '应至少包含主脚本块');
  for (let i = 0; i < scripts.length; i++) {
    new Function(scripts[i]![1]!);
  }
});
