import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import android from './android.mjs';
import ios from './ios.mjs';

const quick = ['a35p', 'ij05'];
const compat = [
  ...quick,
  'a24',
  'a25',
  'a26',
  'a27',
  'a28',
  'a29',
  'a30f',
  'a31',
  'a32',
  'a33',
  'a34',
  'a35s',
  'a35f',
  'a36k',
  'a37',
  'i26se',
  'i26mini',
  'ik04',
  'ik08',
  'iv03',
  'iv51',
  'i27max',
  'i27x',
  'iv12',
];
const runtimes = {
  'iOS-26-0': ['macos-15', '26.0.1', '23A343'],
  'iOS-26-2': ['macos-26', '', '23C52'],
  'iOS-26-4': ['macos-26', '', '23E244'],
  'iOS-26-5': ['macos-26', '', '23F77'],
  'iOS-27-2': ['xcode-27', '27.2', '24B8117'],
  'iOS-27-2-iPhone19-4': ['xcode-27', '27.2', '24B91016s'],
};
const tier = process.argv[2];
const selected = ({ id }) => tier === 'full' || (tier === 'compat' ? compat : quick).includes(id);
const include = [];
for (const [runtime, [runner, xcode]] of Object.entries(runtimes)) {
  const devices = ios.filter((d) => d.runtime === runtime && selected(d));
  // macOS 15 连续创建第四台 iOS 26.0 模拟器时多次卡在 BackBoard。
  const batchSize = runtime === 'iOS-26-0' ? 3 : 5;
  for (let i = 0; i < devices.length; i += batchSize) {
    const batch = devices.slice(i, i + batchSize);
    include.push({
      platform: 'ios',
      runner,
      xcode,
      name: runtime + '-' + batch[0].id,
      devices: batch,
    });
  }
}
for (const device of android.filter(selected)) {
  include.push({
    platform: 'android',
    runner: 'ubuntu-24.04',
    name: device.id + '-API' + device.api,
    devices: [device],
  });
}
const devices = include.flatMap((job) => job.devices);
const expected = { quick: 2, compat: 26, full: 217 }[tier];
if (devices.length !== expected || new Set(devices.map((d) => d.id)).size !== expected) {
  throw new Error('设备计划数量错误或 ID 重复');
}

if (process.argv[3] === 'report') {
  report();
} else {
  console.log('matrix=' + JSON.stringify({ include }));
}

function report() {
  const rows = [];
  let passed = 0;
  let incomplete = 0;
  let scenarios = 0;
  const cases = [
    'search',
    'chat',
    'history',
    'advanced',
    'rotation',
    'refresh',
    'tabs',
    'cache',
    'page',
    'catalog',
  ];
  for (const { id, model, runtime, api } of devices) {
    const read = (file) =>
      existsSync('results/' + id + '/' + file)
        ? readFileSync('results/' + id + '/' + file, 'utf8')
        : '';
    const info = read('device.txt');
    const actual = runtime
      ? info.match(/runtime=(\S+) build=(\S+)/)
      : info.match(/api=(\d+) abi=(\S+)/);
    const os = actual ? actual[1] + ' ' + actual[2] : '—';
    const changed = runtime && actual && actual[2] !== runtimes[runtime][2];
    const { results = [] } = JSON.parse(read('results.json') || '{}');
    const ok = cases.filter((name) =>
      results.some((row) => row.name === name && row.passed === true),
    );
    const failed = results.filter((row) => !row.passed).map((row) => row.name);
    scenarios += ok.length;
    let status;
    if (!actual || !cases.every((name) => results.some((row) => row.name === name))) {
      incomplete++;
      status = results.length ? '未跑完' : '未执行';
    } else if (ok.length === cases.length && info.includes('exit=0')) {
      passed++;
      status = '通过';
    } else {
      status = '失败';
    }
    rows.push(
      [
        id,
        model,
        runtime || 'API ' + api,
        os + (changed ? '（构建不同）' : ''),
        ok.length + '/10',
        status,
        failed.join(', '),
      ].join(' | '),
    );
  }
  const summary = [
    '## Mobile E2E · ' + tier,
    `设备通过 ${passed}/${expected}，失败 ${expected - passed - incomplete}，未完成 ${incomplete}。场景通过 ${scenarios}/${expected * cases.length}。`,
    '',
    'ID | 机型 | 计划系统 | 实际版本及构建或架构 | 场景通过 | 结果 | 失败场景',
    '--- | --- | --- | --- | --- | --- | ---',
    ...rows,
  ].join('\n');
  writeFileSync('summary.md', summary + '\n');
  console.log(summary);
  if (passed !== expected) process.exitCode = 1;
}
