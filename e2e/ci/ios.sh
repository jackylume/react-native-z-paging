#!/usr/bin/env bash
set -euo pipefail

IFS=$'\t' read -r id runtime model size < <(
  jq -r '[.id,.runtime,.model,(.size // "large")] | @tsv' <<<"$1"
)
kind="com.apple.CoreSimulator.SimDeviceType.$model"
# 同主次版本可使用补丁更新，Duo 必须匹配独立的设备镜像。
IFS=$'\t' read -r identifier version build < <(
  xcrun simctl list runtimes -j | jq -er --arg rt "$runtime" --arg kind "$kind" '
    [.runtimes[] | select(.isAvailable and (.identifier | startswith("com.apple.CoreSimulator.SimRuntime.iOS-"))
      and (.version | split(".")[:2]) == ($rt | split("-")[1:3])
      and any(.supportedDeviceTypes[]; .identifier == $kind))]
    | sort_by(.identifier == ("com.apple.CoreSimulator.SimRuntime." + $rt)) | last
    | if . then [.identifier,.version,.buildversion] | @tsv else error("缺少匹配的镜像或机型 " + $rt + " " + $kind) end'
)
echo "requested=$1" > "$E2E_OUTPUT/device.txt"
echo "runtime=$version build=$build" | tee -a "$E2E_OUTPUT/device.txt"

udid=$(xcrun simctl create "ZPaging-$id" "$kind" "$identifier")
cleanup() {
  xcrun simctl shutdown "$udid" 2>/dev/null || true
  xcrun simctl delete "$udid"
}
trap cleanup EXIT
# 防止某台卡在 BackBoard，耗尽同批剩余设备的运行时间。
boot_device() {
  xcrun simctl boot "$udid" || return 1
  node -e '
    const { execFileSync } = require("node:child_process");
    execFileSync("xcrun", ["simctl", "bootstatus", process.argv[1], "-b"], {
      stdio: "inherit", timeout: 480000, killSignal: "SIGKILL"
    });
  ' "$udid"
}
if ! boot_device; then
  echo "::warning::$id 模拟器启动失败，重置这台临时设备后再试一次"
  xcrun simctl shutdown "$udid" || true
  xcrun simctl erase "$udid"
  boot_device
fi
xcrun simctl ui "$udid" content_size "$size"
test "$(xcrun simctl ui "$udid" content_size)" = "$size"
xcrun simctl install "$udid" "$RUNNER_TEMP/ZPaging.app"
xcrun simctl launch "$udid" com.example.zpaging
prepare_runner() {
  pnpm exec agent-device prepare ios-runner --platform ios --udid "$udid" --timeout 600000
}
if ! prepare_runner; then
  echo "::warning::$id XCTest 启动失败，等待 5 秒后再试一次"
  sleep 5
  prepare_runner
fi
if [[ $model == iPhone-Duo ]]; then
  node --input-type=module - "$udid" <<'JS'
import { createAgentDeviceClient, ensureDaemon } from 'agent-device';
await ensureDaemon();
const client = createAgentDeviceClient({ session: 'ci-duo', responseLevel: 'full' });
await client.apps.open({ platform: 'ios', udid: process.argv[2], app: 'com.example.zpaging', relaunch: true, snapshot: false });
try {
  const { pose } = await client.command.fold({ pose: 'closed' });
  if (pose !== 'closed') throw new Error('Duo 未切换至闭合外屏');
  await client.command.orientation({ orientation: 'portrait' });
} finally {
  await client.sessions.close();
}
JS
fi
E2E_PLATFORM=ios E2E_DEVICE="$udid" pnpm test:e2e
