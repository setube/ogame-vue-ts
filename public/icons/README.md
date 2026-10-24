# 图标投放说明

工厂图标支持混合格式：**png / svg / webp / jpg / jpeg / avif / gif**。同一 id 有多个格式时，按上面的顺序取第一个。

建议：

- 位图先出一张 1024×1024 的母图，再缩放到 512×512；
- 透明背景，不要带文字、边框或背景板；
- SVG 不限尺寸，但请保持 1:1 画布和透明背景；
- 文件名必须严格使用下表的 id。

## 1. 应用图标（放在 `public/` 根目录）

应用图标和 PWA 图标建议使用 PNG，便于浏览器和系统安装器识别：

| 文件名 | 尺寸 | 用途 |
|---|---|---|
| `logo.png` | 512×512 | 侧边栏、首页 Logo |
| `logo-192.png` | 192×192 | favicon、apple-touch-icon、PWA 小图标 |
| `logo-512.png` | 512×512 | PWA 安装图标 |
| `logo.svg` | 任意 | 可选；UI 和 favicon 会在 PNG 缺失时回退到它 |

## 2. 工厂图标（放在 `public/icons/factory/`）

- 位图尺寸：**512×512**
- 文件名必须与下表 id **完全一致**（区分大小写），扩展名可用 png/svg/webp/jpg/jpeg/avif/gif
- 缺失的文件会回退到 `placeholder.png`；placeholder 也支持上述混合格式
- 同一个 id 不要同时放多种格式，避免不确定的优先级

### 材料（62）

| 文件名 | 中文名 | | 文件名 | 中文名 |
|---|---|---|---|---|
| `ironOre.png` | 铁矿石 | | `copperOre.png` | 铜矿石 |
| `coal.png` | 煤 | | `stone.png` | 石矿 |
| `crudeOil.png` | 原油 | | `water.png` | 水 |
| `ironPlate.png` | 铁板 | | `copperPlate.png` | 铜板 |
| `steel.png` | 钢材 | | `stoneBrick.png` | 石砖 |
| `solidFuel.png` | 固体燃料 | | `ironGear.png` | 铁齿轮 |
| `copperCable.png` | 铜线 | | `circuit.png` | 电路板 |
| `pipe.png` | 管道 | | `ironStick.png` | 铁棍 |
| `petroleumGas.png` | 石油气 | | `heavyOil.png` | 重油 |
| `lightOil.png` | 轻油 | | `plastic.png` | 塑料 |
| `sulfur.png` | 硫磺 | | `sulfuricAcid.png` | 硫酸 |
| `advancedCircuit.png` | 高级电路 | | `processingUnit.png` | 处理单元 |
| `engineUnit.png` | 引擎单元 | | `electricEngine.png` | 电引擎单元 |
| `battery.png` | 电池 | | `explosives.png` | 爆炸物 |
| `lubricant.png` | 润滑油 | | `speedModule.png` | 速度模块 |
| `productivityModule.png` | 产能模块 | | `efficiencyModule.png` | 效率模块 |
| `lowDensityStructure.png` | 低密度结构 | | `rocketFuel.png` | 火箭燃料 |
| `rocketControlUnit.png` | 火箭控制单元 | | `rocketPart.png` | 火箭部件 |
| `solarPanel.png` | 太阳能板 | | `accumulator.png` | 蓄电器 |
| `nuclearFuelCell.png` | 核燃料棒 | | `uraniumOre.png` | 铀矿石 |
| `uranium238.png` | 铀-238 | | `uranium235.png` | 铀-235 |
| `automationPack.png` | 自动化包 | | `logisticPack.png` | 物流包 |
| `chemicalPack.png` | 化工包 | | `militaryPack.png` | 军事包 |
| `productionPack.png` | 生产包 | | `utilityPack.png` | 效能包 |
| `magazine.png` | 机枪弹匣 | | `piercingMagazine.png` | 穿甲弹匣 |
| `artilleryShell.png` | 炮弹 | | `wallSegment.png` | 城墙段 |
| `hullFrame.png` | 舰体框架 | | `thrusterAssembly.png` | 推进器组件 |
| `weaponAssembly.png` | 武器组件 | | `shieldAssembly.png` | 护盾组件 |
| `rustAlloy.png` | 锈蚀合金 | | `neuralCord.png` | 神经索 |
| `damagedBlueprint.png` | 破损蓝图 | | `cycleShard.png` | 循环残片 |
| `rustCore.png` | 锈群核心 | | `rustWreck.png` | 锈群残骸 |

### 建筑（22）

| 文件名 | 中文名 | | 文件名 | 中文名 |
|---|---|---|---|---|
| `mine.png` | 矿井 | | `waterPump.png` | 抽水站 |
| `oilWell.png` | 油井 | | `stoneFurnace.png` | 石炉 |
| `electricFurnace.png` | 电炉 | | `assembler.png` | 装配机 |
| `chemicalPlant.png` | 化工厂 | | `oilRefinery.png` | 炼油厂 |
| `centrifuge.png` | 离心机 | | `salvager.png` | 拆解机 |
| `boiler.png` | 火力发电厂 | | `solarArray.png` | 太阳能阵列 |
| `accumulatorBank.png` | 蓄电器 | | `nuclearReactor.png` | 核反应堆 |
| `lab.png` | 实验室 | | `turret.png` | 炮塔 |
| `wall.png` | 城墙 | | `radar.png` | 雷达 |
| `warehouse.png` | 仓库 | | `logisticsTower.png` | 物流塔 |
| `rocketSilo.png` | 火箭发射井 | | `ventValve.png` | 排空阀 |

## 3. 校验

把所有文件放到对应目录后执行：

```bash
CHECK_ICON_FILES=1 pnpm run smoke:factory
```

会检查 62 个材料图标和 22 个建筑图标是否齐全。
