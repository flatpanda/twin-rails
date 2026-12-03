# Glossary: one term per thing, English and Chinese

Every user-visible string goes through `G.t` in both languages. This table
fixes the word for each thing so that all windows agree. Keep to it when
you add or change strings; if a term has to change, change it everywhere
(`grep` the old word in `src/`) and update this table in the same commit.

Proper names (ride types, shop types, scenarios, scenery pieces, built-in
designs) are free: a stall may be called 气球摊 or 奶茶铺. The table is
about the generic words.

| Thing | English | 中文 | Not |
| --- | --- | --- | --- |
| the park | park | 乐园 | 公园 |
| visitor | guest | 游客 | 客人, 顾客 |
| an attraction | ride | 游乐设施, short 设施 | 项目, 游乐项目 |
| ride classes | gentle / thrill / water / transport rides, roller coasters | 温和设施 / 刺激设施 / 水上设施 / 交通设施 / 过山车 | 温和项目 … |
| shop or stall, generic | shop ("shops and stalls" in headings) | 商店 | 店铺, 摊位, 小卖部 |
| restroom, first aid, cash machine, kiosk | facility | 服务设施 | |
| footpath | footpath, path | 步道 | 道路, 小路, 人行道 |
| the main path from the gate | street | 主路 | 大街 |
| raised path | raised path | 高架步道 | 架空道路 |
| queue line (the thing built) | queue line | 排队道 | 排队区, 排队通道 |
| the people waiting | queue | 队伍; 排队 as a verb | |
| bench, bin, lamp | path item | 步道物件, short 物件 | 步道设施 |
| signpost (path item) | signpost | 指路牌 | 路牌, 路标 |
| queue-time board (path item) | queue time board | 排队时间牌, short 时间牌 | 等候牌 |
| no-entry sign (path item) | no-entry sign | 禁止通行牌 | 禁行牌, 单行牌 |
| signpost and board together | signs | 指示牌 | |
| park entrance | park entrance, gate | 大门 | 入口 |
| ride entrance / exit | entrance / exit | 入口 / 出口 | 小屋 |
| excitement rating | excitement | 兴奋度 | 刺激度 |
| intensity rating | intensity | 强度 | 刺激度 |
| nausea rating | nausea | 眩晕度 | 恶心度 |
| a guest feeling sick | sick, queasy | 恶心 | |
| ride ratings as a group | ratings | 评分 | |
| park rating | park rating | 乐园评价 | 乐园评分 |
| happiness (guest need) | happiness | 快乐度 | 满意度 |
| satisfaction (with a ride) | satisfaction | 满意度 | |
| handyman | handyman | 清洁工 | 勤杂工 |
| mechanic | mechanic | 机械师 | 修理工, 技工 |
| security guard | security guard, guard | 保安 | 警卫 |
| entertainer | entertainer | 演员 | 演艺人员, 艺人 |
| patrol zone | patrol zone | 巡逻区域 | |
| inspect / inspection | inspect | 检查 | 检修 |
| repair | repair, fix | 修理 | 维修, 抢修 |
| breakdown | breakdown, broken down | 故障 | 损坏 |
| ride status | closed / testing / open | 关闭 / 测试 / 开放 | 营业 (that is the park and shops) |
| test run | test, test run | 测试 | 试运行 |
| park open / closed | open / closed | 营业中 / 已关闭 | |
| demolish (ride, path, track) | demolish, remove | 拆除 | |
| remove scenery | remove | 移除 | |
| scenery | scenery | 景观 | 布景, 装饰 |
| landscaping (the tools) | landscaping | 地形改造 | |
| research | research; an invention | 研发; 研发成果 | 研究, 发明 |
| marketing campaign | campaign | 营销活动, short 活动 | 宣传 |
| entrance fee | entrance fee, gate ticket | 大门门票, short 门票 | 入场费 |
| ride ticket | ride ticket | 设施门票; 票价 for its price | |
| loan | loan | 贷款 | |
| insolvent | insolvent | 破产 | 资不抵债 |
| overdrawn | overdrawn | 透支 | |
| park value | park value | 乐园价值 | |
| scenario | scenario | 剧本 | 场景, 关卡 |
| sandbox | sandbox | 沙盒 | |
| management scenario (starts in a finished park) | management scenario | 经营剧本 | 管理剧本, 经营关卡 |
| the generated arrangement of a management scenario's park | layout; "Layout 48213" | 布局；“布局 48213” | 地图, 种子 |
| operating profit (the ledger without building and land) | operating profit | 经营利润 | 营业利润, 净利润 |
| objective | objective, goal | 目标 | |
| track | track | 轨道 | |
| track piece | piece | 段 (一段轨道) | 轨道件 |
| station | station | 站台 | 车站 |
| train / car | train / car | 列车 / 车厢 | |
| chain lift | chain lift | 提升链条 | 链条提升 |
| banking | banking, banked | 倾斜 | |
| loop / corkscrew | loop / corkscrew | 回环 / 螺旋翻滚 | 环形 |
| in-line twist (track piece) | twist | 横滚 | |
| photo point (track piece) | photo point | 拍照点 | |
| the picture a rider buys at the exit | on-ride photo | 抓拍照片 | 游乐照片 |
| cutting / tunnel | cutting / tunnel | 路堑 / 隧道 | |
| restroom | restroom | 洗手间 | 厕所, 卫生间 |
| litter bin | litter bin, bin | 垃圾桶 | 垃圾箱 |
| flower bed (what handymen water) | garden, flower bed | 花坛 | 花圃 as a generic word |
| tile | tile | 格 | |
| landmark (large centre piece of scenery) | landmark | 地标 | 标志物 |
| ride upgrade | upgrade | 升级 | 改装 |
| costs exceed income (advisor chip) | costs exceed income | 入不敷出 | |
| track feature (researched: banking, loops ...) | track feature | 轨道技术 | 轨道特性 |
| booster (track piece, research) | booster, booster tyres | 加速段 | 助推器 |
| half loop / helix | half loop / helix | 半回环 / 螺旋盘道 | |
| steep slope / climbing turn | steep slope / climbing turn | 陡坡 / 爬升弯道 | |
| reliability (of a ride) | reliability | 可靠性 | 可靠度 |
| refurbish / wear | refurbish / wear | 翻新 / 磨损 | 大修 |
| brakes fail (breakdown) | brakes fail | 刹车失灵 | 制动失效 |
| construction rights | construction rights, rights | 建造权 | 建筑权 |
| lawn / mow / long grass | lawn / mow / long grass | 草坪 / 修剪草坪 / 长草 | 割草, 杂草 |
| entertainer costume | costume | 表演服装, short 服装 | 戏服 |
| chairlift (the generic ride) / its chairs / its cable | chairlift / chair / cable | 吊椅 / 吊椅 / 缆索 | 缆椅, 缆绳 |
| go-kart race | race / start grid / lap / overtake | 比赛 / 发车格 / 圈 / 超车 | 赛车 (as the event) |
| management target (one of several figures to meet) | target | 指标 | |
| restroom (also in English) | restroom | 洗手间 | toilet in English |
| county (scenario briefs) | county | 县 | 郡 |
| art skin / shell skin / preset | world art / windows and toolbar / style | 世界画风 / 窗口与工具栏 / 风格 | 皮肤 |
| units | metric / imperial | 公制 / 英制 | |

## Writing rules

- Key caps are written as on the keyboard in both languages: Enter,
  Backspace, Delete, Esc, Shift (not 回车, 退格键).
- A shortcut named in a tooltip follows the text in half-width brackets
  after a space, in both languages: `Rotate (R)`, `旋转 (R)`.
- Chinese uses full-width punctuation (，。：；（）“”) and a space between
  Chinese text and a number or Latin word: `第 3 段`, `按 Enter`.
- English is British in spelling (colour, metre) and plain in tone.
- A word that follows a number has two forms in English. Write
  `{n} {n:day|days}`: `G.t` picks the first form when `n` is 1
  (`src/01-i18n.js`). Chinese needs no such marker.
- Units: a length, height, speed, area or temperature is a unit
  placeholder (`{h#len}`, `{v#kmh}`, `{t#temp}`) so it follows the
  player's metric / imperial choice; a template never writes `m`, 米 or
  公里/小时 after a placeholder itself (`test/i18n-audit.test.mjs`).
  Seconds stay plain: `{n} s`, `{n} 秒`.
- Dates in Chinese write the year tight, as `G.fmt.date` does:
  `第{year}年`, `第{year}年{month}底`; the spacing rule above is for
  counts and ordinals in running text (`第 {lap}/{laps} 圈`, `{n} 号车`).
- A filled-in name is written tight in Chinese (`{name}发生故障`): `G.t`
  adds the space itself when the name ends in a Latin letter or a digit
  (`I.cjkGap`, `src/01-i18n.js`). `test/i18n.test.mjs` checks these
  spacing rules.
- Words in running text are put together from keys, not by gluing strings
  with `', '` or `': '` in code: Chinese wants full-width punctuation
  there (`weather.describe`, `shop.soldTip`).
- A name a player picks from a list (a ride type, a shop, a scenery
  piece, a built-in layout before its parenthesis, an award, a scenario)
  belongs to one thing only, in either language: ride `topSpin` is
  Somersault Arms because Head Over Heels is a loop coaster layout, and
  the pirate set's tower is the Spyglass tower because the Lookout Tower
  is a ride (`test/i18n-audit.test.mjs`).
