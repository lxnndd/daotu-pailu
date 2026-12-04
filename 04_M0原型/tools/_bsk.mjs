// bsk 辅助：导航 / 同步 / 求值（带 cooperate 上下文）
import { execFileSync } from 'node:child_process';

const BSK = 'C:/Users/10709/.local/bin/bsk.exe';
const SESSION = process.env.BSK_SESSION || 'ienv';

export function bsk(args) {
  return execFileSync(BSK, args, {
    encoding: 'utf8',
    env: { ...process.env, BSK_AUTO_START: '0', BSK_AUTO_UPDATE: 'off' },
    maxBuffer: 128 * 1024 * 1024,
  });
}

export function sync() {
  const raw = bsk(['cooperate', 'sync', '--session', SESSION, '--json']);
  const j = JSON.parse(raw.slice(raw.indexOf('{')));
  const oid = j.observation_id || (j.observation && j.observation.observation_id);
  if (!j.context_id || !oid) throw new Error('sync 未返回 context/observation');
  return { context: j.context_id, observation: oid };
}

export function navigate(url) {
  const { context, observation } = sync();
  try {
    return bsk(['navigate', url, '--session', SESSION, '--context', context, '--observation', observation]);
  } catch (e) {
    // 兜底：重新 sync 后重试一次
    const s2 = sync();
    return bsk(['navigate', url, '--session', SESSION, '--context', s2.context, '--observation', s2.observation]);
  }
}

export function evaluate(expr) {
  const { context, observation } = sync();
  return bsk(['evaluate', '--session', SESSION, '--context', context, '--observation', observation, expr]);
}
