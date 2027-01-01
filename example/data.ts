import type { ImageSourcePropType } from 'react-native';

export type Product = {
  name: string;
  category: string;
  price: number;
  image: ImageSourcePropType;
};

export const products: Product[] = [
  { name: '山径轻量徒步包', category: '徒步', price: 329, image: require('./assets/pack.jpg') },
  { name: '落日双人帐篷', category: '露营', price: 699, image: require('./assets/tent.jpg') },
  { name: '微光复古营地灯', category: '器具', price: 159, image: require('./assets/lamp.jpg') },
  { name: '溪畔折叠椅', category: '露营', price: 219, image: require('./assets/chair.jpg') },
  { name: '云层连帽羽绒服', category: '服饰', price: 569, image: require('./assets/jacket.jpg') },
  { name: '岩脊越野徒步鞋', category: '徒步', price: 459, image: require('./assets/shoe.jpg') },
  { name: '松林随行保温瓶', category: '器具', price: 119, image: require('./assets/bottle.jpg') },
  { name: '暖谷羽绒睡袋', category: '露营', price: 489, image: require('./assets/sleeping.jpg') },
  { name: '林间五片帽', category: '服饰', price: 89, image: require('./assets/cap.jpg') },
];

export const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 450));

export type Message = { id: number; text: string; mine: boolean };

export const messages: Message[] = [
  '周六七点，湖边见！',
  '没问题，我来带帐篷。',
  '营地灯和折叠椅已经放车上了。',
  '夜里降温，记得带睡袋。',
  '我带了热茶和咖啡。',
  '那我准备早餐。',
  '听说能看到日出。',
  '东岸的视野很好。',
  '沿湖有一段木栈道，适合散步。',
  '可以顺路去看看松林。',
  '我来规划路线。',
  '要走多久？',
  '轻松走两小时。',
  '那就带轻一点的背包。',
  '收到，水也带上。',
  '周末去哪儿露营？',
].map((text, i) => ({ id: 16 - i, text, mine: i % 2 === 1 }));
