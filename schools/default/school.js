// 学校模块：通用版。没有校徽和校训，也是新建学校时的模板。
window.SCHOOL = {
  dir: 'schools/default/',
  name: '',
  motto: '',
  emblem: '',
  notice: '',

  theme: {
    brand: '#0b6b4b',
    brandDeep: '#084a35',
    brandSoft: '#dcefe5',
    accent: '#ffd24a',
    bg: '#edf1ed'
  },

  pickupPoints: [
    { id: 'west', name: '西门外卖柜', method: 'code' },
    { id: 'south', name: '南门外卖柜', method: 'phone' },
    { id: 'east', name: '东门取餐台', method: 'counter' }
  ],
  buildings: ['1号楼', '2号楼', '3号楼', '5号楼', '教学楼A'],
  dropSpots: ['一楼大厅', '门口架子', '值班室旁'] // 送到楼下后放在哪里
};
