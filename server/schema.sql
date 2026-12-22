-- 中国象棋在线对战平台 数据库结构
-- 数据库：xiangqi  字符集：utf8mb4

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  phone         CHAR(11)     NOT NULL COMMENT '手机号，登录账号',
  password_hash VARCHAR(100) NOT NULL COMMENT 'bcrypt 哈希，绝不存明文',
  nickname      VARCHAR(24)  NOT NULL COMMENT '昵称，默认取手机号后四位',
  score         INT          NOT NULL DEFAULT 1200 COMMENT '积分，初始 1200',
  wins          INT          NOT NULL DEFAULT 0,
  losses        INT          NOT NULL DEFAULT 0,
  draws         INT          NOT NULL DEFAULT 0,
  streak        INT          NOT NULL DEFAULT 0 COMMENT '当前连胜',
  best_streak   INT          NOT NULL DEFAULT 0 COMMENT '最高连胜',
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at DATETIME     NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_phone (phone),
  KEY idx_score (score DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户表';

CREATE TABLE IF NOT EXISTS games (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mode         ENUM('ai','local','online') NOT NULL COMMENT '对局模式',
  red_user_id  INT UNSIGNED NULL,
  black_user_id INT UNSIGNED NULL,
  ai_level     TINYINT NULL COMMENT '人机模式的难度 1/2/3',
  result       ENUM('red','black','draw','abort') NOT NULL,
  end_reason   VARCHAR(32) NULL COMMENT 'checkmate/stalemate/resign/draw/reset',
  move_count   INT NOT NULL DEFAULT 0,
  duration_sec INT NOT NULL DEFAULT 0,
  moves        MEDIUMTEXT NULL COMMENT '走子记录 JSON，便于复盘',
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_red (red_user_id),
  KEY idx_black (black_user_id),
  KEY idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='对局记录表';
