
@echo off
title Immigration System Auto Cleanup Daemon

echo 🛡️ 移民系统自动清理守护进程
echo 📊 监控端口冲突和资源泄露
echo ⚠️ 按 Ctrl+C 停止监控
echo.

cd /d "%~dp0"
node scripts/auto-cleanup.js daemon

pause
