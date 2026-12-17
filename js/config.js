// 项目设置：取餐点、楼栋、积分等。想改这些内容，只需要改这个文件。
window.CONFIG = {
  appName: '顺手带',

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

  signupPoints: 20,            // 新用户赠送的积分
  rewardOptions: [1, 2, 3, 5], // 下单时可选的报酬
  defaultReward: 2,
  waitOptions: [15, 30, 45],   // 没人接单时，等多少分钟自动取消
  defaultWait: 30,
  etaOptions: [10, 20, 30],    // 接单人预计多少分钟送到

  // 演示用的虚构同学，手机号都不是真实号码
  demoUsers: [
    { id: 'lin', name: '小林', building: '3号楼', phone: '10000000001' },
    { id: 'chen', name: '小陈', building: '3号楼', phone: '10000000002' },
    { id: 'zhou', name: '小周', building: '5号楼', phone: '10000000003' }
  ]
};
