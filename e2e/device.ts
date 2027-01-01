import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  createAgentDeviceClient,
  ensureDaemon,
  formatPinnedRef,
  type CaptureSnapshotResult,
  type SnapshotNode,
} from 'agent-device';

const app = 'com.example.zpaging';
type Text = string | RegExp;
type Match = { below?: string; focused?: boolean };

function matches(n: Partial<SnapshotNode>, text: Text) {
  return [n.text, n.label, n.contentDescription, n.value].some(
    (v) => typeof v === 'string' && (typeof text === 'string' ? v === text : text.test(v)),
  );
}

function find(s: CaptureSnapshotResult, text: Text, options: Match = {}) {
  const above = options.below && s.nodes.find((n) => n.rect && matches(n, options.below!))?.rect;
  const candidates = s.nodes.filter((n) => {
    const r = n.rect;
    if (!r || n.visibleToUser === false || n.hittable === false) return false;
    if (!matches(n, text)) {
      if (!n.inheritsLabel || n.parentIndex == null) return false;
      const parent = s.nodes[n.parentIndex];
      if (!parent?.label || !matches({ label: parent.label }, text)) return false;
    }
    if (options.below && (!above || r.y < above.y + above.height - 1)) return false;
    if (options.focused !== undefined && Boolean(n.focused) !== options.focused) return false;
    return (
      r.width > 0 && r.height > 0 && r.y + r.height > 0 && r.y < (s.viewport?.height ?? Infinity)
    );
  });
  // iOS 可能同时给滚动容器和首个按钮标注相同的文本。点击容器中心会落在键盘上。
  return (
    candidates.find((n) => n.kind === 'button') ??
    candidates.find((n) => n.kind === 'text') ??
    candidates.find((n) => n.kind !== 'scroll-area')
  );
}

async function waitFor<T>(label: string, check: () => Promise<T | undefined>, timeout = 10000) {
  const end = Date.now() + timeout;
  do {
    const result = await check();
    if (result !== undefined) return result;
    await delay(160);
  } while (Date.now() < end);
  throw new Error(`等待超时 · ${label}`);
}

export class Device {
  readonly platform: 'ios' | 'android';
  private readonly id: string;
  private readonly output: string;
  private readonly client;
  private opened = false;

  constructor(platform: 'ios' | 'android', id: string, output: string) {
    this.platform = platform;
    this.id = id;
    this.output = output;
    this.client = createAgentDeviceClient({ session: 'zp-' + process.pid, responseLevel: 'full' });
  }

  async launch() {
    if (!this.opened) await ensureDaemon();
    const target =
      this.platform === 'ios' ? { udid: this.id } : { serial: this.id, testIme: false };
    const open = () =>
      this.client.apps.open({
        app,
        platform: this.platform,
        ...target,
        relaunch: true,
        snapshot: false,
      });
    try {
      await open();
    } catch (error) {
      // 部分旧版 Android 从系统桌面回到应用时会短暂读不到进程。
      if (
        this.platform !== 'android' ||
        !(error instanceof Error) ||
        ![`Failed to launch ${app}`, `Could not read process state for ${app}`].includes(
          error.message,
        )
      )
        throw error;
      console.warn('重新启动应用一次 · ' + error.message);
      await delay(600);
      await open();
    }
    this.opened = true;
  }

  async stop() {
    await this.client.apps.close({ app });
  }

  async close() {
    if (this.opened) await this.client.sessions.close();
  }

  private async screen() {
    return waitFor(
      '示例应用前台界面',
      async () => {
        try {
          const s = await this.client.capture.snapshot({ forceFull: true });
          if (s.nodes.length && (!s.appBundleId || s.appBundleId === app)) return s;
        } catch (error) {
          // Android 冷启动时前台窗口可能暂时还没有可访问的节点。
          if (!(
            error instanceof Error && error.message.includes('insufficient foreground app content')
          )) {
            throw error;
          }
        }
      },
      5000,
    );
  }

  async shown(text: Text) {
    return Boolean(find(await this.screen(), text));
  }

  visible(text: Text, options?: Match) {
    return waitFor(`显示 ${text}`, async () => find(await this.screen(), text, options));
  }

  async absent(text: Text, options?: Match) {
    let last;
    try {
      await waitFor(`隐藏 ${text}`, async () => {
        const s = await this.screen();
        const node = find(s, text, options);
        if (!s.truncated && !node) return true;
        last = {
          truncated: s.truncated,
          viewport: s.viewport,
          count: s.nodes.length,
          node,
          parent: node?.parentIndex == null ? undefined : s.nodes[node.parentIndex],
        };
      });
    } catch (error) {
      console.error('最后一次可见性检查', last);
      throw error;
    }
  }

  textById(id: string) {
    return waitFor(id, async () => {
      const node = (await this.screen()).nodes.find((n) => n.identifier === id);
      return node?.text || node?.label || node?.value || undefined;
    });
  }

  async tap(text: Text) {
    let blocked: Error | undefined;
    await waitFor(`点击 ${text}`, async () => {
      const screen = await this.screen();
      const node = find(screen, text);
      if (!node?.ref) return;
      const ref =
        screen.refsGeneration == null
          ? '@' + node.ref
          : formatPinnedRef(node.ref, screen.refsGeneration);
      try {
        await this.client.interactions.press({ ref });
        return true;
      } catch (error) {
        // 只在驱动明确拒绝下发点击时重新定位，避免重复触发已执行的动作。
        if (!(
          error instanceof Error &&
          /cannot be tapped safely|no confirmed resting position|could not be confirmed as the element a tap would reach/.test(
            error.message,
          )
        ))
          throw error;
        if (!blocked) {
          console.warn(`重新定位 ${text} · ${error.message}`, {
            viewport: screen.viewport,
            keyboard: screen.keyboard,
            target: node.rect,
            hittable: node.hittable,
            kind: node.kind,
          });
        }
        blocked = error;
      }
    });
  }

  async type(text: string) {
    await this.client.interactions.type({ text });
  }

  keyboard(visible: boolean) {
    return waitFor(`软键盘 ${visible}`, async () => {
      const status = await this.client.command.keyboard({ action: 'status' });
      if (status.visible === visible) return true;
    });
  }

  private async coordinates() {
    const { viewport } = await this.screen();
    if (!viewport) throw new Error('无法获取窗口尺寸');
    return (x: number, y: number) => ({
      x: Math.round((x * viewport.width) / 100),
      y: Math.round((y * viewport.height) / 100),
    });
  }

  async point(x: number, y: number) {
    const at = await this.coordinates();
    await this.client.interactions.press(at(x, y));
  }

  async swipe(x1: number, y1: number, x2: number, y2: number, durationMs: number) {
    const at = await this.coordinates();
    const from = at(x1, y1);
    const to = at(x2, y2);
    await this.client.interactions.pan({
      ...from,
      dx: to.x - from.x,
      dy: to.y - from.y,
      durationMs,
      settle: true,
    });
  }

  async scrollTo(text: Text, direction: 'up' | 'down', timeout: number) {
    const end = Date.now() + timeout;
    while (!(await this.shown(text))) {
      if (Date.now() >= end) throw new Error(`滚动超时 · ${text}`);
      if (direction === 'down') await this.swipe(50, 80, 50, 35, 350);
      else await this.swipe(50, 42, 50, 65, 490);
    }
  }

  async orient(orientation: 'landscape-left' | 'portrait') {
    const before = (await this.screen()).viewport;
    if (!before) throw new Error('无法获取旋转前的窗口尺寸');
    const result = await this.client.command.orientation({ orientation });
    // Android 的 0 度是设备自然方向，折叠屏和平板可能默认横向。
    const initial = Math.sign(before.width - before.height);
    const expected = this.platform === 'android' ? -initial : orientation === 'portrait' ? -1 : 1;
    let last: string | undefined;
    await waitFor(result.warning || orientation, async () => {
      const v = (await this.screen()).viewport;
      if (!v || Math.sign(v.width - v.height) !== expected) {
        last = undefined;
        return;
      }
      const size = `${v.width}x${v.height}`;
      if (last === size) return true;
      last = size;
    });
  }

  async shot(name: string) {
    await this.client.capture.screenshot({ path: join(this.output, name + '.png') });
  }
}
