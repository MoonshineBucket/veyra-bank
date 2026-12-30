# Готовая сборка Veyra

В [GitHub Actions](https://github.com/MoonshineBucket/veyra-bank/actions) откройте успешные запуски ветки `master` для нужной версии. Внизу страницы в разделе **Artifacts** доступны два ZIP-архива. Для скачивания войдите в GitHub с доступом к репозиторию. Срок хранения — 14 дней.

| Процесс | Содержимое |
|---|---|
| [Verify and package Veyra](https://github.com/MoonshineBucket/veyra-bank/actions/workflows/verify.yml) | `veyra-demo-…` с архивом `veyra-demo.tar.gz` для запуска сервера и сайта |
| [Android demo APK](https://github.com/MoonshineBucket/veyra-bank/actions/workflows/android.yml) | `veyra-android-…` с установочным файлом `veyra-demo.apk` и контрольной суммой |

## Запуск сервера

Сначала распакуйте ZIP с сервером. В каталоге с `veyra-demo.tar.gz` выполните команды ниже. Понадобятся Docker с Compose v2 и свободные порты 5432 и 8090. В контейнерах запустятся PostgreSQL 17 и готовый JAR для Java 25.

```bash
mkdir veyra-demo
tar -xzf veyra-demo.tar.gz -C veyra-demo
cd veyra-demo
docker compose --profile demo up -d --wait
curl -fsS --retry 60 --retry-delay 1 --retry-all-errors --connect-timeout 2 --max-time 5 http://127.0.0.1:8090/api/v1/demo/statement
```

Дождитесь ответа с демонстрационной выпиской. Используйте вымышленные данные. Сервер нужен и сайту, и мобильному приложению. Для демонстрации на телефоне можно сразу перейти к [установке APK](#установка-android-apk).

## Веб-кабинет

Установите Node.js 24 и pnpm 11.25.0. Из каталога `veyra-demo` запустите сайт на свободном порту 3000.

```bash
pnpm --filter @veyra/web... install --frozen-lockfile
pnpm --filter @veyra/web exec next start --hostname 127.0.0.1 --port 3000
```

Откройте [локальную демоверсию](http://127.0.0.1:3000). Чтобы использовать один кошелёк на сайте и телефоне, создайте демопрофиль с логином и войдите в него на обоих устройствах. Каждый гостевой вход создаёт отдельный кошелёк.

## Установка Android APK

Сборка поддерживает телефоны ARM64 и эмуляторы x86_64. JavaScript включён в APK.

**Через интернет.** Если сайт уже доступен по HTTPS, при запуске [Android demo APK](https://github.com/MoonshineBucket/veyra-bank/actions/workflows/android.yml) укажите в поле `server` основной домен без `https://` и пути. Процесс добавит к нему `/mobile/api/v1` и проверит API перед сборкой. В разделе **Artifacts** скачайте `veyra-android-online-…`, распакуйте ZIP и проверьте контрольную сумму APK. Установите `veyra-demo.apk` на телефоне и нажмите **Открыть демо**. Для этого варианта нужен только доступ в интернет. Адрес сервера сохраняется в APK при сборке, поэтому для перехода со старого IP на домен нужна новая сборка.

**Через USB.** Если поле `server` оставили пустым, приложение обращается к серверу на компьютере по адресу `http://127.0.0.1:8090/api/v1`.

1. На компьютере с запущенным сервером установите [Android SDK Platform Tools](https://developer.android.com/tools/releases/platform-tools). Добавьте каталог с `adb` в PATH.
2. На телефоне включите отладку по USB в параметрах разработчика. Подключите телефон кабелем с передачей данных. Разрешите отладку только для доверенного компьютера.
3. Распакуйте ZIP с APK. В новом терминале из каталога с APK проверьте контрольную сумму (`sha256sum -c veyra-demo.apk.sha256` в Linux или `shasum -a 256 -c veyra-demo.apk.sha256` в macOS).
4. Проверьте, что `adb devices` показывает одно устройство со статусом `device`. Установите приложение и направьте подключения с порта телефона на порт сервера.

```bash
adb devices
adb install veyra-demo.apk
adb reverse tcp:8090 tcp:8090
```

Откройте **Veyra → Открыть демо**. На основном счёте должно быть 80 419,50 ₽. Перейдите в **Платежи** и найдите **По телефону и СБП**. Держите телефон подключённым во время работы. После повторного подключения выполните команду `adb reverse` ещё раз. Открывать сервер для локальной сети не требуется.

Для каждой сборки создаётся временный ключ подписи. При ошибке `INSTALL_FAILED_UPDATE_INCOMPATIBLE` сохраните доступ к своему демопрофилю, затем удалите старую демоверсию через настройки телефона и установите новую. Удаление приложения стирает локальные настройки и доступ к гостевой сессии.

## Завершение работы

Снимите перенаправление командой `adb reverse --remove tcp:8090` и отключите отладку по USB. Для остановки сайта нажмите Ctrl+C. Из каталога `veyra-demo` выполните `docker compose --profile demo down`. Данные PostgreSQL сохранятся в томе Compose.

## Сборка APK из исходников

В `mobile/dist` демоархива находятся бандлы Expo для Android и iOS. Для собственного APK используйте чистую копию репозитория. Понадобятся Linux, Node.js 24, pnpm 11.25.0, JDK 17 для Gradle и Android SDK с Build Tools, NDK и переменной `ANDROID_HOME`. Примите лицензии SDK. В корне проекта выполните команды ниже.

```bash
pnpm install --frozen-lockfile
bash scripts/build-apk.sh
```

Готовые APK и SHA-256 появятся в `dist`. Чтобы подключаться к собственному серверу без USB, задайте перед сборкой переменную `EXPO_PUBLIC_API_URL` с полным HTTPS-адресом API, включая `/api/v1`. Ключей и паролей в этом адресе быть не должно.
