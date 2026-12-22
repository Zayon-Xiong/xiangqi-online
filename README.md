# 弈 · 中国象棋在线对战平台

一个前后端分离的中国象棋网页游戏：支持**人机对弈**、**双人同屏**、**两台手机联机对弈**，用户用**手机号 + 短信验证码**注册，战绩与积分存进 **MySQL**，并提供**全服积分排行榜**。

![大厅](docs/screenshots/lobby.png)
![对局](docs/screenshots/game.png)
![排行榜](docs/screenshots/rank.png)

---

## 一、功能清单

| 模块 | 功能 |
| --- | --- |
| 账号 | 手机号注册（图形验证码 + 号段白名单校验，无需短信验证码）、登录（JWT）、改昵称、改密码 |
| 对弈 | 人机对弈（简单/普通/困难，可选执红或执黑）、双人同屏、双机联机（6 位房间号） |
| 规则 | 蹩马腿、塞象眼、象不过河、士将不出九宫、炮翻山、过河兵横走、将帅照面、将军提示、将死/困毙判负、三次重复局面判和 |
| 对局操作 | 悔棋（人机/同屏）、认输、求和、再来一局、中文记谱 |
| 视听反馈 | 落子/吃子/将军/终局四套合成音效（Web Audio，无需音频文件，可一键静音）；AI 落子有最短节奏与停顿；最后一步用「起点虚线圈 + 终点金圈 + 记谱高亮 + 文字提示」四重标注 |
| 数据 | 对局记录落库（模式、结果、手数、耗时、完整着法）、积分 Elo 结算、连胜统计 |
| 排行榜 | 全服积分榜 Top 50，展示胜/负/和、胜率、最高连胜，手机号脱敏 |
| 适配 | 手机优先的响应式布局，点击/触摸均可，无需安装 App |

---

## 二、技术栈

| 层 | 技术 | 说明 |
| --- | --- | --- |
| 前端 | 原生 HTML + CSS + JavaScript | 不引入框架与 UI 库，单页应用，直接由 Express 托管 |
| 棋盘 | SVG 画线 + 绝对定位棋子 | 比例自适应，手机横竖屏都不变形 |
| 通信 | REST（fetch）+ WebSocket（ws） | 普通业务走 HTTP，联机对局走长连接 |
| 后端 | Node.js + Express | 提供接口、静态资源、WebSocket 服务 |
| 数据库 | MySQL 8 + mysql2 | 连接池，启动自动建表 |
| 鉴权 | JWT + bcryptjs | token 7 天有效，密码只存哈希 |
| AI | 极小化极大 + Alpha-Beta 剪枝 | 跑在 Web Worker 里，不卡界面 |

---

## 三、目录结构

```
xiangqi-online/
├── public/                    前端（浏览器直接访问的静态资源）
│   ├── index.html             唯一页面：登录 / 大厅 / 对局 / 排行榜 / 我的
│   ├── css/style.css          设计变量 + 全部样式
│   └── js/
│       ├── engine.js          规则引擎（前端后端共用同一份）
│       ├── ai-worker.js       AI 搜索线程
│       ├── api.js             接口封装（统一带 token、统一拆包、统一 401）
│       ├── sound.js           落子音效（Web Audio 实时合成，无音频文件）
│       └── app.js             界面与对局流程
├── server/                    后端
│   ├── app.js                 入口：Express + 静态托管 + WebSocket 挂载
│   ├── db.js                  MySQL 连接池 + 启动自动建表
│   ├── schema.sql             建表语句
│   ├── lib/
│   │   ├── auth.js            JWT 签发与校验
│   │   ├── phone.js           手机号号段白名单校验
│   │   ├── sms.js             短信验证码（demo / real 两种模式）
│   │   ├── captcha.js         图形验证码（SVG 直出）
│   │   └── rating.js          Elo 积分与连胜计算
│   ├── routes/
│   │   ├── auth.js            注册 / 登录 / 验证码
│   │   ├── user.js            个人信息 / 战绩 / 排行榜
│   │   └── game.js            人机与同屏对局上报结算
│   └── ws/rooms.js            联机房间与走子校验
├── docs/screenshots/          README 用截图
├── scripts/tunnel.ps1         公网隧道守护脚本（断线自动重连、打印公网地址）
├── start-db.bat               Windows 一键启动数据库（3307）
├── start.bat                  Windows 一键启动服务
├── start-tunnel.bat           Windows 一键建立公网隧道
├── .env                       本地配置（不入库）
└── package.json
```

---

## 四、快速开始

### 1. 准备数据库

本项目使用一个**独立的 MySQL 实例**（端口 3307），不影响你机器上已有的 3306 实例。

```bash
# 初始化数据目录（只需一次）
"D:\dev\mysql\server\bin\mysqld.exe" --initialize-insecure ^
  --basedir="D:\dev\mysql\server" --datadir="D:\dev\mysql-xiangqi\data"

# 启动（或直接双击 start-db.bat）
"D:\dev\mysql\server\bin\mysqld.exe" ^
  --basedir="D:\dev\mysql\server" --datadir="D:\dev\mysql-xiangqi\data" ^
  --port=3307 --bind-address=127.0.0.1
```

建库与账号（只需一次）：

```sql
CREATE DATABASE xiangqi DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'xiangqi'@'%' IDENTIFIED BY 'xiangqi123';
CREATE USER 'xiangqi'@'localhost' IDENTIFIED BY 'xiangqi123';
GRANT ALL PRIVILEGES ON xiangqi.* TO 'xiangqi'@'%';
GRANT ALL PRIVILEGES ON xiangqi.* TO 'xiangqi'@'localhost';
FLUSH PRIVILEGES;
```

> 想改用已有的 3306 实例？把 `.env` 里的 `DB_PORT` 改成 3306、`DB_USER/DB_PASSWORD`
> 换成有建表权限的账号即可，**表结构会在首次启动时自动创建**，不需要手工执行 schema.sql。

### 2. 安装依赖并启动

```bash
npm install
npm start          # 或双击 start.bat
```

启动后控制台会打印可访问地址：

```
本机访问：http://localhost:3000
手机访问：http://192.168.x.x:3000   （需与电脑同一 WiFi）
```

### 3. 手机访问

1. 手机与电脑连同一个 WiFi；
2. 手机浏览器输入控制台打印的 `http://192.168.x.x:3000`；
3. 首次访问 Windows 可能弹出防火墙提示，选择"允许访问"（专用网络）。

### 4. 公网访问（外网手机流量也能打开）

局域网地址只对同一 WiFi 内有效。要让任何人用 4G/5G 打开，需要把本机端口映射到公网，仓库自带一个免注册的隧道脚本：

| 步骤 | 操作 |
| --- | --- |
| 1 | 先启动数据库与服务（`start-db.bat` → `start.bat`） |
| 2 | 双击 `start-tunnel.bat`，窗口里会打印形如 `https://xxxx.serveousercontent.com` 的地址 |
| 3 | 同一个地址也会写进 `scripts/tunnel-url.txt`，随时可查 |
| 4 | 把这个 https 地址发给任何人，手机流量即可直接打开 |
| 5 | 之后想再查当前地址，双击项目根目录的 `现在的地址.bat`，它会打印地址并顺手做一次健康检查 |

注意：

- 隧道走 SSH（`ssh -p 443 -R 80:127.0.0.1:3000 serveo.net`），**端口 443 而不是 22**，因为国内很多网络封 22；
- 守护脚本 `scripts/tunnel.ps1` 会每分钟用公网地址自检 `/api/health`，连续 3 次失败就主动断开重连，所以就算服务方掐线，也会在一分钟内自动恢复（代价是地址换了一个）；
- 浏览器第一次打开会出现一页英文的 `Serveo Browser Warning`，点 **Continue to Site** 即可进入——这是服务方给免费隧道的提示，不是本项目的页面，也不是打不开；
- **想让网址固定下来**（推荐，一次配置永久生效）：本机已生成专用密钥 `%USERPROFILE%\.ssh\serveo_xiangqi`，把这把密钥的公钥登记到 Serveo 后，就会固定使用 `https://xiangqi-zxy.serveo.net`：

  1. 打开 `scripts\tunnel.out.log`，找到里面 `https://console.serveo.net/ssh/keys?add=...` 那一整行，复制到浏览器；
  2. 用 GitHub 或 Google 账号登录，点确认，公钥就登记好了；
  3. 关掉隧道窗口重新双击 `start-tunnel.bat`，地址就变成固定的 `https://xiangqi-zxy.serveo.net`，提示页也会消失。

- 关掉 `start-tunnel.bat` 窗口、关机、或电脑休眠，外部就访问不到了——链接的生命周期等于这台电脑的开机时间。真要 7×24 在线，得放到云服务器（阿里云/腾讯云学生机）上，代码不用改。

---

## 五、手机号"真实性"是怎么保证的

必须说清楚：**任何程序都无法只凭 11 位数字判断这个号是不是真人在用**，唯一办法是发短信让用户回填。当前版本按需求**去掉了短信验证码**，注册只需要「手机号 + 图形验证码 + 密码」，剩下的把关手段是：

| 层次 | 做法 | 防的是什么 |
| --- | --- | --- |
| 1. 格式 | 必须 `1[3-9]` 开头、11 位 | 乱填的假号码 |
| 2. 号段白名单 | 校验前三位是否属于工信部已启用号段（移动/联通/电信/广电/虚拟运营商） | `12345678901` 这类根本不存在的号 |
| 3. 图形验证码 | 注册时先过一次 SVG 图形验证码，一次性作废，失败要刷新 | 脚本批量刷注册 |
| 4. 唯一约束 | 数据库 `phone` 唯一索引 | 一个号注册多个账号 |

**代价与补救**：没有短信环节，就无法证明"这个手机号真的是本人在用"，只能保证号码格式和号段真实、且一号一账号。要补回这一步，`server/lib/sms.js` 和 `server/routes/auth.js` 里的 `send-code` 接口都还在（`SMS_MODE=demo` 时验证码直接返回页面，`real` 模式实现 `sendViaProvider()` 即可接真实短信），把注册表单那一栏和 `/register` 里的 `verifyCode` 校验加回来就能恢复四层校验。

---

## 六、数据库设计

```sql
users
  id, phone(唯一), password_hash(bcrypt), nickname,
  score(默认1200), wins, losses, draws,
  streak(当前连胜), best_streak(最高连胜),
  created_at, last_login_at

games
  id, mode('ai'|'local'|'online'), red_user_id, black_user_id,
  ai_level, result('red'|'black'|'draw'|'abort'), end_reason,
  move_count, duration_sec, moves(JSON 着法), created_at
```

- `score` 上有索引，排行榜直接按它倒序取前 50。
- `games.moves` 保存完整着法数组，可用于复盘功能扩展（当前只存不播）。

### 积分规则

| 模式 | 规则 |
| --- | --- |
| 联机 | 标准 Elo，K=24：`新分 = 旧分 + 24 ×（实际得分 − 期望得分）`，赢强手加分更多 |
| 人机 | 固定分：胜 +6/+10/+16（对应简单/普通/困难），和 0，负 −60% |
| 同屏 | 不计分，只留记录（两个人用同一台设备，无法确认身份，避免刷分） |
| 兜底 | 积分下限 800，避免新手一路输到负数 |

---

## 七、接口文档

所有接口统一返回 `{ code, msg, data }`，`code = 200` 为成功，`401` 表示登录失效。

### REST

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/auth/captcha` | 取图形验证码 `{id, svg}` |
| POST | `/api/auth/send-code` | 发送短信验证码 `{phone, captchaId, captchaCode}`（当前注册流程不再调用，保留以备接入真实短信） |
| POST | `/api/auth/register` | 注册 `{phone, password, nickname, captchaId, captchaCode}` → `{token, user}` |
| POST | `/api/auth/login` | 登录 `{phone, password}` → `{token, user}` |
| GET | `/api/me` | 当前用户信息（需 token） |
| PATCH | `/api/me` | 改昵称 |
| POST | `/api/me/password` | 改密码 `{oldPassword, newPassword}` |
| GET | `/api/me/games` | 我的最近对局 |
| GET | `/api/leaderboard?limit=50` | 排行榜 |
| POST | `/api/games` | 上报人机/同屏对局并结算积分 |
| GET | `/api/health` | 健康检查（含数据库连通性） |

### WebSocket `/ws?token=JWT`

客户端 → 服务端：

| 消息 | 说明 |
| --- | --- |
| `{t:'create'}` | 创建房间（执红），返回 6 位房间号 |
| `{t:'join', code}` | 加入房间（执黑） |
| `{t:'move', fy, fx, ty, tx}` | 走子（服务端校验合法性） |
| `{t:'resign'}` | 认输 |
| `{t:'draw', action:'offer'\|'accept'\|'decline'}` | 求和/同意/拒绝 |
| `{t:'leave'}` | 离开房间 |

服务端 → 客户端：

| 消息 | 说明 |
| --- | --- |
| `{t:'hello', user}` | 连接成功，返回身份 |
| `{t:'room', code, color, waiting}` | 房间创建/加入成功 |
| `{t:'start', red, black}` | 双方就位，开局 |
| `{t:'move', board, move, turn, check, notation}` | 广播走子结果与最新棋盘 |
| `{t:'over', result, reason, scores, moves}` | 终局与积分 |
| `{t:'error', msg}` | 错误提示（非法着法、抢步、房间满等） |

---

## 八、AI 是怎么下的

```
对局树搜索：极小化极大（Negamax）+ Alpha-Beta 剪枝 + 迭代加深
评估函数：子力价值 + 位置价值
         车 900 / 炮 450 / 马 400 / 象 200 / 士 200 / 兵 100
         兵按前进行数递增、过河额外加分、靠近中路加分
         马/炮/车越靠中路、越过河越活跃
着法排序：优先搜索"大子吃小子"（MVV-LVA），提高剪枝效率
难度：简单 = 2 层 + 20% 随机走子；普通 = 4 层；困难 = 5 层，单步限时 1.8 秒
```

- 搜索放在 **Web Worker**（`ai-worker.js`）里跑，思考时界面不会卡住；
- 每一步都有时间上限，超时立刻返回当前最优解，不会出现"AI 想太久"；
- 引擎与后端共用 `public/js/engine.js` 同一份代码，规则不会出现前后端不一致。

---

## 九、安全设计

| 风险 | 处理 |
| --- | --- |
| 密码泄露 | bcrypt 加盐哈希，数据库里没有明文 |
| 伪造登录 | JWT 签名校验，7 天过期，401 统一踢回登录页 |
| 刷短信 | 图形验证码 + 60 秒频控 + 每号 5 分钟有效 |
| 刷注册 | 号段白名单 + 唯一索引 + 图形验证码 |
| 联机作弊 | **所有着法由服务端用引擎重新校验**，并校验轮次与房间成员身份 |
| 伪造战绩 | 联机对局由服务端直接结算写库，客户端无法上报胜负 |
| 排行榜泄露隐私 | 手机号只展示 `138****8000` |
| SQL 注入 | 全部使用参数化查询（`pool.query(sql, [参数])`） |
| XSS | 昵称等用户输入在前端渲染前做 HTML 转义 |

---

## 十、已知限制

1. **手机号无法验证归属**：按需求去掉了短信验证码，只能保证格式与号段真实、一号一账号；补回方法见第五节。
2. **断线即判负**：联机中途关闭页面会被判负（防止"快输了就断网"），暂不支持断线重连。
3. **无观战与复盘播放**：对局着法已存库，但还没做回放界面。
4. **无棋钟**：未实现每步限时/读秒。
5. **单机部署**：房间状态保存在进程内存，多实例部署需要换成 Redis。

---

## 十一、常见问题

**Q：启动报 `ECONNREFUSED`？**
数据库没起。先运行 `start-db.bat`，或在命令行手动启动 3307 实例。

**Q：启动报 `ER_ACCESS_DENIED_ERROR`？**
`.env` 里的数据库账号密码不对，按第四节重新建账号。

**Q：手机打不开页面？**
① 手机与电脑是否同一 WiFi；② Windows 防火墙是否放行 node；③ 用的是控制台打印的 `192.168.x.x` 而不是 `localhost`。

**Q：两个手机联机，一方进不去房间？**
房间号要 6 位且未过期；创建方不能自己加入自己的房间；同一房间只能两人。

**Q：换电脑/清缓存后战绩还在吗？**
在。战绩在 MySQL 里，重新登录即可；只有登录状态（token）存在浏览器 localStorage，清了需要重新登录。

---

## 十二、开发说明

```bash
npm run dev     # node --watch，改后端代码自动重启
```

前端是纯静态资源，改完刷新浏览器即可（无需构建）。调试技巧：

- 浏览器 F12 → Network，可以看到每次走子的请求与 WebSocket 帧；
- 后端控制台会打印 demo 模式的短信验证码，方便测试；
- 想快速造数据，可以直接往 `users` 表插几条记录，排行榜立刻有内容。

## License

MIT
