@echo off
:: 移民服务系统 - 本地测试环境验证脚本 (Windows)
:: 任务10: 本地测试环境验证

setlocal enabledelayedexpansion

echo 🚀 启动移民服务系统测试环境验证...
echo ================================================================

:: 检查Docker是否运行
echo ℹ️  检查Docker运行状态...
docker info >nul 2>&1
if errorlevel 1 (
    echo ❌ Docker未运行，请先启动Docker Desktop
    exit /b 1
)
echo ✅ Docker运行正常

:: 检查必要文件
echo ℹ️  检查测试环境配置文件...
set "files=deployment\docker\docker-compose.test.yml database\init.sql database\seeds\001_initial_users.sql backend\Dockerfile frontend\Dockerfile deployment\nginx\nginx.test.conf"
for %%f in (%files%) do (
    if not exist "%%f" (
        echo ❌ 缺少必要文件: %%f
        exit /b 1
    )
)
echo ✅ 所有配置文件完整

:: 清理现有测试环境
echo ℹ️  清理现有测试环境...
cd deployment\docker
docker-compose -f docker-compose.test.yml down --volumes --remove-orphans >nul 2>&1
echo ✅ 环境清理完成

:: 启动测试环境
echo ℹ️  构建并启动测试环境...
docker-compose -f docker-compose.test.yml up -d --build
if errorlevel 1 (
    echo ❌ 测试环境启动失败
    exit /b 1
)
echo ✅ 测试环境启动成功

:: 等待服务就绪
echo ℹ️  等待服务启动完成...
timeout /t 30 /nobreak >nul

:: 验证PostgreSQL连接
echo ℹ️  验证数据库连接...
docker-compose -f docker-compose.test.yml exec -T postgres-test pg_isready -U test_user -d immigration_test >nul 2>&1
if errorlevel 1 (
    echo ⚠️  数据库连接验证失败
) else (
    echo ✅ 数据库连接正常
)

:: 验证Redis连接
echo ℹ️  验证Redis连接...
docker-compose -f docker-compose.test.yml exec -T redis-test redis-cli ping | findstr "PONG" >nul
if errorlevel 1 (
    echo ⚠️  Redis连接验证失败
) else (
    echo ✅ Redis连接正常
)

:: 验证MinIO服务
echo ℹ️  验证MinIO连接...
docker-compose -f docker-compose.test.yml exec -T minio-test pgrep minio >nul 2>&1
if errorlevel 1 (
    echo ⚠️  MinIO服务验证失败
) else (
    echo ✅ MinIO服务运行正常
)

:: 运行后端单元测试
echo ℹ️  运行后端单元测试...
docker-compose -f docker-compose.test.yml exec -T backend-test npm test
if errorlevel 1 (
    echo ⚠️  后端单元测试存在问题
) else (
    echo ✅ 后端单元测试通过
)

:: 运行前端单元测试
echo ℹ️  运行前端单元测试...
docker-compose -f docker-compose.test.yml exec -T frontend-test npm test
if errorlevel 1 (
    echo ⚠️  前端单元测试存在问题
) else (
    echo ✅ 前端单元测试通过
)

:: 运行集成测试
echo ℹ️  运行API集成测试...
docker-compose -f docker-compose.test.yml exec -T backend-test npm run test:integration
if errorlevel 1 (
    echo ⚠️  API集成测试存在问题
) else (
    echo ✅ API集成测试通过
)

:: 验证HTTP服务
echo ℹ️  验证HTTP服务访问...
curl -s -o nul -w "%%{http_code}" http://localhost:8080 | findstr "200 302 304" >nul
if errorlevel 1 (
    echo ⚠️  前端服务访问可能存在问题
) else (
    echo ✅ 前端服务访问正常 (http://localhost:8080)
)

:: 生成测试报告
echo ℹ️  生成测试验证报告...
set "report_file=test-validation-report-%date:~0,4%%date:~5,2%%date:~8,2%-%time:~0,2%%time:~3,2%%time:~6,2%.txt"
set "report_file=!report_file: =0!"

echo # 移民服务系统 - 本地测试环境验证报告 > "!report_file!"
echo 生成时间: %date% %time% >> "!report_file!"
echo 任务: 任务10 - 本地测试环境验证 >> "!report_file!"
echo. >> "!report_file!"
echo ## 验证结果 >> "!report_file!"
docker-compose -f docker-compose.test.yml ps >> "!report_file!" 2>nul

echo ✅ 测试报告已生成: !report_file!

:: 完成信息
echo ================================================================
echo ✅ 本地测试环境验证完成！
echo ================================================================
echo 🌐 测试环境地址: http://localhost:8080
echo 📝 测试报告: !report_file!
echo.
echo 如需清理环境，运行: docker-compose -f docker-compose.test.yml down --volumes
echo.

cd ..\..