# Veyra Bank · Архитектура и API

## Модульный монолит

Верхний уровень пакета `com.veyra.bank` задаёт модули Spring Modulith. В `package-info.java` перечислены допустимые зависимости. [Архитектурный тест](../backend/src/test/java/com/veyra/bank/ModularityTest.java) проверяет границы и отсутствие циклов. Java records описывают данные контрактов. Lombok генерирует конструкторы для внедрения зависимостей и JPA.

```mermaid
flowchart LR
    web[Next.js] -->|Bearer| auth
    mobile[Expo] -->|Bearer| auth
    auth[auth · профили и сессии]
    demo[demo · кошелёк и тестовые данные] -->|CustomerCreated| auth
    transfer[transfer · выполнение операции] --> auth
    demo --> account
    demo --> card
    demo --> ledger
    transfer --> account[account · счета и владельцы]
    transfer --> card[card · состояние карты]
    transfer --> ledger[ledger · проводки и выписки]
```

Стрелки между модулями показывают зависимости кода. Модуль `auth` публикует событие `CustomerCreated`. Обработчик из `demo` создаёт два счёта, две виртуальные карты и начальные проводки синхронно, в транзакции регистрации. Для перехода на существующий профиль требуется логин и пароль.

## Данные

Схему PostgreSQL задают [миграции Flyway](../backend/src/main/resources/db/migration). Профиль `demo` подключает [демоданные](../backend/src/main/resources/db/demo) и интерактивные маршруты. В приложении нет режима работы с реальными средствами.

```mermaid
erDiagram
    CUSTOMER ||--o{ LOGIN_SESSION : opens
    CUSTOMER o|--o{ BANK_ACCOUNT : owns
    BANK_ACCOUNT ||--o| PAYMENT_CARD : funds
    BANK_ACCOUNT ||--o{ LEDGER_TRANSFER : source
    BANK_ACCOUNT ||--o{ LEDGER_TRANSFER : destination
    CUSTOMER o|--o{ LEDGER_TRANSFER : requests
    CUSTOMER {
        uuid id PK
        varchar username UK
        text password_hash
        varchar display_name
        timestamptz created_at
    }
    LOGIN_SESSION {
        bytea token_hash PK
        uuid customer_id FK
        timestamptz expires_at
    }
    BANK_ACCOUNT {
        uuid id PK
        uuid owner_id FK
        varchar name
        varchar kind
        varchar currency
    }
    PAYMENT_CARD {
        uuid id PK
        uuid account_id FK
        varchar last_four
        boolean frozen
    }
    LEDGER_TRANSFER {
        uuid id PK
        uuid source_id FK
        uuid destination_id FK
        varchar currency
        numeric amount
        varchar description
        timestamptz booked_at
        uuid requested_by FK
        uuid request_key
    }
```

У гостя нет пароля и логина. У публичного примера выписки и технических счетов нет владельца. С карточкой связаны четыре демонстрационные цифры. Они не используются для перевода или аутентификации.

### Как проводится перевод

1. Сервер определяет владельца по сессии и проверяет формат суммы и получателя. В демо доступны суммы от 0,01 до 1 000 000,00 ₽.
2. [TransferService](../backend/src/main/java/com/veyra/bank/transfer/TransferService.java) сериализует запросы клиента блокировкой строки владельца. Для повторного ключа проверяется совпадение проводки. Совпадающий запрос возвращает прежний идентификатор. Повтор с изменённой суммой возвращает `409 key_reused`.
3. Обе строки счетов блокируются в порядке UUID. Проверяются остаток и, для покупки, статус карты. Тестовое пополнение использует специальный счёт финансирования.
4. Одна строка в `ledger_transfer` задаёт две стороны операции. Проверки PostgreSQL исключают нулевую и отрицательную сумму, совпадение счетов и несовместимые валюты. Суммы хранятся как `numeric(19,2)` и обрабатываются через `BigDecimal`.
5. Для выписки [PostgresLedger](../backend/src/main/java/com/veyra/bank/ledger/internal/PostgresLedger.java) меняет знак суммы для отправителя и вычисляет баланс до ограничения выдачи. Кошелёк читает оба счёта в одной транзакции `REPEATABLE READ`.

## HTTP API

Базовый адрес локального сервера — `http://localhost:8090/api/v1`. Запросы передают JSON. Защищённые маршруты требуют заголовка `Authorization: Bearer <token>`. Время операций указывается в UTC. Суммы передаются десятичными строками.

| Метод и путь | Доступ | Действие |
|---|---|---|
| `GET /demo/statement` | Публичный | Исходный пример с тремя операциями и балансом 82 239,50 ₽ |
| `POST /auth/demo` | Публичный | Новый гостевой кошелёк и токен |
| `POST /auth/register` | Публичный | Новый профиль по полям `username`, `password` и токен |
| `POST /auth/login` | Публичный | Вход по тому же формату |
| `POST /auth/logout` | Сессия | Отзыв текущего токена, ответ 204 |
| `GET /wallet` | Сессия | Профиль, счета, карты, суммы и история |
| `PUT /accounts/{accountId}/card` | Владелец | Установка `{"frozen": true}` или `{"frozen": false}` |
| `POST /transfers` | Владелец | Одна операция с заголовком `Idempotency-Key` в формате UUID |

Для логина допускаются 3–24 латинские буквы, цифры и подчёркивания. Первый символ — буква. Регистр не учитывается. Пароль должен содержать не менее 8 символов и занимать до 72 байт UTF-8. Используется BCrypt. В БД хранится только хеш случайного токена. Срок сессии составляет 12 часов. Сайт хранит токен в HttpOnly-cookie с SameSite=Strict, прокси подставляет его в заголовок при обращении к Spring. Expo сохраняет токен в SecureStore.

### Пример перевода между своими счетами

Нужны curl, jq и Node.js. В случае сетевой ошибки повторите последний запрос с тем же ключом и телом.

```bash
api=http://localhost:8090/api/v1
token=$(curl -fsS -X POST "$api/auth/demo" | jq -r .token)
wallet=$(curl -fsS -H "Authorization: Bearer $token" "$api/wallet")
payload=$(echo "$wallet" | jq -c '{kind:"OWN",accountId:.accounts[0].account.id,destinationId:.accounts[1].account.id,amount:"500.00"}')
key=$(node -p 'crypto.randomUUID()')
curl -fsS -H "Authorization: Bearer $token" -H "Idempotency-Key: $key" \
  -H "Content-Type: application/json" -d "$payload" "$api/transfers"
```

| `kind` | Поля сверх `accountId` и `amount` | Результат |
|---|---|---|
| `OWN` | `destinationId` | Зачисление на другой свой счёт |
| `USER` | `username` | Зачисление на основной счёт другого зарегистрированного клиента |
| `TOP_UP` | Нет | Тестовое зачисление на выбранный счёт |
| `PURCHASE` | Нет | Тестовая оплата картой выбранного счёта |

Успешный ответ содержит `id` операции. Среди ошибок встречаются `400 invalid_amount`, `403 login_required`, `404 recipient_not_found`, `409 insufficient_funds` и `409 card_frozen`. При истечении сессии сервер отвечает 401.

## Границы демо

Профили и проводки хранятся в тестовой БД и сохраняются после выхода. Очистка старых гостевых данных и ограничение частоты запросов пока не реализованы. Сервисы рассчитаны на локальный запуск или частный предпросмотр. Для публичного развёртывания потребуются отдельные настройки безопасности, лимиты регистрации и политика хранения данных.
