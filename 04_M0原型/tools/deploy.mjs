// 卡牌对战游戏 · 一键部署到服务器（复用统一部署引擎）
// node tools/deploy.mjs [--full]
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { deployApp, collectDir } = await import(
  pathToFileURL('C:/Users/10709/Desktop/AI/云服务器部署/deploy-core.mjs').href
);

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

try {
  await deployApp({
    service: 'cardgame',
    description: 'cardgame static server (mingchao card pve)',
    port: 8728,
    appDir: '/opt/cardgame/app',
    files: [
      { local: join(ROOT, '三层试玩.html'), rel: 'site/index.html' },
      { local: join(ROOT, 'web', 'server.mjs'), rel: 'server.mjs' },
      { local: join(ROOT, 'web', 'pvp.mjs'), rel: 'pvp.mjs' },
      { local: join(ROOT, 'web', 'pvp-bundle.mjs'), rel: 'pvp-bundle.mjs' },
      ...collectDir(join(ROOT, 'assets'), 'site/assets'),
    ],
    verifyPaths: ['/assets/bg-title.webp', '/assets/icons.js'],
  });
} catch (e) {
  console.error('❌ 部署失败：', e?.message ?? e);
  process.exit(1);
}
