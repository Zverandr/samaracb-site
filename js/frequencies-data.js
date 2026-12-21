 
window.DIVIZION_FREQUENCIES = [
  {
    id: 'freq-cb-9fm',
    kind: 'primary',
    band: 'СиБи · 9FM',
    badge: 'Основной',
    value: '27.065',
    unit: 'МГц',
    description: 'Городской мониторинг, вызовы и помощь экипажам. Работаем в FM.',
    role: '',
    tx: '',
    subtone: '',
    schedule: '',
    reserve: []
  },
  {
    id: 'freq-r3',
    kind: 'repeater',
    band: 'УКВ · R3',
    badge: 'Самара',
    value: '145.675',
    unit: 'МГц',
    role: 'Приём',
    tx: '145.075 МГц',
    subtone: '94.8 Гц',
    schedule: 'Круглый стол · вторник, 20:00 · R3 или R6',
    description: '',
    reserve: []
  },
  {
    id: 'freq-r4',
    kind: 'repeater',
    band: 'УКВ · R4',
    badge: 'Тольятти',
    value: '145.700',
    unit: 'МГц',
    role: 'Приём',
    tx: '145.100 МГц',
    subtone: '94.8 Гц',
    schedule: '',
    description: '',
    reserve: []
  },
  {
    id: 'freq-r6',
    kind: 'repeater',
    band: 'УКВ · R6',
    badge: 'Красноярский р-н',
    value: '145.750',
    unit: 'МГц',
    role: 'Приём',
    tx: '145.150 МГц',
    subtone: '94.8 Гц',
    schedule: '',
    description: '',
    reserve: []
  },
  {
    id: 'freq-r7',
    kind: 'repeater',
    band: 'УКВ · R7',
    badge: 'Ульяновск',
    value: '145.775',
    unit: 'МГц',
    role: 'Приём',
    tx: '145.175 МГц',
    subtone: '94.8 Гц',
    schedule: '',
    description: '',
    reserve: []
  },
  {
    id: 'freq-reserve',
    kind: 'reserve',
    band: 'Резерв · 145 / 433',
    badge: 'Без репитера',
    description: 'Если репитеры недоступны или вы вне зоны покрытия.',
    value: '',
    unit: 'МГц',
    role: '',
    tx: '',
    subtone: '',
    schedule: '',
    reserve: [
      { value: '145.475', unit: 'МГц', note: 'Без субтона' },
      { value: '433.500', unit: 'МГц', note: 'Субтон 156.7 Гц' }
    ]
  }
];
