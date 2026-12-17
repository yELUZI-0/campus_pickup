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

  // 取餐点：id 用在二维码链接里，定下来以后不要改
  // 还没确认每个门怎么取餐，所以没有写 method，由下单的同学自己选。
  // 确认后可以加上，例如 { id: 'zhong-bei', name: '中区北门', method: 'code' }，下单时就不用选了：
  //   code    = 凭取餐码
  //   phone   = 凭完整手机号
  //   counter = 自己找（店名 + 餐品 + 手机尾号）
  pickupPoints: [
    { id: 'zhong-bei', name: '中区北门' },
    { id: 'zhong-xi', name: '中区西门' },
    { id: 'dong-bei', name: '东区北门' },
    { id: 'dong-damen', name: '东区大门口' },
    { id: 'dong-xiaoxi', name: '东区小西门' },
    { id: 'xi-bei', name: '西区北门（大门）' },
    { id: 'xi-dong', name: '西区东门' }
  ],
  // 送达地点：目前只有中区宿舍楼，调研后在这里接着加
  buildings: ['中区1号宿舍楼', '中区2号宿舍楼', '中区3号宿舍楼', '中区4号宿舍楼', '中区5号宿舍楼', '中区6号宿舍楼'],
  dropSpots: ['一楼大厅', '门口架子', '值班室旁'] // 占位：送到楼下后放在哪里，还没有调研
};
