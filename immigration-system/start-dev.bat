
@echo off
echo 🚀 启动开发环境...
echo.

REM 预检查和清理
node scripts/port-manager.js cleanup dev
if errorlevel 1 goto error

REM 启动Docker服务
echo 🐳 启动Docker服务...
docker-compose -f deployment/docker/docker-compose.dev.yml up -d
if errorlevel 1 goto error

REM 等待服务就绪
echo ⏳ 等待服务启动...
timeout /t 30

REM 健康检查
echo 🏥 服务健康检查...
node scripts/port-manager.js health dev

echo.
echo ✅ 开发环境启动完成！
echo 🌐 前端: http://localhost:3000
echo 🔧 后端: http://localhost:3001
echo 📊 MinIO控制台: http://localhost:9001
goto end

:error
echo ❌ 启动失败，请检查错误信息
exit /b 1

:end
