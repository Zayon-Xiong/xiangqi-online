@echo off
chcp 65001 >nul
title 象棋 - 启动服务
cd /d %~dp0

REM ===== Node 路径（改成你自己的）=====
set NODE_DIR=D:\dev\node
set PATH=%NODE_DIR%;%PATH%

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 找不到 node，请修改本文件顶部的 NODE_DIR
  pause
  exit /b 1
)

if not exist node_modules (
  echo 首次运行，正在安装依赖...
  call npm install --no-audit --no-fund
)

echo 正在启动服务...
node server/app.js
pause
