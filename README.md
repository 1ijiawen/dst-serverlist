# 饥荒联机版 · 全球服务器查询

《饥荒：联机版》(Don't Starve Together) 网页版全球服务器查询与数据统计看板，方便玩家快速查找房间并查看实时详情。

## 主要功能

- **全球服务器检索**：实时聚合各大区与全平台（Steam / WeGame / PlayStation / Xbox / Switch）服务器，支持多维筛选、世界进度筛选、地区与运营商筛选，以及一键复制直连指令和本地收藏夹。
- **原版风格体验**：还原游戏内界面风格，适配桌面端与移动端浏览。
- **房间实时详情**：查看在线玩家名单、当前天数与季节进度、已加载 Mod 清单及各层世界自定义配置。
- **数据统计看板**：提供全球在线概况、6 小时 / 24 小时 / 7 天在线人数与房间趋势图，以及区域、季节、平台和热门标签分布。

## 快速开始

环境要求：**Node.js 20+**

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env`：

```bash
cp .env.example .env
```

- 如需查看房间实时在线玩家、天数、Mod 与世界规则，请在 `.env` 中填写 `KLEI_TOKEN`（可前往 [Klei 账号中心](https://accounts.klei.com/account/game/servers?game=DontStarveTogether) 创建服务器集群并复制 `cluster_token`；未配置时仍可正常浏览全球列表）。
- 其余端口、缓存时长与反代等可选项见 `.env.example`。

### 3. 本地运行与构建

```bash
# 本地开发（前端 http://localhost:5173，后端 http://localhost:3001）
npm run dev

# 运行测试
npm test

# 生产构建与启动
npm run build
npm start
```

## 免责声明

本站为非官方玩家工具，与 Klei Entertainment 无隶属或官方合作关系。Don't Starve Together 及游戏内相关美术素材版权归 **Klei Entertainment** 所有。
