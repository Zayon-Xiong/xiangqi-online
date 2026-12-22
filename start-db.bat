@echo off
chcp 65001 >nul
title 象棋 - 启动数据库 (MySQL 3307)

REM ===== 如果 MySQL 装在别的位置，改这两行即可 =====
set MYSQL_BIN=D:\dev\mysql\server\bin
set DATA_DIR=D:\dev\mysql-xiangqi\data

if not exist "%MYSQL_BIN%\mysqld.exe" (
  echo [错误] 找不到 mysqld.exe：%MYSQL_BIN%
  echo 请修改本文件顶部的 MYSQL_BIN 路径
  pause
  exit /b 1
)

if not exist "%DATA_DIR%" (
  echo [错误] 找不到数据目录：%DATA_DIR%
  pause
  exit /b 1
)

netstat -ano | findstr ":3307" | findstr "LISTENING" >nul
if %errorlevel%==0 (
  echo [OK] 3307 端口已有 MySQL 在运行，无需重复启动
  exit /b 0
)

echo 正在启动 MySQL（端口 3307）...
start "" /b "%MYSQL_BIN%\mysqld.exe" --basedir="%MYSQL_BIN%\.." --datadir="%DATA_DIR%" --port=3307 --bind-address=127.0.0.1

echo 等待数据库就绪（约 10 秒）...
timeout /t 10 /nobreak >nul
netstat -ano | findstr ":3307" | findstr "LISTENING"
if %errorlevel%==0 (
  echo [OK] 数据库已启动
) else (
  echo [错误] 启动失败，请检查 %DATA_DIR%\..\error.log
)
