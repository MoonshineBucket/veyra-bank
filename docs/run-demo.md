# Готовая сборка Veyra

Перейдите в каталог с `veyra-demo.tar.gz`. Если сборка скачана в виде ZIP, сначала распакуйте его. Понадобятся Docker с Compose v2, Node.js 24 и pnpm 11.25.0.

```bash
mkdir veyra-demo
tar -xzf veyra-demo.tar.gz -C veyra-demo
cd veyra-demo
pnpm --filter @veyra/web... install --frozen-lockfile
docker compose --profile demo up -d --wait
curl -fsS --retry 60 --retry-delay 1 --retry-all-errors --connect-timeout 2 --max-time 5 http://127.0.0.1:8090/api/v1/demo/statement
pnpm --filter @veyra/web exec next start --hostname 127.0.0.1 --port 3000
```

Откройте [локальную демоверсию](http://127.0.0.1:3000). Используйте вымышленные данные. Порты 3000, 5432 и 8090 должны быть свободны. Для остановки нажмите Ctrl+C и выполните `docker compose --profile demo down`. PostgreSQL сохранит данные в томе Compose.

Сервер уже собран для Java 25. В `mobile/dist` находятся бандлы Expo для Android и iOS. Для установки на телефон потребуется нативная сборка приложения из исходников с адресом вашего API.
