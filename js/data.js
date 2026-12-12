/* ============================================================
 * GUNFORGE · 数据表
 * 所有内容数值集中在这里，改平衡只需要动这个文件。
 * ============================================================ */
var DATA = {
  version: '0.4.0',
  title: '枪匠',
  subtitle: 'GUNFORGE / PVE 收集射击',

  staminaMax: 100,
  playerHP: 120,
  startWeekday: 4, // 0 周一 — 6 周日，周五开局，两天后就能摸到周本
  weekdayNames: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
  bossWeekdays: [5, 6],

  rarity: [
    { tier: 1, name: '普通', color: '#96a0ab' },
    { tier: 2, name: '精良', color: '#5aa9f0' },
    { tier: 3, name: '稀有', color: '#b07bff' },
    { tier: 4, name: '史诗', color: '#ffa43d' },
    { tier: 5, name: '传说', color: '#ff5d6c' }
  ],

  /* ---------------- 角色天赋 ----------------
   * 通关副本给经验，升级只小幅提升：移速 +0.8%/级、生命 +3/级、回血 +0.05/秒每级
   * 升到 L 级需要 need(L) = xpBase + (L-1)*xpStep
   */
  talent: {
    maxLevel: 20,
    xpBase: 90,
    xpStep: 55,
    hpPerLevel: 3,
    speedPerLevel: 0.008,
    regenPerLevel: 0.05
  },
  xpByTier: [0, 26, 34, 44, 56, 70], // 按副本 tier 给的基础经验
  xpBossBonus: 60,                    // 击杀 Boss 额外经验

  /* ---------------- 精英怪 ---------------- */
  elite: {
    chance: 0.14,      // 每次刷怪成为精英的概率
    maxAlive: 2,       // 场上最多同时存在几只
    fromWave: 2,       // 第几波之后才开始出现
    hpMul: 1.9, defAdd: 8, dmgMul: 1.3,
    sizeMul: 1.3, radiusMul: 1.12,
    xp: 30,            // 击杀精英额外经验（本次副本结束时结算）
    cdMul: 1.7,        // 精英技能冷却倍率（越大越久，避免技能刷屏）
    openCd: [2.5, 5],  // 第一次放技能的随机延迟
    controlOnlyTier: 2,// tier <= 2 的低级副本，精英只会放控制技
    controlSkills: ['charge', 'slowfield', 'field', 'quake'],
    rangedSkills: ['spitfan', 'nova', 'beam'],
    skills: ['charge', 'spitfan', 'slowfield'],
    // 按副本档位缩放精英出现概率（index = tier）：越低的副本越少出精英
    chanceMulByTier: [0, 0.34, 0.50, 0.72, 0.90, 1.05],
    // 低档副本还要再多等一波才可能出精英
    fromWaveByTier: { 1: 3, 2: 3, 3: 2, 4: 2, 5: 2 }
  },

  /* ---------------- 技能（精英与 Boss 共用） ----------------
   * kind: ranged = 伤害型，control = 控制型
   * cd = 冷却秒；charge = 起手前摇（用于显示预警圈）；radius = 波及半径
   */
  skills: {
    nova: {
      id: 'nova', name: '熔核喷发', kind: 'ranged', cd: 8.5, charge: 1.75,
      dmg: 26, radius: 2.4, count: 5, color: '#ff7a3d', desc: '朝玩家脚下砸一圈熔岩弹'
    },
    quake: {
      id: 'quake', name: '震地', kind: 'control', cd: 12, charge: 1.65,
      dmg: 12, radius: 4.6, slowMul: 0.45, slowT: 3.2, knock: 2.4,
      color: '#ffb02e', desc: '震开周围，减速 55%'
    },
    beam: {
      id: 'beam', name: '裂界射线', kind: 'ranged', cd: 7, charge: 1.55,
      dmg: 24, radius: 1.5, projSpeed: 17, color: '#5ad6c0', desc: '一道高速贯穿射线'
    },
    field: {
      id: 'field', name: '重力场', kind: 'control', cd: 12.5, charge: 1.5,
      dmg: 6, radius: 5, slowMul: 0.5, slowT: 4, knock: 0,
      color: '#8f7bff', desc: '在玩家附近压出减速力场'
    },
    charge: {
      id: 'charge', name: '蛮冲', kind: 'control', cd: 9, charge: 1.35,
      dmg: 18, radius: 1.8, slowMul: 0.7, slowT: 1.6, knock: 3.2,
      color: '#ff8a5c', desc: '蹬地冲过来撞飞玩家'
    },
    spitfan: {
      id: 'spitfan', name: '酸扇', kind: 'ranged', cd: 6.5, charge: 1.35,
      dmg: 13, radius: 1.6, count: 3, spread: 0.5, color: '#b6ff6a', desc: '扇形吐出三发酸液'
    },
    slowfield: {
      id: 'slowfield', name: '黏滞域', kind: 'control', cd: 10.5, charge: 1.4,
      dmg: 4, radius: 4.2, slowMul: 0.4, slowT: 3, knock: 0,
      color: '#7fd6ff', desc: '脚下漫开的黏滞液，减速 60%'
    }
  },

  /* ---------------- 枪械品质：造枪时随机出三档，只影响伤害 ---------------- */  qualities: [
    { id: 'worn', name: '粗糙', dmgMul: 0.85, salvageMul: 0.8, weight: 0.30, color: '#93a0ad' },
    { id: 'std', name: '标准', dmgMul: 1.0, salvageMul: 1.0, weight: 0.52, color: '#dfe7ef' },
    { id: 'fine', name: '精制', dmgMul: 1.22, salvageMul: 1.3, weight: 0.18, color: '#ffc35a' }
  ],

  /* ---------------- 原材料：每档 4 种（基础 2 + 进阶 2），共 22 种 ----------------
   * 基础两种来自 SITE-x0 副本，进阶两种来自同档的 SITE-x5 新副本
   */
  materials: [
    { id: 'scrap', name: '废铁', tier: 1, char: '铁', desc: '拆解场捡下来的锈铁，量大管饱。' },
    { id: 'lead', name: '铅皮', tier: 1, char: '铅', desc: '软塌塌的铅板，切起来费手。' },
    { id: 'slag', name: '炉渣', tier: 1, char: '渣', desc: '水沟里沉底的碎渣，掺着没烧完的焦。' },
    { id: 'oil', name: '废机油', tier: 1, char: '油', desc: '黑得发绿的旧油，能当临时淬火液。' },

    { id: 'copper', name: '铜锭', tier: 2, char: '铜', desc: '矿坑里翻出来的导电铜，沉甸甸。' },
    { id: 'nitre', name: '硝石', tier: 2, char: '硝', desc: '泛着白霜的晶体，火药味很冲。' },
    { id: 'zinc', name: '锌块', tier: 2, char: '锌', desc: '镀层用的锌，敲起来闷响。' },
    { id: 'charcoal', name: '木炭', tier: 2, char: '炭', desc: '锅炉房里剩下的炭块，烧得透，温度高。' },

    { id: 'steel', name: '精钢', tier: 3, char: '钢', desc: '铸造厂的主料，硬度大，韧性也够。' },
    { id: 'alum', name: '铝材', tier: 3, char: '铝', desc: '轻得不像话，做护木再合适不过。' },
    { id: 'chrome', name: '镀铬料', tier: 3, char: '铬', desc: '窑炉边结的硬壳，抛光后亮得照人。' },
    { id: 'ceramic', name: '陶瓷胚', tier: 3, char: '陶', desc: '没上釉的白胚，隔热性能惊人。' },

    { id: 'tungsten', name: '钨钢', tier: 4, char: '钨', desc: '深层熔渣里析出的硬骨头，车刀都费劲。' },
    { id: 'polymer', name: '高聚物', tier: 4, char: '胶', desc: '黑得发亮的工程塑料，耐热不变形。' },
    { id: 'carbon', name: '碳纤维', tier: 4, char: '碳', desc: '冷却塔顶层刮下来的丝束，轻得像假货。' },
    { id: 'coolant', name: '冷却液', tier: 4, char: '冷', desc: '蓝绿色的导热液，沾手一整天发凉。' },

    { id: 'titanium', name: '钛合金', tier: 5, char: '钛', desc: '裂谷底部的传说材料，轻且咬得住。' },
    { id: 'crystal', name: '稀土晶体', tier: 5, char: '晶', desc: '会自己发出微弱蓝光，用来做线圈。' },
    { id: 'iridium', name: '铱合金', tier: 5, char: '铱', desc: '残骸里唯一没熔化的东西，密度吓人。' },
    { id: 'plasma', name: '等离子浆', tier: 5, char: '浆', desc: '封在磁瓶里的高温流体，搬运时别抖。' },

    { id: 'shard', name: '棱镜碎片', tier: 3, char: '碎', boss: true, desc: '从守卫身上崩下来的镜片残块，低级瞄具拿它凑合。' },
    { id: 'prism', name: '精密棱镜', tier: 5, char: '棱', boss: true, desc: '只从周本巨像身上取得，高档瞄具的核心。' }
  ],

  /* ---------------- 半成品：15 种 ---------------- */
  semis: [
    { id: 'barrel', name: '枪管毛坯', tier: 1, char: '管', desc: '还没切膛线的厚壁管。', cost: { scrap: 6, lead: 2 } },
    { id: 'receiver', name: '机匣壳体', tier: 1, char: '匣', desc: '装枪机和击发的壳体。', cost: { scrap: 8, lead: 1 } },
    { id: 'spring', name: '复进簧组', tier: 1, char: '簧', desc: '回弹手感全靠这一把簧。', cost: { lead: 4, scrap: 2 } },
    { id: 'grip', name: '握把骨架', tier: 1, char: '握', desc: '打磨过的人体工学骨架。', cost: { scrap: 4, lead: 3 } },
    { id: 'sear', name: '扳机组', tier: 1, char: '扳', desc: '阻铁、簧片和一点点手感。', cost: { lead: 5, scrap: 2 } },

    { id: 'bolt', name: '枪机组件', tier: 2, char: '机', desc: '闭锁可靠，抛壳顺滑。', cost: { copper: 4, nitre: 2 } },
    { id: 'feed', name: '供弹机构', tier: 2, char: '供', desc: '不卡壳就是好东西。', cost: { copper: 3, nitre: 3 } },
    { id: 'mag', name: '弹匣壳体', tier: 2, char: '匣', desc: '冲压成型，卡笋紧实。', cost: { copper: 6, nitre: 1 } },

    { id: 'liner', name: '膛线衬管', tier: 3, char: '膛', desc: '冷锻膛线，弹道稳。', cost: { steel: 4, alum: 2 } },
    { id: 'stock', name: '枪托骨架', tier: 3, char: '托', desc: '折叠托，抵肩不硌人。', cost: { alum: 4, steel: 2 } },
    { id: 'shroud', name: '耐热护木', tier: 3, char: '护', desc: '连打三百发也不烫手。', cost: { steel: 3, alum: 3 } },

    { id: 'ablative', name: '抗烧蚀套件', tier: 4, char: '蚀', desc: '一层层烧掉自己，保住枪管。', cost: { tungsten: 3, polymer: 3 } },
    { id: 'floatrail', name: '浮置导轨', tier: 4, char: '轨', desc: '护木不碰枪管，精度就上来了。', cost: { polymer: 5, tungsten: 1 } },

    { id: 'opticbase', name: '瞄具基座', tier: 5, char: '基', desc: '微米级平面，镜装上去不歪。', cost: { titanium: 2, crystal: 3 } },
    { id: 'coil', name: '磁轨线圈', tier: 5, char: '圈', desc: '充能时会有嗡鸣。', cost: { titanium: 4, crystal: 4 } },

    /* 进阶半成品：吃同档的「进阶原材料」，只在 SITE-x5 新副本里刷得到 */
    { id: 'rivet', name: '铆接件', tier: 1, char: '铆', desc: '铆死就不打算拆的连接件，很粗糙但很牢。', cost: { slag: 4, oil: 2, scrap: 2 } },
    { id: 'heatex', name: '热交换管', tier: 2, char: '换', desc: '一圈圈盘起来的细管，散热效率顶得上三片鳍片。', cost: { zinc: 4, charcoal: 2, copper: 2 } },
    { id: 'ceramicliner', name: '陶瓷内衬', tier: 3, char: '瓷', desc: '贴在内壁上的一层白瓷，连打不烫手。', cost: { ceramic: 3, chrome: 3, steel: 2 } },
    { id: 'carbonbody', name: '碳纤维机匣', tier: 4, char: '纤', desc: '整块织出来的机匣，比钢的轻一半。', cost: { carbon: 4, coolant: 2, polymer: 2 } },
    { id: 'plasmaring', name: '等离子导流环', tier: 5, char: '环', desc: '把等离子束箍在轴线上，炮口不再炸毛。', cost: { plasma: 3, iridium: 2, crystal: 2 } },

    /* 护甲专用半成品：每档一个，做护甲/鞋子都要它 */
    { id: 'plate', name: '冲压护板', tier: 1, char: '板', desc: '剪成弧形的薄铁板，边缘毛刺还没磨。', cost: { scrap: 5, lead: 2 } },
    { id: 'padding', name: '缓冲衬垫', tier: 2, char: '垫', desc: '铜丝缠出来的软垫，能吃掉一点冲击。', cost: { copper: 4, nitre: 2 } },
    { id: 'weave', name: '陶瓷织层', tier: 3, char: '织', desc: '把陶瓷胚碾成粉、编进布里的夹层。', cost: { ceramic: 3, alum: 3 } },
    { id: 'damper', name: '阻尼夹层', tier: 4, char: '阻', desc: '高聚物灌进蜂窝格，晃起来像块果冻。', cost: { polymer: 4, coolant: 3 } },
    { id: 'shellframe', name: '复合骨架', tier: 5, char: '骨', desc: '铱丝编的骨架，套上凝胶就是一副好甲。', cost: { titanium: 3, crystal: 2 } }
  ],

  /* ---------------- 枪械 ---------------- */
  guns: [
    {
      id: 'sparrow', name: '灰雀 P-1', tier: 1, style: 'pistol',
      desc: '配发的制式手枪。不好用，但比空手强。',
      dmg: 26, rpm: 330, mag: 12, reload: 1.45, spread: 2.2, recoil: 6,
      pellets: 1, auto: true, pierce: 0, adsZoom: 1.25,
      recipe: { barrel: 1, receiver: 1, spring: 1, grip: 1, sear: 1 }
    },
    {
      id: 'wolf', name: '灰狼 SMG', tier: 2, style: 'smg',
      desc: '射速快、后坐小，贴脸扫射很舒服。',
      dmg: 17, rpm: 780, mag: 30, reload: 2.1, spread: 2.9, recoil: 2.8,
      pellets: 1, auto: true, pierce: 0, adsZoom: 1.2,
      recipe: { barrel: 1, receiver: 1, spring: 1, grip: 1, sear: 1, bolt: 1, heatex: 1, mag: 1 }
    },
    {
      id: 'bonebreak', name: '碎骨 S-12', tier: 2, style: 'shotgun',
      desc: '八颗铅丸的近距说服力。泵动，上膛慢。',
      dmg: 15, rpm: 100, mag: 6, reload: 2.9, spread: 7.5, recoil: 14,
      pellets: 8, auto: true, pierce: 0, adsZoom: 1.15,
      recipe: { barrel: 2, receiver: 1, spring: 1, grip: 1, bolt: 1, feed: 1 }
    },
    {
      id: 'anvil', name: '铁砧 AR-3', tier: 3, style: 'rifle',
      desc: '中距离的可靠答案。护木一换，操控立刻不一样。',
      dmg: 25, rpm: 650, mag: 30, reload: 2.0, spread: 1.4, recoil: 2.2,
      pellets: 1, auto: true, pierce: 0, adsZoom: 1.35,
      recipe: { barrel: 2, receiver: 1, spring: 2, bolt: 1, feed: 2, mag: 1, liner: 1, ceramicliner: 1 }
    },
    {
      id: 'thunder', name: '雷铸 DMR-4', tier: 4, style: 'dmr',
      desc: '一发一个，慢但很准。适合架住长廊走线。',
      dmg: 80, rpm: 180, mag: 10, reload: 2.4, spread: 0.7, recoil: 8,
      pellets: 1, auto: true, pierce: 1, adsZoom: 1.6,
      recipe: { barrel: 2, receiver: 1, bolt: 1, mag: 1, liner: 2, stock: 1, carbonbody: 2, opticbase: 1 }
    },
    {
      id: 'obsidian', name: '黑曜磁轨炮', tier: 5, style: 'rail',
      desc: '线圈加速，一枪穿透两个以上。后坐像被踹了一脚。',
      dmg: 200, rpm: 95, mag: 5, reload: 3.2, spread: 0.5, recoil: 11,
      pellets: 1, auto: true, pierce: 3, adsZoom: 1.5,
      recipe: { barrel: 2, receiver: 2, liner: 2, plasmaring: 1, ablative: 2, floatrail: 2, opticbase: 2, coil: 3 }
    },
    {
      id: 'jaws', name: '铁颚 R-2', tier: 1, style: 'pistol', trim: '#ffd27a',
      desc: '大口径转轮手枪。六发，一发一个，慢但很实在。',
      dmg: 48, rpm: 170, mag: 6, reload: 2.05, spread: 1.2, recoil: 10,
      pellets: 1, auto: true, pierce: 0, adsZoom: 1.3,
      recipe: { barrel: 2, receiver: 1, sear: 1, rivet: 1, spring: 1 }
    },
    {
      id: 'hornet', name: '蜂巢 LMG-5', tier: 3, style: 'lmg',
      desc: '弹链供弹，七十五发一口气泼完。端着走别指望准。',
      dmg: 21, rpm: 800, mag: 75, reload: 3.8, spread: 3.2, recoil: 3.2,
      pellets: 1, auto: true, pierce: 0, adsZoom: 1.2,
      recipe: { barrel: 2, receiver: 2, bolt: 1, feed: 2, mag: 2, liner: 1, shroud: 2, stock: 1 }
    },
    {
      id: 'longspike', name: '长钉 SR-6', tier: 4, style: 'sniper',
      desc: '拉栓单发，一发能串穿两个。开镜之后几乎不动。',
      dmg: 260, rpm: 52, mag: 4, reload: 3.0, spread: 0.28, recoil: 16,
      pellets: 1, auto: true, pierce: 2, adsZoom: 2.2,
      recipe: { barrel: 2, receiver: 1, bolt: 1, mag: 1, liner: 2, stock: 2, ablative: 2, floatrail: 1 }
    },
    {
      id: 'judge', name: '裁决者 SG-9', tier: 5, style: 'shotgun', trim: '#ff8a5c',
      desc: '十颗钨芯弹丸，四发弹仓。贴脸时它就是道理。',
      dmg: 26, rpm: 68, mag: 4, reload: 3.6, spread: 9, recoil: 20,
      pellets: 10, auto: true, pierce: 0, adsZoom: 1.1,
      recipe: { barrel: 2, receiver: 2, liner: 2, shroud: 2, ablative: 1, floatrail: 2, opticbase: 1, coil: 1 }
    }
  ],

  /* ---------------- 配件：5 档 × 3 槽（瞄具 / 减后坐 / 枪口） ----------------
   * cost     = 半成品（制造台产出）
   * matCost  = 原材料（低档瞄具吃守卫的棱镜碎片，高档瞄具吃巨像的精密棱镜）
   * 枪口件只压散布（连射散得没那么开）
   */
  attachments: [
    {
      id: 'ironclad', name: '精工机瞄', slot: 'optic', tier: 1,
      desc: '一块磨平的缺口照门。便宜，但真的比裸机瞄好用。',
      cost: { grip: 2, sear: 1 }, matCost: { shard: 2 },
      spreadMul: 0.95, zoom: 1.15
    },
    {
      id: 'pad', name: '橡胶托垫', slot: 'stab', tier: 1,
      desc: '垫在枪托后面的一块胶，撞肩轻了些。',
      cost: { grip: 2 }, recoilMul: 0.9, spreadMul: 1.0
    },
    {
      id: 'holo', name: '全息环镜', slot: 'optic', tier: 2,
      desc: '一圈悬浮光点，扫射时比铁瞄快半拍。',
      cost: { bolt: 1, feed: 1 }, matCost: { shard: 3 },
      spreadMul: 0.9, zoom: 1.25
    },
    {
      id: 'brake', name: '制退器', slot: 'stab', tier: 2,
      desc: '横向泄压，枪口上跳更少，但会更响。',
      cost: { spring: 1 }, recoilMul: 0.78, spreadMul: 1.04
    },
    {
      id: 'reddot', name: '微型红点', slot: 'optic', tier: 3,
      desc: '视野干净的 1.3 倍红点，机瞄的升级版。',
      cost: { opticbase: 1 }, matCost: { shard: 4, prism: 1 },
      spreadMul: 0.82, zoom: 1.3
    },
    {
      id: 'buffer', name: '缓冲托', slot: 'stab', tier: 3,
      desc: '液压缓冲，连发时准星稳得离谱。',
      cost: { stock: 1, spring: 1 }, matCost: { polymer: 6 },
      recoilMul: 0.66, spreadMul: 0.98
    },
    {
      id: 'prism2', name: '棱镜 2×', slot: 'optic', tier: 4,
      desc: '两倍定倍镜，中距离咬头很好用。',
      cost: { opticbase: 1, liner: 1 }, matCost: { prism: 2, crystal: 1 },
      spreadMul: 0.68, zoom: 1.8
    },
    {
      id: 'tuner', name: '弹道调谐器', slot: 'stab', tier: 4,
      desc: '前后配重重新调过，抬枪几乎不跳。',
      cost: { liner: 1, stock: 1, floatrail: 1 }, matCost: { tungsten: 2 },
      recoilMul: 0.56, spreadMul: 0.94
    },
    {
      id: 'prism4', name: '棱镜 4×', slot: 'optic', tier: 5,
      desc: '四倍定倍镜，开镜后枪口几乎不抖。',
      cost: { opticbase: 1 }, matCost: { prism: 4, crystal: 2 },
      spreadMul: 0.55, zoom: 2.4
    },
    {
      id: 'gyro', name: '磁稳后座', slot: 'stab', tier: 5,
      desc: '线圈把后坐吃掉一半，连磁轨炮都变得听话。',
      cost: { coil: 1, floatrail: 1 }, matCost: { crystal: 2 },
      recoilMul: 0.45, spreadMul: 0.9
    },

    /* ---- 枪口：只压子弹散布 ---- */
    {
      id: 'cork', name: '简易膛口帽', slot: 'muzzle', tier: 1,
      desc: '一片压紧的铅皮，把枪口的乱流兜住一点。',
      cost: { barrel: 1 }, matCost: { lead: 4 },
      spreadMul: 0.88
    },
    {
      id: 'comp', name: '补偿器', slot: 'muzzle', tier: 2,
      desc: '上开孔泄气，枪口不乱甩，连射收得住。',
      cost: { bolt: 1 }, matCost: { copper: 6 },
      spreadMul: 0.8, recoilMul: 0.94
    },
    {
      id: 'heavybarrel', name: '加重枪管', slot: 'muzzle', tier: 3,
      desc: '管壁加厚半圈，重是重了点，但打得直。',
      cost: { liner: 1, shroud: 1 }, matCost: { steel: 8 },
      spreadMul: 0.72, recoilMul: 0.96
    },
    {
      id: 'harmon', name: '谐振抑制器', slot: 'muzzle', tier: 4,
      desc: '抵消枪管自振，长连发也不会飘成一片。',
      cost: { floatrail: 1, liner: 2 }, matCost: { tungsten: 3 },
      spreadMul: 0.62, recoilMul: 0.92
    },
    {
      id: 'gyrobarrel', name: '磁稳枪管', slot: 'muzzle', tier: 5,
      desc: '线圈在管内把弹头扶正，散布小到几乎看不出来。',
      cost: { coil: 1, floatrail: 1 }, matCost: { crystal: 3 },
      spreadMul: 0.5, recoilMul: 0.88
    }
  ],

  /* ---------------- 护甲与鞋：5 档 ×（2 件护甲 + 1 双鞋） ----------------
   * dr   = 受到伤害的减伤比例（0~1 的小数，取百分比显示）
   * ctrl = 控制效果（减速 / 击退）减免比例
   * spd  = 移动速度加成（鞋专用）
   * 都靠半成品组装，随机品质（品质再乘一层）
   */
  armors: [
    /* T1 */
    {
      id: 'guard1', name: '拼装护胸', tier: 1, slot: 'body',
      desc: '两块剪弯的铁皮加一圈皮带，挡得住爬行体的爪子。',
      dr: 0.06, ctrl: 0.03, recipe: { plate: 2, rivet: 1, padding: 1 }
    },
    {
      id: 'ward1', name: '皮衬护身', tier: 1, slot: 'body',
      desc: '油浸过的厚皮衬里，被黏住时能挣得快一点。',
      dr: 0.04, ctrl: 0.09, recipe: { rivet: 2, padding: 2 }
    },
    {
      id: 'boot1', name: '防滑工靴', tier: 1, slot: 'boots',
      desc: '踩在油污水沟里也不打滑，跑起来省点力。',
      dr: 0.02, ctrl: 0.02, spd: 0.03, recipe: { plate: 1, rivet: 1 }
    },
    /* T2 */
    {
      id: 'guard2', name: '铆接胸甲', tier: 2, slot: 'body',
      desc: '铜铆钉一路打到底，硬得像块锅盖。',
      dr: 0.10, ctrl: 0.04, recipe: { plate: 2, heatex: 1, padding: 2, rivet: 1 }
    },
    {
      id: 'ward2', name: '绝缘护服', tier: 2, slot: 'body',
      desc: '硝石粉尘里滚出来的衣服，最不怕被电被粘。',
      dr: 0.06, ctrl: 0.14, recipe: { padding: 3, heatex: 2, rivet: 1 }
    },
    {
      id: 'boot2', name: '缓冲战靴', tier: 2, slot: 'boots',
      desc: '鞋跟里塞了一层铜丝垫，落地不震腿。',
      dr: 0.03, ctrl: 0.03, spd: 0.05, recipe: { padding: 2, plate: 1, heatex: 1 }
    },
    /* T3 */
    {
      id: 'guard3', name: '陶瓷插板甲', tier: 3, slot: 'body',
      desc: '胸口插一片烧硬的瓷，专门用来接酸囊的黏液。',
      dr: 0.15, ctrl: 0.06, recipe: { weave: 2, ceramicliner: 1, plate: 2, padding: 1 }
    },
    {
      id: 'ward3', name: '抗蚀兜帽服', tier: 3, slot: 'body',
      desc: '整件罩住头颈，黏滞域里也能挪得动。',
      dr: 0.09, ctrl: 0.20, recipe: { weave: 3, padding: 2, ceramicliner: 1 }
    },
    {
      id: 'boot3', name: '铰接靴', tier: 3, slot: 'boots',
      desc: '踝部做了铰接，能一路小跑着换位。',
      dr: 0.04, ctrl: 0.05, spd: 0.07, recipe: { weave: 1, padding: 2, plate: 1 }
    },
    /* T4 */
    {
      id: 'guard4', name: '复合装甲', tier: 4, slot: 'body',
      desc: '碳壳 + 阻尼层，重装蛮兵推一下只退半步。',
      dr: 0.21, ctrl: 0.08, recipe: { damper: 2, carbonbody: 1, weave: 2, padding: 2 }
    },
    {
      id: 'ward4', name: '阻尼套装', tier: 4, slot: 'body',
      desc: '全身裹进阻尼夹层，被震地扫到也能立刻起身。',
      dr: 0.12, ctrl: 0.27, recipe: { damper: 3, padding: 2, carbonbody: 1 }
    },
    {
      id: 'boot4', name: '磁稳靴', tier: 4, slot: 'boots',
      desc: '鞋底吊着一圈小磁铁，踩得稳、挪得快。',
      dr: 0.05, ctrl: 0.06, spd: 0.09, recipe: { damper: 2, carbonbody: 1, weave: 1 }
    },
    /* T5 */
    {
      id: 'guard5', name: '铱壳重甲', tier: 5, slot: 'body',
      desc: '整块铱合金敲出来的壳，站着挨一发也只是闷响。',
      dr: 0.28, ctrl: 0.10, recipe: { shellframe: 3, damper: 2, plasmaring: 1, weave: 2 }
    },
    {
      id: 'ward5', name: '相位护盾服', tier: 5, slot: 'body',
      desc: '晶体织进衣料里，控制效果到身上就被削掉大半。',
      dr: 0.16, ctrl: 0.36, recipe: { shellframe: 2, damper: 2, plasmaring: 1, padding: 3 }
    },
    {
      id: 'boot5', name: '裂谷行者', tier: 5, slot: 'boots',
      desc: '踩着它在裂谷边缘跑，跟上平地没区别。',
      dr: 0.06, ctrl: 0.08, spd: 0.12, recipe: { shellframe: 1, plasmaring: 1, damper: 2 }
    }
  ],

  /* ---------------- 敌人：速度 / 血量 / 防御 ----------------
   * ranged: 会保持距离吐酸液；range = 开火距离，fireRate = 间隔秒，projSpeed = 弹速
   * head: 顶部多少比例的「可见图形高度」算头部（命中判定用，跟图形对齐）
   */
  enemies: {
    crawler: { name: '爬行体', hp: 55, speed: 2.7, def: 0, dmg: 9, radius: 0.42, scale: 0.85, head: 0.42, color: '#8c6b52', metal: '#5c4a3c' },
    trooper: { name: '装甲兵', hp: 110, speed: 1.55, def: 25, dmg: 16, radius: 0.5, scale: 1.12, head: 0.22, color: '#5f7285', metal: '#3d4b5a' },
    rusher: { name: '冲锋兵', hp: 80, speed: 3.45, def: 8, dmg: 13, radius: 0.4, scale: 1.0, head: 0.26, color: '#7d5a3d', metal: '#4d3b2c' },
    swarm: { name: '蚀虫', hp: 26, speed: 4.1, def: 0, dmg: 7, radius: 0.3, scale: 0.62, head: 0.38, color: '#6f7a44', metal: '#414a2a' },
    brute: { name: '重装蛮兵', hp: 220, speed: 0.95, def: 48, dmg: 30, radius: 0.72, scale: 1.55, head: 0.18, color: '#6a5a55', metal: '#413534' },
    spitter: {
      name: '酸囊', hp: 95, speed: 1.4, def: 12, dmg: 15, radius: 0.5, scale: 1.05, head: 0.2,
      color: '#6b7a3f', metal: '#39421f', ranged: true, range: 9, fireRate: 2.6, projSpeed: 11
    },
    boss: { name: '熔核巨像', hp: 2400, speed: 1.15, def: 45, dmg: 34, radius: 1.1, scale: 2.3, head: 0.16, color: '#7a3b38', metal: '#43262a', skills: ['nova', 'quake'] },
    warden: { name: '裂隙守卫', hp: 900, speed: 1.0, def: 30, dmg: 22, radius: 0.95, scale: 1.9, head: 0.2, color: '#4c6b62', metal: '#2c3f3a', skills: ['beam', 'field'] }
  },

  /* ---------------- 副本：每个产 2 种原材料 ---------------- */
  dungeons: [
    {
      id: 'd1', code: 'SITE-01', name: '废料堆场', tier: 1, stamina: 20,
      mats: ['scrap', 'lead'], waves: [12, 15, 18], maxAlive: 6,
      mix: { crawler: 0.62, swarm: 0.22, trooper: 0.16 },
      drop: [12, 18], time: '约 3 分钟',
      desc: '锈成一片的露天拆解场。敌人零散、皮薄，适合熟悉手感。',
      theme: { wall: '#6b5a49', wall2: '#54483c', wall3: '#7c6a4f', floor: '#2a2420', fog: '#120f0c', accent: '#c9a15c' }
    },
    {
      id: 'd2', code: 'SITE-02', name: '硝烟矿坑', tier: 2, stamina: 22,
      mats: ['copper', 'nitre'], waves: [12, 15, 18, 20], maxAlive: 6,
      mix: { crawler: 0.45, swarm: 0.2, trooper: 0.22, rusher: 0.13 },
      drop: [10, 16], time: '约 3.5 分钟',
      desc: '会渗水的废矿道，硝石粉尘一碰火星就着。',
      theme: { wall: '#4c5560', wall2: '#3b434d', wall3: '#5b6672', floor: '#1c2126', fog: '#0b0f13', accent: '#6fd0d6' }
    },
    {
      id: 'd3', code: 'SITE-03', name: '合金铸造厂', tier: 3, stamina: 24,
      mats: ['steel', 'alum'], waves: [12, 15, 18, 20], maxAlive: 6,
      mix: { crawler: 0.3, trooper: 0.28, rusher: 0.2, spitter: 0.12, brute: 0.1 },
      drop: [8, 12], time: '约 4 分钟',
      desc: '还在运转的铸造线，传送带声里混着金属脚步声。',
      theme: { wall: '#5a5c60', wall2: '#43464a', wall3: '#6b6e73', floor: '#222326', fog: '#0d0e10', accent: '#ffa43d' }
    },
    {
      id: 'd4', code: 'SITE-04', name: '熔渣深层', tier: 4, stamina: 26,
      mats: ['tungsten', 'polymer'], waves: [14, 16, 18, 20], maxAlive: 7,
      mix: { crawler: 0.22, trooper: 0.26, rusher: 0.18, spitter: 0.16, brute: 0.18 },
      drop: [6, 9], time: '约 4.5 分钟',
      desc: '地热把岩壁烧成暗红色，越往下走，敌人体格越好。',
      theme: { wall: '#5d4038', wall2: '#452f2a', wall3: '#6d4b3f', floor: '#241715', fog: '#100807', accent: '#ff6a3d' }
    },
    {
      id: 'd5', code: 'SITE-05', name: '黑曜裂谷', tier: 5, stamina: 28,
      mats: ['titanium', 'crystal'], waves: [12, 14, 16, 18], maxAlive: 7,
      mix: { crawler: 0.18, trooper: 0.24, rusher: 0.16, spitter: 0.2, brute: 0.22 },
      drop: [4, 7], time: '约 5 分钟',
      desc: '谷底泛着冷光，稀土晶体长在裂缝里，也长在敌人身上。',
      theme: { wall: '#3b3a4a', wall2: '#2b2a37', wall3: '#4a495e', floor: '#16151c', fog: '#07070c', accent: '#8f7bff' }
    },
    /* ---- 进阶副本：每档一个，专门刷该档的「进阶原材料」 ---- */
    {
      id: 'd1b', code: 'SITE-06', name: '铁锈水沟', tier: 1, stamina: 22,
      mats: ['slag', 'oil'], waves: [12, 15, 18], maxAlive: 6,
      mix: { crawler: 0.55, swarm: 0.25, rusher: 0.2 },
      drop: [12, 18], time: '约 3 分钟',
      desc: '场子底下的排水沟，油污浮在水面上，走一步滑半步。',
      theme: { wall: '#5b5647', wall2: '#454137', wall3: '#6c6553', floor: '#211f1a', fog: '#0f0e0b', accent: '#c8b060' }
    },
    {
      id: 'd2b', code: 'SITE-07', name: '废弃锅炉房', tier: 2, stamina: 24,
      mats: ['zinc', 'charcoal'], waves: [12, 15, 18, 20], maxAlive: 6,
      mix: { crawler: 0.4, trooper: 0.25, rusher: 0.2, swarm: 0.15 },
      drop: [10, 16], time: '约 3.5 分钟',
      desc: '六台报废锅炉烧了二十年，炉膛里还留着能用的炭。',
      theme: { wall: '#57504a', wall2: '#423d38', wall3: '#686057', floor: '#201c19', fog: '#100c0a', accent: '#e08a4a' }
    },
    {
      id: 'd3b', code: 'SITE-08', name: '陶瓷窑炉', tier: 3, stamina: 26,
      mats: ['ceramic', 'chrome'], waves: [12, 15, 18, 20], maxAlive: 6,
      mix: { crawler: 0.2, trooper: 0.3, rusher: 0.2, spitter: 0.15, brute: 0.15 },
      drop: [8, 12], time: '约 4 分钟',
      desc: '窑门半开着，里面码着没上釉的白胚，温度还没散。',
      theme: { wall: '#5c5850', wall2: '#47443e', wall3: '#6d685e', floor: '#211f1b', fog: '#100f0c', accent: '#d9c9a8' }
    },
    {
      id: 'd4b', code: 'SITE-09', name: '冷却塔底层', tier: 4, stamina: 28,
      mats: ['coolant', 'carbon'], waves: [14, 16, 18, 20], maxAlive: 7,
      mix: { crawler: 0.15, trooper: 0.28, rusher: 0.17, spitter: 0.2, brute: 0.2 },
      drop: [6, 9], time: '约 4.5 分钟',
      desc: '塔底积着一池蓝绿色的冷却液，头顶还在往下滴水。',
      theme: { wall: '#3f4f57', wall2: '#2f3d44', wall3: '#4f626c', floor: '#161e22', fog: '#070c0e', accent: '#5ad6c0' }
    },
    {
      id: 'd5b', code: 'SITE-10', name: '铱星残骸', tier: 5, stamina: 30,
      mats: ['iridium', 'plasma'], waves: [12, 14, 16, 18, 20], maxAlive: 7,
      mix: { crawler: 0.15, trooper: 0.24, rusher: 0.15, spitter: 0.2, brute: 0.26 },
      drop: [4, 7], time: '约 5 分钟',
      desc: '半截坠落的舰体插在谷底，铱合金是唯一没被烧化的部分。',
      theme: { wall: '#42405a', wall2: '#312f44', wall3: '#514f6e', floor: '#181724', fog: '#08070f', accent: '#a08bff' }
    },
    {
      id: 'coal1', code: 'MINE-01', name: '煤场 · 露天坑', tier: 1, stamina: 16,
      mats: [], fuel: true, coal: [6, 9], waves: [10, 12, 14], maxAlive: 6,
      mix: { crawler: 0.55, swarm: 0.3, trooper: 0.15 },
      drop: [0, 0], time: '约 2.5 分钟',
      desc: '表层煤被雨泡得发亮，扒开就能铲。够烧、不经烧。',
      theme: { wall: '#3c3a33', wall2: '#2c2a25', wall3: '#4d4a3f', floor: '#191713', fog: '#0a0907', accent: '#c9a15c' }
    },
    {
      id: 'coal2', code: 'MINE-02', name: '煤场 · 深井', tier: 3, stamina: 24,
      mats: [], fuel: true, coal: [14, 19], waves: [12, 14, 16, 18], maxAlive: 6,
      mix: { crawler: 0.3, trooper: 0.28, rusher: 0.18, spitter: 0.12, brute: 0.12 },
      drop: [0, 0], time: '约 4 分钟',
      desc: '井下的煤硬得能立住，一铲下去火星四溅。',
      theme: { wall: '#33343a', wall2: '#24252a', wall3: '#43454c', floor: '#141518', fog: '#07080a', accent: '#ffb02e' }
    },
    {
      id: 'coal3', code: 'MINE-03', name: '煤场 · 焦化炉', tier: 5, stamina: 30,
      mats: [], fuel: true, coal: [24, 32], waves: [12, 14, 16, 18, 20], maxAlive: 7,
      mix: { crawler: 0.18, trooper: 0.24, rusher: 0.16, spitter: 0.18, brute: 0.24 },
      drop: [0, 0], time: '约 5 分钟',
      desc: '整座焦化炉还在自燃，出来的焦煤烧起来不带烟。',
      theme: { wall: '#4a3630', wall2: '#33241f', wall3: '#5c4438', floor: '#1b1411', fog: '#0b0605', accent: '#ff7a3d' }
    },
    {
      id: 'boss_low', code: 'RAID-01', name: '周本 · 裂隙守卫', tier: 2, stamina: 24,      mats: ['shard', 'alum'], waves: [8, 10], maxAlive: 5, boss: true, bossType: 'warden',
      mix: { crawler: 0.5, swarm: 0.3, trooper: 0.2 },
      drop: [3, 5], time: '约 3 分钟',
      desc: '守在裂谷入口的低阶守卫。打它掉棱镜碎片——低级瞄具就靠这个。',
      theme: { wall: '#3f4a52', wall2: '#2f383f', wall3: '#4f5b64', floor: '#151a1e', fog: '#080b0d', accent: '#5ad6c0' }
    },
    {
      id: 'boss', code: 'RAID-00', name: '周本 · 猎杀令', tier: 5, stamina: 40,
      mats: ['prism', 'crystal'], waves: [10, 12], maxAlive: 6, boss: true, bossType: 'boss',
      mix: { crawler: 0.3, trooper: 0.3, rusher: 0.2, swarm: 0.2 },
      drop: [2, 4], time: '约 5 分钟',
      desc: '只在周末出现的悬赏。清完杂兵后，熔核巨像会从场地中央站起来。',
      theme: { wall: '#3a2b2e', wall2: '#291e21', wall3: '#4a363a', floor: '#14100f', fog: '#0a0505', accent: '#ff4a4a' }
    }
  ]
};

/* 便捷索引 */
DATA.matMap = {};
DATA.materials.forEach(function (m) { DATA.matMap[m.id] = m; });
DATA.semiMap = {};
DATA.semis.forEach(function (s) { DATA.semiMap[s.id] = s; });
DATA.gunMap = {};
DATA.guns.forEach(function (g) { DATA.gunMap[g.id] = g; });
DATA.attMap = {};
DATA.attachments.forEach(function (a) { DATA.attMap[a.id] = a; });
DATA.dungeonMap = {};
DATA.dungeons.forEach(function (d) { DATA.dungeonMap[d.id] = d; });

DATA.rarityColor = function (tier) {
  var r = DATA.rarity[tier - 1];
  return r ? r.color : '#fff';
};
DATA.rarityName = function (tier) {
  var r = DATA.rarity[tier - 1];
  return r ? r.name : '';
};

/* ---------------- 品质索引 ---------------- */
DATA.qualityMap = {};
DATA.qualities.forEach(function (q) { DATA.qualityMap[q.id] = q; });
DATA.qualityOf = function (id) {
  return DATA.qualityMap[id] || DATA.qualityMap.std;
};
/* 按权重随机一个品质（rand 可注入，方便测试） */
DATA.rollQuality = function (rand) {
  var r = (typeof rand === 'function' ? rand : Math.random)();
  var total = 0;
  DATA.qualities.forEach(function (q) { total += q.weight; });
  var acc = 0;
  for (var i = 0; i < DATA.qualities.length; i++) {
    acc += DATA.qualities[i].weight / total;
    if (r <= acc) return DATA.qualities[i];
  }
  return DATA.qualities[DATA.qualities.length - 1];
};
/* 槽位中文名 */
DATA.slotName = function (slot) {
  return slot === 'optic' ? '瞄具' : slot === 'stab' ? '稳定' : slot === 'muzzle' ? '枪口' : slot;
};
/* ---------------- 燃料与熔炉 ---------------- */
DATA.fuel = {
  id: 'coal', name: '煤块', char: '煤',
  desc: '揣在麻袋里的碎煤，烧起来才好控制火候。'
};
DATA.furnace = {
  maxLevel: 5,
  ambient: 20,          // 熄火后的室温
  perCoal: 115,         // 一块煤加多少度
  decay: 6,             // 每秒自然降温（°C）
  levels: [
    { lvl: 1, maxTemp: 820, need: null, coal: 0 },
    { lvl: 2, maxTemp: 1010, need: 'd2', coal: 30 },
    { lvl: 3, maxTemp: 1220, need: 'd3', coal: 70 },
    { lvl: 4, maxTemp: 1460, need: 'd4', coal: 130 },
    { lvl: 5, maxTemp: 1720, need: 'd5', coal: 220 }
  ]
};
DATA.furnaceLevel = function (lvl) {
  var L = DATA.furnace.levels;
  return L[Math.max(0, Math.min(L.length - 1, (lvl || 1) - 1))];
};

/* 半成品的目标温度：稀有度越高越烫，容差越小 */
/* 熔炼难度：档位越高温区越窄（越难卡温），1~2 档给得宽一点，新人第一次就能成功 */
var SEMI_HEAT = {
  1: { temp: 620, band: 120 },
  2: { temp: 780, band: 95 },
  3: { temp: 950, band: 72 },
  4: { temp: 1180, band: 52 },
  5: { temp: 1450, band: 34 }
};
DATA.semis.forEach(function (s) {
  var h = SEMI_HEAT[s.tier] || SEMI_HEAT[1];
  if (s.temp == null) s.temp = h.temp;
  if (s.band == null) s.band = h.band;
});

/* ---------------- 枪械个性（v0.17） ----------------
 * 每把枪一个特性，让「换枪」不只是换数值。kind 决定 raid.js 里的算法：
 * steady 散布更低 / cadence 快速连射加成 / stack 打同一目标叠加 /
 * near 近距离加成 / still 站定后更准 / head 爆头更狠 /
 * pen 穿透不衰减 / first 间隔越久越狠 / heat 越打越准 / mark 命中累加
 */
/* ---------------- 副本词缀（v0.18） ----------------
 * 每局进本随机抽一条修饰，风险和收益成对出现：
 * kind 决定 raid.js 里怎么作用，dropMul / xpMul 在结算时生效。
 */
DATA.affixes = [
  { id: 'swift', name: '疾行', kind: 'speed', value: 0.25, risk: true, desc: '敌人移速 +25%，但掉落 +30%', dropMul: 1.3, xpMul: 1 },
  { id: 'armored', name: '装甲', kind: 'def', value: 14, risk: true, desc: '敌人防御 +14，但经验 +40%', dropMul: 1, xpMul: 1.4 },
  { id: 'swarm', name: '汹涌', kind: 'alive', value: 2, risk: true, desc: '同屏敌人上限 +2，但掉落 +35%', dropMul: 1.35, xpMul: 1 },
  { id: 'marked', name: '赏金', kind: 'elite', value: 0.1, risk: true, desc: '精英出现率 +10%，但经验 +45%', dropMul: 1, xpMul: 1.45 },
  { id: 'calm', name: '平稳', kind: 'none', value: 0, risk: false, desc: '没有额外危险，掉落 +15%', dropMul: 1.15, xpMul: 1 },
  { id: 'drill', name: '操练', kind: 'none', value: 0, risk: false, desc: '没有额外危险，经验 +50%', dropMul: 1, xpMul: 1.5 }
];

DATA.affixMap = {};
DATA.affixes.forEach(function (a) { DATA.affixMap[a.id] = a; });

/* 抽词缀：rand 可注入（测试用），返回 affix 对象 */
DATA.rollAffix = function (rand) {
  var r = typeof rand === 'function' ? rand() : Math.random();
  var i = Math.floor(r * DATA.affixes.length) % DATA.affixes.length;
  if (i < 0) i = 0;
  return DATA.affixes[i];
};

/* ---------------- 护甲套装（v0.19） ----------------
 * 同档位的护甲 + 鞋凑齐算「套装」：2 件给一档加成，3 件（护甲+另一件护甲+鞋）给更强加成。
 * 数值随档位线性放大，但单件本身仍然是最主要的收益。
 */
DATA.armorSets = [
  { tier: 1, name: '拼装套装', two: { dr: 0.02, ctrl: 0.02 }, three: { dr: 0.035, ctrl: 0.03, spd: 0.015 } },
  { tier: 2, name: '铆接套装', two: { dr: 0.025, ctrl: 0.025 }, three: { dr: 0.045, ctrl: 0.04, spd: 0.02 } },
  { tier: 3, name: '陶瓷套装', two: { dr: 0.03, ctrl: 0.03 }, three: { dr: 0.055, ctrl: 0.05, spd: 0.025 } },
  { tier: 4, name: '复合套装', two: { dr: 0.035, ctrl: 0.035 }, three: { dr: 0.065, ctrl: 0.06, spd: 0.03 } },
  { tier: 5, name: '铱壳套装', two: { dr: 0.04, ctrl: 0.04 }, three: { dr: 0.075, ctrl: 0.07, spd: 0.035 } }
];
DATA.armorSetMap = {};
DATA.armorSets.forEach(function (s) { DATA.armorSetMap[s.tier] = s; });

/* ---------------- 枪械熟练度（v0.19） ----------------
 * 只跟「用这把枪击杀」累计，升级小幅提高伤害与特性强度，避免跟品质/稀有度抢戏。
 */
DATA.mastery = {
  maxLevel: 5,
  killsPerLevel: [12, 30, 55, 85, 120],   // 升到 Lv2/3/4/5 所需的累计击杀
  dmgPerLevel: 0.012,                     // 每级 +1.2% 伤害
  perkPerLevel: 0.05                      // 每级特性强度 +5%
};

DATA.gunPerks = {
  sparrow: { id: 'steady', name: '底子扎实', kind: 'steady', value: 0.86, desc: '散布比同档枪小 14%，开镜也最快——原厂货唯一的优点。' },
  jaws: { id: 'cadence', name: '重锤节奏', kind: 'cadence', value: 0.38, window: 0.85, desc: '两发之间不超过 0.85 秒时，后一发伤害 +38%。' },
  wolf: { id: 'spray', name: '泼水', kind: 'heat', value: 0.9, desc: '连射时散布不膨胀，反而收 10%——按住别松手。' },
  bonebreak: { id: 'pointblank', name: '贴脸', kind: 'near', value: 0.45, range: 4.5, desc: '4.5 格内伤害 +45%，越近越疼。' },
  anvil: { id: 'suppress', name: '压制', kind: 'stack', value: 0.06, max: 5, desc: '连续打同一目标，每发 +6% 伤害，最多叠 5 层（换目标清零）。' },
  hornet: { id: 'tripod', name: '架枪', kind: 'still', value: 0.30, still: 0.7, desc: '站定 0.7 秒后伤害 +30%，散布再收 25%。' },
  thunder: { id: 'deepbore', name: '深膛', kind: 'pen', value: 1, desc: '穿透后伤害不衰减，一颗子弹能串三四个。' },
  obsidian: { id: 'chargeup', name: '蓄能', kind: 'first', value: 0.75, gap: 1.6, desc: '距上一发超过 1.6 秒时，这一发伤害 +75%——慢就是快。' },
  longspike: { id: 'skull', name: '开瓢', kind: 'head', value: 2.7, desc: '爆头倍率 2.1 → 2.7，一发一个；打身体就很平庸。' },
  judge: { id: 'mark', name: '标记', kind: 'mark', value: 0.05, max: 6, desc: '每命中一次叠 5% 伤害（最多 6 层），换目标不清零、脱战 4 秒清空。' }
};
DATA.guns.forEach(function (g) { g.perk = DATA.gunPerks[g.id] || null; });

DATA.slots = ['optic', 'stab', 'muzzle'];DATA.armorSlots = ['body', 'boots'];
DATA.armorSlotName = function (slot) { return slot === 'boots' ? '鞋' : '护甲'; };

/* ---------------- 副本解锁链 ----------------
 * 日常副本：要通关所有「更低档」的日常副本（含同档的进阶本）才解锁；
 * 周本同理，另外还得先通关更低一档的周本。
 * 煤场不受限（否则前期拿不到煤会卡死熔炉）。
 */
DATA.dungeons.forEach(function (d) { d.req = []; });
DATA.dungeons.forEach(function (d) {
  if (d.fuel) return;
  var req = [];
  DATA.dungeons.forEach(function (o) {
    if (o.id === d.id || o.fuel || o.boss) return;
    if (o.tier < d.tier) { req.push(o.id); return; }
    // 进阶本（d1b）要先通关同档的基础本（d1）
    if (o.tier === d.tier && d.id.charAt(d.id.length - 1) === 'b' &&
      !(o.id.charAt(o.id.length - 1) === 'b')) req.push(o.id);
  });
  if (d.boss) {
    DATA.dungeons.forEach(function (o) {
      if (o.boss && o.tier < d.tier) req.push(o.id);
    });
  }
  d.req = req;
});

/* ---------------- 兑换码 ----------------
 * 一律不区分大小写、忽略空格与连字符。
 * repeat: true 表示可以反复兑换（每次都给）。 */
DATA.codes = [
  {
    code: 'GUNFORGE',
    name: '全解锁礼包',
    repeat: true,
    desc: '解锁全部副本与蓝图，并直接拥有所有枪械 / 护甲 / 配件，材料与煤块拉满（测试用）',
    all: true,
    mats: 999,
    semis: 999,
    atts: 5,
    coal: 999,
    unlockGuns: true,
    unlockArmors: true,
    unlockDungeons: true,
    maxFurnace: true
  },
  {
    code: 'COALMAN',
    name: '煤矿老板',
    repeat: true,
    desc: '煤块 +300（烧熔炉用）',
    coal: 300
  },
  {
    code: 'FIRSTLIGHT',
    name: '首发礼包',
    repeat: false,
    desc: '只能兑一次：解锁全部枪械与护甲 + 煤块 50',
    coal: 50,
    unlockGuns: true,
    unlockArmors: true
  }
];

/* 护甲索引 */
DATA.armorMap = {};
DATA.armors.forEach(function (a) { DATA.armorMap[a.id] = a; });

/* 材料 → 产出的副本（图鉴与「去哪刷」提示用） */
DATA.matSources = {};
DATA.materials.forEach(function (m) { DATA.matSources[m.id] = []; });
DATA.dungeons.forEach(function (d) {
  (d.mats || []).forEach(function (id) {
    if (!DATA.matSources[id]) DATA.matSources[id] = [];
    DATA.matSources[id].push({ code: d.code, name: d.name, id: d.id });
  });
});

/* 半成品 → 需要哪些材料（图鉴里显示"用什么烧"） */
DATA.semiSource = {};
DATA.semis.forEach(function (s) { DATA.semiSource[s.id] = s.cost; });

/* 新手引导：按顺序判定的 6 步。done 由 logic.guideSteps() 计算，不存进 data */
DATA.guideSteps = [
  {
    id: 'clear', title: '打通一次副本', label: '去打副本',
    hint: '点「废料堆场」进本，清空全部 3 波怪；死了只掉体力，材料是通关才结算的。',
    route: 'raid'
  },
  {
    id: 'semi', title: '在熔炉里烧出一件半成品', label: '打开熔炉',
    hint: '去「制造 → 半成品」，先加 1~2 块煤把温度升到 620±70°C，再点「枪管毛坯」的制造。',
    route: 'craft', tab: 'semi'
  },
  {
    id: 'craft', title: '组装任意一件装备', label: '去制造台',
    hint: '半成品够了就能组装：枪械、护甲、配件都算。图纸锁着的话，先烧出配方里的任意一种半成品。',
    route: 'craft', tab: 'gun'
  },
  {
    id: 'salvage', title: '拆解一件旧装备', label: '去军械库',
    hint: '军械库里点「拆解」，返还约四成原材料——旧枪旧甲别扔，拆了当材料。',
    route: 'arsenal'
  },
  {
    id: 'wear', title: '穿上护甲或鞋子', label: '去军械库',
    hint: '护甲区点「穿上」：护甲减伤害，鞋加移速；两种各一个槽位。',
    route: 'arsenal'
  },
  {
    id: 'next', title: '通关「铁锈水沟」解锁下一档', label: '去打铁锈水沟',
    hint: '高阶副本要先把低一档全部通关才解锁。铁锈水沟掉炉渣和废机油，是 T1 的进阶料。',
    route: 'raid'
  }
];

/* 图鉴分组：从现有表里拼，不用另写一份数据 */
DATA.codexGroups = [
  { key: 'gun', name: '枪械', list: function () { return DATA.guns; }, label: function (x) { return x.name; }, sub: function (x) { return 'T' + x.tier + ' · ' + x.style; } },
  { key: 'armor', name: '护甲 / 鞋', list: function () { return DATA.armors; }, label: function (x) { return x.name; }, sub: function (x) { return 'T' + x.tier + ' · ' + DATA.armorSlotName(x.slot); } },
  { key: 'att', name: '配件', list: function () { return DATA.attachments; }, label: function (x) { return x.name; }, sub: function (x) { return 'T' + x.tier + ' · ' + DATA.slotName(x.slot); } },
  { key: 'enemy', name: '敌人', list: function () { return Object.keys(DATA.enemies).map(function (k) { return { id: k, name: DATA.enemies[k].name, tier: 0 }; }); }, label: function (x) { return x.name; }, sub: function () { return ''; } },
  { key: 'mat', name: '原材料', list: function () { return DATA.materials; }, label: function (x) { return x.name; }, sub: function (x) { return 'T' + x.tier; } },
  { key: 'semi', name: '半成品', list: function () { return DATA.semis; }, label: function (x) { return x.name; }, sub: function (x) { return 'T' + x.tier; } }
];

/* 更新日志：从新到旧。v 版本号，tag 归类，items 条目 */
DATA.changelog = [
  {
    v: 'v0.21', tag: '工程', title: '删冗余 + 修 5 个 bug',
    items: [
      '删掉死代码：`renderAdsRig`（被 renderSightPicture 取代后就没再调用）等，引擎与 UI 共精简约 200 行',
      '修：所有敌人类型共用了同一份 3D 材质缓存（`__key` 从没被赋值），现在各用各的贴图与尺寸',
      '修：敌人影子每帧新建且从不移除，会在地面留鬼影；改为按 id 池化、敌人死亡时回收',
      '修：敌方投射物池复用后永远保持第一种颜色；改为按颜色缓存材质',
      '修：图鉴里的「敌人」永远不记录（打完副本传的击杀名单是 null），现在打过就解锁',
      '工具目录从 36 个文件收到 16 个：删掉一次性补丁脚本与已被取代的 B 站上传脚本'
    ]
  },
  {
    v: 'v0.20', tag: '场景 / 引擎', title: '换成真 3D 场景',
    items: [
      '战场从「射线 2D」换成 three.js 真 3D：墙体是有厚度的砖块、地面是带网格的金属板、天空与雾按副本主题上色',
      '相机真的在场地里走动：鼠标转视角、抬枪俯仰，敌人是会随视角变化大小的公告板精灵',
      '敌人脚下有贴地阴影，会跟着移动和消散，不再像贴纸浮在地上',
      '枪械、瞄具、危险区警示圈仍由 2D 覆盖层绘制，所以前几版调好的机瞄构图与散布表现完全保留',
      'three.js 已内置在 `js/vendor/`，依旧离线双击可玩；老机器或显卡不支持时自动回退到 2D 渲染（也能用 `?r=2d` 手动切回）',
      '调试参数新增 `?enemies=1`（进本立刻摆几只怪）'
    ]
  },
  {
    v: 'v0.19', tag: '养成 / 战斗', title: '护甲套装、枪械熟练度、击杀反馈',
    items: [
      '护甲套装：同档的护甲 + 鞋各一件即触发，按档位给额外减伤 / 抗控（T3「陶瓷套装」+3% / +3%，T5「铱壳套装」+7.5% / +7%）',
      '军械库护甲区顶部会显示当前套装与件数，没成套时提示还差什么',
      '枪械熟练度：每把枪按「击杀数」单独升级（Lv.1~5，12/30/55/85/120 击杀），每级 +1.2% 伤害、特性强度 +5%',
      '枪卡与结算面板都会显示熟练度进度条，升级时结算面板会单独提示',
      '击杀反馈：击杀瞬间准心下方弹出「击杀」，2.6 秒内连续击杀显示「×N 连杀」，精英击杀文字更亮',
      '调试参数新增 `?wearset=3`（直接穿一套同档护甲）、`?killpop=1`（点亮击杀提示，截图用）'
    ]
  },
  {
    v: 'v0.18', tag: '内容', title: '副本词缀',
    items: [
      '每局进本随机抽一条「词缀」，风险和收益绑定：疾行（敌人 +25% 移速 / 掉落 +30%）、装甲（防御 +14 / 经验 +40%）、汹涌（同屏 +2 只 / 掉落 +35%）、赏金（精英率 +10% / 经验 +45%）、平稳（无风险 / 掉落 +15%）、操练（无风险 / 经验 +50%）',
      '进本时屏幕中央的波次提示会写出本局词缀，HUD 左上角也常驻显示；结算面板的标题里会标出词缀，方便判断这局是不是刷得值',
      '词缀在结算时影响掉落与经验（掉落按比例四舍五入、至少 1 个），不改变副本本身的门槛',
      '调试参数新增 `?affix=swift`（强制本局词缀，截图 / 自测用）'
    ]
  },
  {
    v: 'v0.17', tag: '内容', title: '枪械个性、熔炉难度曲线',
    items: [
      '每把枪加了一个「特性」，换枪不再只是换数值：铁砧「压制」（打同一目标每发 +6%，叠 5 层）、长钉「开瓢」（爆头 2.7 倍）、碎骨「贴脸」（4.5 格内 +45%）、雷铸「深膛」（穿透不衰减）、黑曜「蓄能」（隔 1.6 秒以上开火 +75%）、裁决者「标记」（每命中叠 5%）、灰狼「泼水」（连射越打越准）、蜂巢「架枪」（站定 0.7 秒 +30%）、铁颚「重锤节奏」（0.85 秒内连发 +38%）、灰雀「底子扎实」（散布 -14%）',
      '穿透改为逐目标衰减 15%，只有「深膛」不吃衰减——雷铸终于值得做',
      '枪卡（制造页与军械库）都加了琥珀边的特性说明，选枪时能直接看到打法差异',
      '熔炉温度容差随档位收紧：T1 ±120°C、T2 ±95°C、T3 ±72°C、T4 ±52°C、T5 ±34°C（原来统一 70~50），前期很好卡温，越往后越要盯温度条'
    ]
  },
  {
    v: 'v0.16', tag: '引导', title: '新手引导、收集图鉴',
    items: [
      '页面顶部多了一条「新手引导」：6 步（通关 / 烧半成品 / 组装 / 拆解 / 穿护甲 / 打通进阶本），每步一句话，点「去做」直接跳过去；首页也会显示下一步',
      '新增「档案」图鉴：枪械 / 护甲 / 配件 / 敌人 / 原材料 / 半成品 6 组共 95 项，做过的才显示名字，没发现的是问号',
      '第一次把熔炉烧废不再扣材料（新手保护，只给一次）—— 之前新人第一次制造大概率白丢一批料',
      '材料和半成品卡片加了悬停提示：这个料哪个副本产、这件半成品用什么料烧',
      '引导条可以「收起」，走完 6 步后首页会显示收集度'
    ]
  },
  {
    v: 'v0.15', tag: '战斗', title: '精英更少、前摇更长、危险区警示',
    items: [
      '精英出现率按副本档位缩放：T1 只有约 4.8%（原来是 14%），T5 约 14.7%',
      'T1~T2 副本的精英还要再多等一波才可能刷出来（第 3 波起）',
      '所有技能前摇拉长到 1.35~1.75 秒（原来 0.5~0.9 秒），足够走出去',
      '站在技能危险区里时，脚下会亮起一圈脉冲红光、屏幕边缘泛红，并提示「⚠ 危险区域」'
    ]
  },
  {
    v: 'v0.14', tag: '界面', title: '更新日志',
    items: [
      '顶栏新增「日志」按钮，随时查看每个版本改了什么（开始界面右下角也有入口）',
      '日志从新到旧排列，按「护甲与进度 / 界面 / 系统 / 射击手感 / 场景 / 养成 / 内容 / 战斗」分类',
      '仓库里同时维护一份纯文本 CHANGELOG.md，方便在 GitHub 上直接看'
    ]
  },
  {
    v: 'v0.13', tag: '护甲与进度', title: '护甲、蓝图、副本解锁链',
    items: [
      '护甲 15 件：5 档 ×（2 件护甲 + 1 双鞋），用半成品组装、随机品质、可拆解返还原材料',
      '护甲减伤最高 60%、抗控最高 75%；鞋子加移速（最多 +30%）',
      '新增 5 种护甲专用半成品（冲压护板 / 缓冲衬垫 / 陶瓷织层 / 阻尼夹层 / 复合骨架）',
      '蓝图默认锁着，拿到配方里任意一种半成品才揭开并允许制作',
      '副本按档位解锁：更高档要先通关所有低一档；进阶本要先通关同档基础本；煤场不受限',
      '兑换码 GUNFORGE 改为全解锁 + 全拥有（可反复兑）'
    ]
  },
  {
    v: 'v0.12', tag: '界面', title: '开始界面与枪械图片',
    items: [
      '新增开始界面：战斗 / 熔炼 / 组装枪械 三张卡片，各带程序化插图与进入要求',
      '枪械、护甲在制造台与军械库里都用图片展示，旁边配伤害 / 射速 / 散布等数值',
      '顶栏加「首页」，随时回到开始界面；1 / 2 / 3 也能直接进板块'
    ]
  },
  {
    v: 'v0.11', tag: '系统', title: '兑换码',
    items: [
      '顶栏「兑换」打开兑换码面板，不区分大小写、可省略空格和连字符',
      'GUNFORGE（测试礼包，可反复兑）、COALMAN（煤块 +300）、FIRSTLIGHT（首发，限定一次）'
    ]
  },
  {
    v: 'v0.10', tag: '系统', title: '熔炉控温制造',
    items: [
      '半成品必须在熔炉里烧：加煤升温、每秒降温 6°C，温度落在目标区间才成功',
      '温度不对整炉烧废，原材料照扣（失败也消耗燃料）',
      '熔炉 5 级，上限 820 → 1720°C；升级要先通关指定副本并消耗煤块',
      '新增 3 个煤场（6~9 / 14~19 / 24~32 块煤），越难给得越多'
    ]
  },
  {
    v: 'v0.9', tag: '射击手感', title: '开镜只显示瞄具',
    items: [
      '开镜不再画枪身：机瞄是机匣顶面 + 后照门 + 准星柱，红点是镜框镜片 + 红点，棱镜进镜筒',
      '后坐、走动、换弹的晃动都作用在瞄具上'
    ]
  },
  {
    v: 'v0.8', tag: '战斗', title: '精英技能与危险区',
    items: [
      '移除高低差，所有副本回到平地（跳跃保留，用来走位躲技能）',
      '精英技能冷却 ×1.7，首次出手有 2.5~5 秒延迟',
      'T1~T2 副本的精英只会放控制技（减速 / 击退），不甩远程爆发',
      '预警圈升级为危险区：外圈是伤害半径、内部渐变填充、一条顺时针扫描弧扫满即落地'
    ]
  },
  {
    v: 'v0.7', tag: '场景', title: '高低差与跳跃',
    items: [
      '每张图有高台、斜坡、洼地，站在高处视野更好（v0.8 已撤回）',
      '空格跳跃约 0.8 米，落地按冲击震屏，跳跃中开枪散布 ×1.7',
      '怪物也会跳上高台追人',
      '开镜改成把枪举到眼前、瞄具压在准心上；开镜散布收紧到 ×0.28'
    ]
  },
  {
    v: 'v0.6', tag: '养成', title: '天赋、精英、更多材料',
    items: [
      '材料每档 4 种（共 22 种），半成品 20 个，制造页按 T1~T5 分组',
      '新增 5 个进阶副本（SITE-06~10），副本总数 12',
      '天赋：通关给经验（失败给 20%），最高 20 级，小幅提高生命 / 移速 / 回血',
      '精英怪：第 2 波起 14% 概率，血 ×1.9、防 +8、带一个技能，头顶有名字和血条',
      '7 个技能（远程：熔核喷发 / 裂界射线 / 酸扇；控制：震地 / 重力场 / 蛮冲 / 黏滞域）',
      'Boss 顶部常驻血条 + 技能冷却条'
    ]
  },
  {
    v: 'v0.5', tag: '界面', title: '主界面简化',
    items: [
      '左侧材料栏收进顶栏「库存」弹窗，主界面多出 272px',
      '副本从卡片墙改成行列表：一行放全信息，一屏看全',
      '周本状态压成标题下一行小字，内容区最宽 1180px 居中',
      '军械库两条装备横幅合并成一条装备栏'
    ]
  },
  {
    v: 'v0.4', tag: '射击手感', title: '双枪、品质、散布',
    items: [
      '同时装备两把枪，副本里 1 / 2 / Q 切换，弹匣各自独立，切枪 0.4s 硬直',
      '每次组装随机出粗糙 ×0.85 / 标准 ×1.0 / 精制 ×1.22（30% / 52% / 18%）',
      '散布机制：移动 ×1.5、疾跑 ×2.0、连射最多 ×1.45、开镜收束',
      '新增 5 档枪口件专门压散布',
      '低难度周本「裂隙守卫」掉棱镜碎片，低档瞄具不用先赢巨像',
      '爆头命中框改按精灵像素包围盒算，不再"打空也算中"'
    ]
  },
  {
    v: 'v0.3', tag: '内容', title: '配件补齐、枪械与敌人扩种',
    items: [
      '配件每档各一件瞄具 + 一件稳定件，共 10 件',
      '瞄准具成本拆成「半成品 + 原材料」，修掉瞄具永远造不出的问题',
      '枪械 6 → 10 把（新增铁颚 R-2、蜂巢 LMG-5、长钉 SR-6、裁决者 SG-9）',
      '敌人 4 → 7 种（新增蚀虫、重装蛮兵、远程酸囊），六个副本刷怪配比重写'
    ]
  },
  {
    v: 'v0.2', tag: '射击手感', title: '准星、枪模、灵敏度',
    items: [
      '修准星四条臂挤在左上角的 CSS 锚点 bug',
      '枪模改成以枪口为锚点、加描边与伪透视、补小臂',
      '设置面板可调鼠标灵敏度与开镜灵敏度倍率',
      '刷怪距离拉到 11~27 格，不再贴脸刷新',
      '爆头伤害 ×2.1'
    ]
  },
  {
    v: 'v0.1', tag: '首个版本', title: '可玩原型',
    items: [
      '自研 Canvas 2D 射线渲染的波次防守 FPS，双击 index.html 即玩、无需联网',
      '6 个副本 / 11 种材料 / 15 种半成品 / 6 把枪 / 4 件配件 / 4 种敌人',
      '制造 → 组装 → 拆解整条循环，双槽位组装（瞄具 + 稳定件）',
      '体力与天数循环，周六、周日开放周本 Boss'
    ]
  }
];

/* 归一化：大写、去掉空格和 - _ ，方便玩家怎么打都认 */
DATA.normCode = function (raw) {
  return String(raw || '').toUpperCase().replace(/[\s\-_]+/g, '');
};
DATA.findCode = function (raw) {
  var n = DATA.normCode(raw);
  if (!n) return null;
  for (var i = 0; i < DATA.codes.length; i++) {
    if (DATA.normCode(DATA.codes[i].code) === n) return DATA.codes[i];
  }
  return null;
};
