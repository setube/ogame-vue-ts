# 图标投放说明

工厂图标支持混合格式：**png / svg / webp / jpg / jpeg / avif / gif**。同一 id 有多个格式时，按上面的顺序取第一个。

> **素材声明**：本目录中的图标素材部分取自 **Factorio** 正版游戏，版权归 **Wube Software** 及其权利人所有，仅用于非商业的学习与技术演示。如有侵权，请联系维护者删除（**侵联删**）。

建议：

- 位图先出一张 1024×1024 的母图，再缩放到 512×512；
- 透明背景，不要带文字、边框或背景板；
- SVG 不限尺寸，但请保持 1:1 画布和透明背景；
- 文件名必须严格使用下表文件名（首字母大写、下划线分词）

## 1. 应用图标（放在 `public/` 根目录）

应用图标和 PWA 图标建议使用 PNG，便于浏览器和系统安装器识别：

| 文件名 | 尺寸 | 用途 |
|---|---|---|
| `Logo.png` | 512×512 | 侧边栏、首页 Logo |
| `Logo_192.png` | 192×192 | favicon、apple-touch-icon、PWA 小图标 |
| `Logo_512.png` | 512×512 | PWA 安装图标 |
| `Logo.svg` | 任意 | 可选；UI 和 favicon 会在 PNG 缺失时回退到它 |

## 2. 工厂图标（放在 `public/icons/factory/`）

- 位图尺寸：**512×512**
- 文件名必须与下表 id **完全一致**（区分大小写），扩展名可用 png/svg/webp/jpg/jpeg/avif/gif
- 缺失的文件会回退到 `Placeholder.png`；Placeholder 也支持上述混合格式
- 仍兼容旧的 camelCase 文件名（如 `ironOre.png`），但新文件统一使用上表命名
- 同一个 id 不要同时放多种格式，避免不确定的优先级

### 材料（62）

| 文件名 | 中文名 | | 文件名 | 中文名 |
|---|---|---|---|---|
| `Iron_ore.png` | 铁矿石 | | `Copper_ore.png` | 铜矿石 |
| `Coal.png` | 煤 | | `Stone.png` | 石矿 |
| `Crude_oil.png` | 原油 | | `Water.png` | 水 |
| `Iron_plate.png` | 铁板 | | `Copper_plate.png` | 铜板 |
| `Steel.png` | 钢材 | | `Stone_brick.png` | 石砖 |
| `Solid_fuel.png` | 固体燃料 | | `Iron_gear.png` | 铁齿轮 |
| `Copper_cable.png` | 铜线 | | `Circuit.png` | 电路板 |
| `Pipe.png` | 管道 | | `Iron_stick.png` | 铁棍 |
| `Petroleum_gas.png` | 石油气 | | `Heavy_oil.png` | 重油 |
| `Light_oil.png` | 轻油 | | `Plastic.png` | 塑料 |
| `Sulfur.png` | 硫磺 | | `Sulfuric_acid.png` | 硫酸 |
| `Advanced_circuit.png` | 高级电路 | | `Processing_unit.png` | 处理单元 |
| `Engine_unit.png` | 引擎单元 | | `Electric_engine.png` | 电引擎单元 |
| `Battery.png` | 电池 | | `Explosives.png` | 爆炸物 |
| `Lubricant.png` | 润滑油 | | `Speed_module.png` | 速度模块 |
| `Productivity_module.png` | 产能模块 | | `Efficiency_module.png` | 效率模块 |
| `Low_density_structure.png` | 低密度结构 | | `Rocket_fuel.png` | 火箭燃料 |
| `Rocket_control_unit.png` | 火箭控制单元 | | `Rocket_part.png` | 火箭部件 |
| `Solar_panel.png` | 太阳能板 | | `Accumulator.png` | 蓄电器 |
| `Nuclear_fuel_cell.png` | 核燃料棒 | | `Uranium_ore.png` | 铀矿石 |
| `Uranium238.png` | 铀-238 | | `Uranium235.png` | 铀-235 |
| `Automation_pack.png` | 自动化包 | | `Logistic_pack.png` | 物流包 |
| `Chemical_pack.png` | 化工包 | | `Military_pack.png` | 军事包 |
| `Production_pack.png` | 生产包 | | `Utility_pack.png` | 效能包 |
| `Magazine.png` | 机枪弹匣 | | `Piercing_magazine.png` | 穿甲弹匣 |
| `Artillery_shell.png` | 炮弹 | | `Wall_segment.png` | 城墙段 |
| `Hull_frame.png` | 舰体框架 | | `Thruster_assembly.png` | 推进器组件 |
| `Weapon_assembly.png` | 武器组件 | | `Shield_assembly.png` | 护盾组件 |
| `Rust_alloy.png` | 锈蚀合金 | | `Neural_cord.png` | 神经索 |
| `Damaged_blueprint.png` | 破损蓝图 | | `Cycle_shard.png` | 循环残片 |
| `Rust_core.png` | 锈群核心 | | `Rust_wreck.png` | 锈群残骸 |

### 建筑（23）

| 文件名 | 中文名 | | 文件名 | 中文名 |
|---|---|---|---|---|
| `Mine.png` | 矿井 | | `Water_pump.png` | 抽水站 |
| `Oil_well.png` | 油井 | | `Stone_furnace.png` | 石炉 |
| `Electric_furnace.png` | 电炉 | | `Assembler.png` | 装配机 |
| `Chemical_plant.png` | 化工厂 | | `Oil_refinery.png` | 炼油厂 |
| `Centrifuge.png` | 离心机 | | `Salvager.png` | 拆解机 |
| `Boiler.png` | 火力发电厂 | | `Solar_array.png` | 太阳能阵列 |
| `Accumulator_bank.png` | 蓄电器 | | `Nuclear_reactor.png` | 核反应堆 |
| `Lab.png` | 实验室 | | `Turret.png` | 炮塔 |
| `Wall.png` | 城墙 | | `Radar.png` | 雷达 |
| `Warehouse.png` | 仓库 | | `Logistics_tower.png` | 物流塔 |
| `Rocket_silo.png` | 火箭发射井 | | `Vent_valve.png` | 排空阀 |
| `Fluid_tank.png` | 流体储罐 | | | |

### 装备（5）

| 文件名 | 中文名 |
|---|---|
| `Portable_solar_panel.png` | 太阳能板（个人） |
| `Personal_battery.png` | 电池（个人） |
| `Exoskeleton.png` | 外骨骼 |
| `Personal_robot.png` | 个人机器人（待补） |
| `Portable_fission_reactor.png` | 便携核反应堆 |

### 工程服等级（3）

| 文件名 | 中文名 | 当前来源 |
|---|---|---|
| `Basic_suit.png` | 基础工程服 | 暂用 `Light_armor.png` |
| `Reinforced_suit.png` | 强化工程服 | 暂用 `Power_armor_MK2.png` |
| `Modular_suit.png` | 模块化工程服 | 暂用 `Modular_armor.png` |

### 载荷（5）

| 文件名 | 中文名 | 当前来源 |
|---|---|---|
| `Seed_pod.png` | 种子舱 | 暂用 `Tree_seed.png` |
| `Data_core.png` | 数据核心 | 暂用 `Quantum_processor.png` |
| `Industrial_seed.png` | 工业种子 | 暂用 `Space_platform_starter_pack.png` |
| `Cargo_pod.png` | 物资舱 | 原素材 |
| `Star_chart.png` | 星图阵列 | 暂用 `Satellite.png` |

### 精确命名仍缺与替代

- `Personal_robot.png`：个人机器人，无合适替代，仍显示 Placeholder。
- 有主题替代但精确命名缺失：
  - `Seed_pod.png`：原素材名为 `Tree_seed.png`。
  - `Data_core.png`：原素材名为 `Quantum_processor.png`。
  - `Industrial_seed.png`：原素材名为 `Space_platform_starter_pack.png`。
  - `Star_chart.png`：原素材名为 `Satellite.png`。
  - `Basic_suit.png`、`Reinforced_suit.png`、`Modular_suit.png`：原素材分别是三种 `*_armor.png`。

## 3. 校验

把所有文件放到对应目录后执行：

```bash
CHECK_ICON_FILES=1 pnpm run smoke:factory
```

会检查 62 个材料图标、23 个建筑图标是否齐全。
