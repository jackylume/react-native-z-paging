#!/usr/bin/env bash
set -euo pipefail

IFS=$'\t' read -r id api profile scale dark pages < <(
  jq -r '[.id,.api,.profile,(.fontScale // 1),(.dark // false),(.pageSize // 4096)] | @tsv' <<<"$1"
)
export PATH="$ANDROID_HOME/cmdline-tools/24.0/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
export ANDROID_AVD_HOME="$RUNNER_TEMP/avd" ANDROID_SERIAL=emulator-5554
mkdir -p "$ANDROID_AVD_HOME" "$E2E_OUTPUT"
info="$E2E_OUTPUT/device.txt"
level="$api"
tag=default
if [[ $api == 37 ]]; then level=37.0; fi
if [[ $pages == 16384 ]]; then tag=google_apis_ps16k; fi
image="system-images;android-$level;$tag;x86_64"
printf 'requested=%s\nimage=%s\n' "$1" "$image" > "$info"

# Ubuntu 自带的旧版 avdmanager 缺少 Pixel 10 系列设备定义。
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" 'cmdline-tools;24.0'
sdkmanager emulator "$image"
config="$ANDROID_AVD_HOME/$id.avd/config.ini"
if ! avdmanager create avd -n "$id" -k "$image" -d "$profile" <<<no; then
  # 部分 avdmanager 无法识别 37.0 和 16 KB 的包名。只借用 35 的硬件配置。
  [[ $api == 37 || $pages == 16384 ]] || exit 1
  test -f "$ANDROID_HOME/system-images/android-$level/$tag/x86_64/system.img"
  base='system-images;android-35;default;x86_64'
  sdkmanager "$base"
  avdmanager create avd -n "$id" -k "$base" -d "$profile" <<<no
  sed -i "s|android-35/default/|android-$level/$tag/|g" "$config"
  sed -i "s|android-35|android-$level|g" "$ANDROID_AVD_HOME/$id.ini"
fi
actual_profile=$(sed -nE 's/^hw\.device\.name[[:space:]]*=[[:space:]]*//p' "$config" | sed 's/\\ / /g')
echo "profile=$actual_profile" >> "$info"
test "$actual_profile" = "$profile"
emulator -avd "$id" -port 5554 -accel on -no-snapshot -no-window -no-audio -no-boot-anim \
  -gpu swiftshader -no-metrics -cores 2 -memory 2560 -camera-front none -camera-back none \
  > "$E2E_OUTPUT/emulator.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
SECONDS=0
device_value() { adb shell "$@" | tr -d '\r'; }
until [[ $(device_value getprop sys.boot_completed 2>/dev/null) == 1 ]]; do
  if ! kill -0 "$pid" 2>/dev/null || (( SECONDS > 300 )); then
    tail -40 "$E2E_OUTPUT/emulator.log"
    exit 1
  fi
  sleep 2
done

adb shell settings put system screen_off_timeout 3600000
adb shell settings put secure show_ime_with_hard_keyboard 1
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard 2>/dev/null || true
adb shell input keyevent 82
if [[ $dark == true ]]; then adb shell cmd uimode night yes; fi
if [[ $scale != 1 ]]; then adb shell settings put system font_scale "$scale"; fi

actual_api=$(device_value getprop ro.build.version.sdk)
abi=$(device_value getprop ro.product.cpu.abi)
actual_scale=$(device_value settings get system font_scale)
keyboard=$(device_value settings get secure show_ime_with_hard_keyboard)
actual_pages=unknown
if (( api >= 29 )); then actual_pages=$(device_value getconf PAGE_SIZE); fi
{
  echo "api=$actual_api abi=$abi fontScale=$actual_scale pageSize=$actual_pages keyboard=$keyboard"
  adb shell getprop ro.build.display.id
  adb shell wm size
  adb shell wm density
  if [[ $dark == true ]]; then device_value cmd uimode night; fi
} | tee -a "$info"
if [[ $actual_api != "$api" || $abi != x86_64 || $keyboard != 1 ||
      ($api -ge 29 && $actual_pages != "$pages") ||
      ($scale != 1 && $actual_scale != "$scale") ]]; then
  echo "设备与测试配置不符，停止 $id" >&2
  exit 1
fi
if [[ $dark == true ]]; then grep -Fxq 'Night mode: yes' "$info"; fi

start_app() {
  timeout -k 10s 120s adb install -r "$RUNNER_TEMP/app-release.apk" &&
    timeout -k 10s 60s adb shell am start -W -n com.example.zpaging/.MainActivity
}
if ! start_app; then
  echo "::warning::$id 安装或启动失败，重新连接后再试一次"
  timeout -k 5s 15s adb reconnect || true
  timeout -k 5s 60s adb wait-for-device
  start_app
fi
# AOSP 桌面冷启动时的无响应弹窗会遮住已打开的示例，仅处理 Launcher3。
if adb shell dumpsys window | grep -E 'mCurrentFocus=.*Application Not Responding: com\.android\.launcher3[ }]'; then
  echo "::warning::$id Quickstep 无响应，关闭系统桌面进程"
  adb shell am force-stop com.android.launcher3
fi
E2E_PLATFORM=android E2E_DEVICE="$ANDROID_SERIAL" pnpm test:e2e
