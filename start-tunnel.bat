@echo off
chcp 65001 >nul
title 象棋公网隧道
echo 正在建立公网隧道，请稍候…
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\tunnel.ps1"
pause
