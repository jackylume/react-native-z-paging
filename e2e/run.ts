import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Device } from './device.ts';
import { search, chat, history, advanced, rotation } from './details.ts';
import { refresh, tabs, cache, page, catalog } from './lists.ts';

const cases = { search, chat, history, advanced, rotation, refresh, tabs, cache, page, catalog };
const platform = process.env.E2E_PLATFORM;
const device = process.env.E2E_DEVICE?.trim();
if (platform !== 'android' && platform !== 'ios') {
  throw new Error('请将 E2E_PLATFORM 设为 android 或 ios');
}
if (!device) throw new Error('请用 E2E_DEVICE 指定设备序列号或 UDID');

const selected = process.env.E2E_CASES?.split(',').map((name) => name.trim());
for (const name of selected ?? []) {
  if (!Object.hasOwn(cases, name)) throw new Error(`E2E_CASES 中的用例无效：${name}`);
}

const output = resolve(process.env.E2E_OUTPUT || `example/build/e2e/${platform}-${Date.now()}`);
await mkdir(output, { recursive: true });
console.log(`${platform} · ${device} · ${output}`);
const results = [];
const d = new Device(platform, device, output);
try {
  for (const [name, run] of Object.entries(cases)) {
    if (selected && !selected.includes(name)) continue;
    const start = performance.now();
    let error: string | undefined;
    try {
      await run(d);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
      process.exitCode = 1;
      console.error(`失败 · ${name} · ${error}`);
      await d.shot(`failed-${name}`).catch((err) => console.error('失败截图未保存', err));
    }
    const durationMs = Math.round(performance.now() - start);
    const passed = error === undefined;
    results.push({ name, passed, durationMs, error });
    await writeFile(
      join(output, 'results.json'),
      JSON.stringify({ platform, device, results }, null, 2),
    );
    if (passed) console.log(`通过 · ${name} · ${durationMs} ms`);
  }
} finally {
  await d.close();
}
