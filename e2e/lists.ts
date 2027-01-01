import type { Device } from './device.ts';

export async function catalog(d: Device) {
  await d.launch();
  await d.visible('周末装备清单');
  await d.tap('模拟失败');
  await d.visible('请求失败，已模拟离线');
  await d.tap('点击重试');
  await d.visible('山径轻量徒步包');
  await d.absent('请求失败，已模拟离线');
  if (await d.shown('点击加载更多')) await d.tap('点击加载更多');
  await d.scrollTo('已看完全部装备', 'down', 16000);
  await d.visible('林间五片帽');
  await d.tap('返回顶部');
  await d.visible('周末装备清单');
  await d.tap('瀑布流');
  await d.visible('山径轻量徒步包');
  await d.scrollTo('已看完全部装备', 'down', 15000);
  await d.visible('林间五片帽');
  await d.shot('masonry');
}

export async function page(d: Device) {
  await d.launch();
  await d.visible('周末装备清单');
  await d.tap('更多');
  await d.tap('整页滚动');
  await d.visible('周末特选');
  await d.swipe(50, 40, 50, 87, 550);
  await d.visible(/^.*已更新 1 次$/);
  if (await d.shown('点击加载更多')) await d.tap('点击加载更多');
  await d.scrollTo('没有更多了', 'down', 16000);
  await d.visible('林间五片帽');
  await d.absent('周末特选');
  await d.tap('纯刷新');
  await d.visible(/^已更新 0 次.*$/);
  await d.swipe(50, 42, 50, 80, 520);
  await d.visible(/^已更新 1 次.*$/);
  await d.tap('万条数据');
  await d.tap('第 5000 条');
  await d.visible(/^营地记录.*#5000$/);
  await d.tap('到末尾');
  await d.visible(/^营地记录.*#10000$/);
  await d.shot('last');
  await d.tap('返回顶部');
  await d.visible(/^营地记录.*#1$/);
}

export async function refresh(d: Device) {
  await d.launch();
  await d.visible('周末装备清单');
  await d.swipe(50, 39, 50, 95, 850);
  await d.visible('下一站，湖畔营地');
  await d.shot('floor');
  await d.tap('回到装备清单');
  await d.visible('周末装备清单');
  await d.absent('下一站，湖畔营地');
}

export async function tabs(d: Device) {
  await d.launch();
  await d.visible('周末装备清单');
  await d.tap('联动吸顶');
  await d.visible('发现好物', { below: '联动吸顶' });
  await d.visible('山径轻量徒步包');
  await d.swipe(50, 85, 50, 43, 520);
  await d.absent('发现好物', { below: '联动吸顶' });
  await d.visible('推荐');
  await d.swipe(67, 55, 33, 55, 430);
  await d.visible('林间五片帽');
  await d.visible('松林随行保温瓶');
  await d.absent('发现好物', { below: '联动吸顶' });
  await d.shot('linked');
  await d.tap('价格从高');
  await d.visible('落日双人帐篷');
  await d.tap('推荐');
  await d.visible('推荐');
  await d.absent('发现好物', { below: '联动吸顶' });
}

export async function cache(d: Device) {
  await d.launch();
  await d.visible('周末装备清单');
  await d.tap('更多');
  await d.tap('重置');
  await d.visible(/^出发清单 · 9 项.*$/);
  await d.tap('添加');
  await d.visible(/^出发清单 · 10 项.*$/);
  await d.tap(/^.*补给清单 · 10$/);
  await d.visible(/^☑.*补给清单 · 10$/);
  await d.stop();
  await d.launch();
  await d.tap('更多');
  await d.visible(/^出发清单 · 10 项.*$/);
  await d.visible(/^☑.*补给清单 · 10$/);
  await d.tap('深色');
  await d.tap('EN');
  for (let i = 0; i < 6; i++) {
    if (await d.shown('End of list')) break;
    await d.swipe(50, 85, 50, 50, 360);
  }
  await d.visible('End of list');
  await d.shot('cache');
  await d.tap('重置');
  await d.visible(/^出发清单 · 9 项.*$/);
}
