import type { Device } from './device.ts';

export async function search(d: Device) {
  await d.launch();
  await d.visible('周末装备清单');
  await d.tap('搜索装备');
  await d.type('zptest');
  await d.keyboard(true);
  await d.visible('没有匹配的装备');
  await d.absent('山径轻量徒步包');
  await d.shot('empty-search');
  await d.tap('清空搜索');
  await d.visible('周末装备清单');
  await d.visible('山径轻量徒步包');
}

export async function chat(d: Device) {
  await d.launch();
  await d.visible('周末装备清单');
  await d.tap('聊天');
  await d.visible('周六七点，湖边见！');
  await d.tap('输入消息');
  const message = 'ZPaging201';
  await d.type(message);
  await d.visible('发送');
  await d.tap('发送');
  await d.visible(message);
  if (d.platform === 'android') await d.visible('输入消息', { focused: true });
  else await d.keyboard(true);
  await d.shot('keyboard');
  await d.tap(message);
  await d.visible('输入消息', { focused: false });
  if (d.platform === 'ios') await d.keyboard(false);
  await d.visible(message);
  await d.visible('周六七点，湖边见！');
  await d.shot('dismissed');
  await d.scrollTo('东岸的视野很好。', 'up', 16000);
  await d.scrollTo('已到最早的消息', 'up', 16000);
  await d.visible('周末去哪儿露营？');
}

export async function history(d: Device) {
  await d.launch();
  await d.visible('周末装备清单');
  await d.tap('更多');
  await d.tap('进阶');
  await d.tap('长聊天');
  await d.visible('营地消息 1000');
  await d.tap('定位历史');
  await d.visible('营地消息 750');
  await d.absent('营地消息 1000');
  await d.point(50, 65);
  await d.visible(/^已选消息 [0-9]+$/);
  const anchor = await d.textById('reading-position');
  await d.shot('before');
  await d.tap('模拟回复');
  await d.visible('模拟回复');
  await d.tap('营地消息 750');
  await d.visible('已选消息 750');
  await d.absent(anchor);
  await d.point(50, 65);
  await d.visible(anchor);
  await d.visible('营地消息 750');
  await d.shot('anchor');
  await d.tap('到最新');
  await d.visible(/^.*晚餐七点开始。$/s);
  await d.visible('营地消息 1000');
  await d.shot('stream');
}

export async function advanced(d: Device) {
  await d.launch();
  await d.visible('周末装备清单');
  await d.tap('更多');
  await d.tap('进阶');
  await d.visible('路线记录 1');
  await d.tap('装备弹窗');
  await d.visible('随行装备');
  await d.tap('关闭弹窗');
  await d.absent('随行装备');
  await d.tap('装备弹窗');
  await d.visible('山径轻量徒步包 · 第 2 次加载');
  await d.absent(/^.*第 1 次加载$/);
  await d.tap('关闭弹窗');
  for (let i = 0; i < 3; i++) {
    await d.swipe(50, 85, 50, 40, 460);
  }
  await d.absent('路线记录 1');
  await d.visible('展开详情');
  await d.tap('展开详情');
  await d.visible('收起详情');
  await d.visible('沿着湖边小径，到达营地。');
  await d.absent('路线记录 1');
  await d.shot('sticky');
  await d.tap('返回顶部');
  await d.visible('路线记录 1');
  await d.tap('收起详情');
  await d.absent('沿着湖边小径，到达营地。');
}

export async function rotation(d: Device) {
  let rotated = false;
  try {
    await d.launch();
    await d.visible('周末装备清单');
    await d.tap('更多');
    await d.tap('进阶');
    await d.visible('路线记录 1');
    rotated = true;
    await d.orient('landscape-left');
    await d.visible('展开详情');
    await d.tap('展开详情');
    await d.visible('收起详情');
    await d.visible('路线记录 1');
    await d.shot('landscape');
    await d.tap('装备弹窗');
    await d.visible('随行装备');
    await d.visible('山径轻量徒步包 · 第 1 次加载');
    await d.orient('portrait');
    rotated = false;
    await d.visible('山径轻量徒步包 · 第 1 次加载');
    await d.tap('关闭弹窗');
    await d.visible('收起详情');
    await d.visible('路线记录 1');
    await d.shot('portrait');
  } catch (error) {
    if (rotated) {
      await d.shot('before-restore').catch(console.error);
      await d.orient('portrait').catch(console.error);
    }
    throw error;
  }
}
