// 项目设置：积分、时间、信用分和规则。和学校有关的内容（校徽、取餐点、楼栋）在 schools/ 文件夹里。
(function () {
const building = i => window.SCHOOL.buildings[i % window.SCHOOL.buildings.length];

window.CONFIG = {
  appName: '顺手带',
  slogan: '取餐路上，帮同学多拿一份',

  // 联网版：网页放在 cloudHost 上时，数据存在腾讯云，所有手机共用；放在别处（例如 GitHub）就是演示版
  cloudHost: 'campus-pickup-d1gfst2u59c9909db-1563874840.tcloudbaseapp.com',
  cloudApi: 'https://campus-pickup-d1gfst2u59c9909db-1563874840.ap-shanghai.app.tcloudbase.com/api',

  // 取餐点、楼栋和放餐位置由学校模块提供，见 schools/ 文件夹
  pickupPoints: window.SCHOOL.pickupPoints,
  buildings: window.SCHOOL.buildings,
  dropSpots: window.SCHOOL.dropSpots,

  // 积分
  signupPoints: 20,            // 新用户赠送的积分
  rewardOptions: [1, 2, 3, 5], // 下单时可选的报酬
  defaultReward: 2,
  grantPoints: 5,              // 管理员每次赠送的积分

  // 时间（分钟）
  waitOptions: [15, 30, 45],   // 没人接单时，等多久自动取消
  defaultWait: 30,
  etaOptions: [10, 20, 30],    // 接单人预计多久送到
  warnBefore: 2,               // 自动取消前多久提醒下单人
  lateCancel: 20,              // 超过预计时间这么久还没送到，下单人可以取消

  // 信用分：满分100，低于 min 就不能接单
  credit: { start: 100, max: 100, min: 60, thanks: 1, giveBack: -2, late: -5, fault: -10 },

  // 一趟最多带几份：送满 newcomerRuns 单之前算新手
  newcomerRuns: 3,
  newcomerLimit: 3,
  carryLimit: 8,

  // 演示用的邀请码。代码是公开的，所以它只用来演示，不能真的拦住外人
  inviteCode: 'DEMO2026',

  cloudAnnouncement: '这是联网测试版，所有人共用测试身份，请勿填写真实手机号和取餐码。',
  announcement: '这是演示版，请不要填写真实的手机号和取餐码。',

  // 演示用的虚构同学，手机号都不是真实号码
  demoUsers: [
    { id: 'lin', name: '小林', building: building(2), phone: '10000000001', runs: 1 },
    { id: 'chen', name: '小陈', building: building(2), phone: '10000000002', runs: 6 },
    { id: 'zhou', name: '小周', building: building(3), phone: '10000000003', runs: 0 }
  ],

  // 规则页的内容。上面的信用分数值如果改了，这里的文字也要跟着改
  rules: [
    { title: '积分', items: [
      '下单时先冻结报酬，送达后转给接单同学，取消则全部退回。',
      '积分只用于互助，不能购买、转让或提现。'
    ] },
    { title: '餐出了问题，谁负责', items: [
      '取餐时发现餐丢了或破损：接单人当场点“有问题”，由下单人联系商家或外卖平台。',
      '取餐时没有报告，就视为餐品完好。之后到送达前洒了、丢了、拿错了，由接单人负责。',
      '放到楼下并拍照之后丢失：原则上由下单人承担，管理员可以酌情补偿积分。',
      '餐品变质等质量问题：联系商家或外卖平台。'
    ] },
    { title: '信用分', items: [
      '每人从100分开始，低于60分不能接单。',
      '接单后放弃扣2分，严重超时被取消扣5分，判定由接单人负责扣10分。',
      '下单人确认取到餐，接单人加1分，最高100分。'
    ] },
    { title: '隐私', items: [
      '接单之前，只能看到取餐点、楼栋、报酬和备注。',
      '接单之后，接单人才能看到取餐信息。订单结束后，取餐信息会删除。',
      '不得保存他人的手机号，或用于其他用途。',
      '本测试版请只使用虚构的手机号和取餐信息。',
      '任何人向你要登录验证码或支付验证码，都不要给。'
    ] }
  ]
};
})();
