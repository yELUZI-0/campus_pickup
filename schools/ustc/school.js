// 学校模块：中国科学技术大学
// 和学校有关的内容都在这个文件夹里。换学校的方法见 schools/README.md
window.SCHOOL = {
  dir: 'schools/ustc/',
  name: '中国科学技术大学',
  motto: '红专并进，理实交融',
  emblem: 'emblem.svg', // 校徽版权归学校所有，正式使用前请先取得学校同意。留空就不显示
  notice: '非官方项目，与中国科学技术大学校方无关。',

  theme: {
    brand: '#034ea1',     // 主色，取自科大官网校徽
    brandDeep: '#023a7a', // 顶部深色
    brandSoft: '#e1ebf8', // 浅色底
    accent: '#ffd24a',    // 强调色：取餐码、顺路带
    bg: '#eef2f7'         // 页面背景
  },

  // 下面的地点是占位，请换成学校里真实的名称
  // method 决定下单时要填什么：
  //   code    = 凭取餐码
  //   phone   = 凭完整手机号
  //   counter = 在柜台上自己找（店名 + 餐品 + 手机尾号）
  pickupPoints: [
    { id: 'west', name: '西门外卖柜', method: 'code' },
    { id: 'south', name: '南门外卖柜', method: 'phone' },
    { id: 'east', name: '东门取餐台', method: 'counter' }
  ],
  buildings: ['1号楼', '2号楼', '3号楼', '5号楼', '教学楼A'],
  dropSpots: ['一楼大厅', '门口架子', '值班室旁'] // 送到楼下后放在哪里
};
