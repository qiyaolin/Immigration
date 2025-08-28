
@echo off
echo 🧪 启动测试环境...
echo.

REM 预检查和清理
node scripts/port-manager.js cleanup test
if errorlevel 1 goto error

REM 启动测试Docker服务
echo 🐳 启动测试Docker服务...
docker-compose -f docker-compose.test.yml up -d
if errorlevel 1 goto error

REM 等待服务就绪
echo ⏳ 等待服务启动...
timeout /t 45

REM 健康检查
echo 🏥 服务健康检查...
node scripts/port-manager.js health test

echo.
echo ✅ 测试环境启动完成！
echo 🧪 测试API: http://localhost:3002
echo 📊 MinIO控制台: http://localhost:9003
goto end

:error
echo ❌ 启动失败，请检查错误信息
exit /b 1

:end
