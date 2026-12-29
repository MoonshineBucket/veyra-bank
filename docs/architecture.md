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
    demo --> products[products · выпуск карт, сбережения и бонусы]
    products --> auth
    products --> account
    products --> card
    products --> ledger
    demo --> transfer
    demo --> notifications[notifications · центр уведомлений и push]
    notifications --> live
    demo --> live[live · уведомления WebSocket]
    transfer --> live
    products --> live
    transfer --> account[account · счета и владельцы]
    transfer --> card[card · состояние карты]
    transfer --> ledger[ledger · проводки и выписки]
```

Стрелки между модулями показывают зависимости кода. Модуль `auth` публикует событие `CustomerCreated`. Обработчик из `demo` создаёт два рублёвых счёта, счета в USD и EUR, четыре виртуальные карты и начальные проводки синхронно, в транзакции регистрации. Для перехода на существующий профиль требуется логин и пароль.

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
    CUSTOMER ||--o{ SAVINGS_PLAN : manages
    BANK_ACCOUNT ||--o| SAVINGS_PLAN : reserves
    CUSTOMER ||--o{ PRODUCT_REQUEST : submits
    CUSTOMER ||--o{ TRANSFER_TEMPLATE : saves
    CUSTOMER ||--o{ INSTALLMENT_LOAN : borrows
    CUSTOMER ||--o{ CATEGORY_BUDGET : limits
    CUSTOMER ||--o{ PARTNER_BOOST : activates
    INSTALLMENT_LOAN {
        uuid id PK
        uuid owner_id FK
        date opened
        numeric principal
        int months
        int annual_rate
        int paid
    }
    CATEGORY_BUDGET {
        uuid owner_id PK,FK
        date month_start PK
        varchar category PK
        numeric amount
    }
    PARTNER_BOOST {
        uuid owner_id PK,FK
        date month_start PK
        varchar category
    }
    CUSTOMER ||--o{ CASHBACK_CHOICE : selects
    CUSTOMER ||--o{ SCHEDULED_TRANSFER : schedules
    BANK_ACCOUNT ||--o{ SCHEDULED_TRANSFER : funds
    CASHBACK_CHOICE {
        uuid owner_id PK,FK
        date month_start PK
        varchar category PK
    }
    SCHEDULED_TRANSFER {
        uuid id PK
        uuid owner_id FK
        uuid account_id FK
        uuid destination_id FK
        varchar username FK
        numeric amount
        timestamptz first_due
        timestamptz next_due
        varchar frequency
        varchar status
        varchar failure
    }
    CUSTOMER ||--o{ WALLET_NOTICE : receives
    LOGIN_SESSION ||--o| PUSH_DEVICE : subscribes
    TRANSFER_TEMPLATE {
        uuid id PK
        uuid owner_id FK
        varchar title
        varchar kind
        uuid account_id FK
        uuid destination_id FK
        varchar username FK
        numeric amount
        timestamptz created_at
    }
    WALLET_NOTICE {
        uuid id PK
        uuid owner_id FK
        varchar title
        numeric amount
        varchar currency
        timestamptz created_at
        boolean seen
    }
    PUSH_DEVICE {
        uuid session_id PK,FK
        varchar endpoint UK
    }
    CUSTOMER {
        uuid id PK
        varchar username UK
        text password_hash
        varchar display_name
        varchar avatar
        boolean private_mode
        timestamptz created_at
    }
    LOGIN_SESSION {
        bytea token_hash PK
        uuid session_id UK
        uuid customer_id FK
        timestamptz expires_at
    }
    BANK_ACCOUNT {
        uuid id PK
        uuid owner_id FK
        varchar name
        varchar kind
        varchar currency
        timestamptz opened_at
    }
    PAYMENT_CARD {
        uuid id PK
        uuid account_id FK
        varchar last_four
        boolean frozen
        varchar design
        numeric daily_limit
        numeric credit_limit
        timestamptz grace_until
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
        uuid exchange_debit FK
        boolean is_purchase
        numeric bonus_delta
        smallint cashback_rate
    }
    SAVINGS_PLAN {
        uuid id PK,FK
        uuid owner_id FK
        varchar title
        numeric target
        timestamptz opened_at
        timestamptz maturity
        timestamptz closed_at
    }
    PRODUCT_REQUEST {
        uuid customer_id PK,FK
        uuid request_key PK
        jsonb payload
        uuid result_id
    }
```

У гостя нет пароля и логина. У публичного примера выписки и технических счетов нет владельца. С карточкой связаны четыре демонстрационные цифры. Они не используются для перевода или аутентификации.

### Как проводится перевод

1. Сервер определяет владельца по сессии и проверяет формат суммы и получателя. В демо доступны суммы от 0,01 до 1 000 000,00 в валюте списания.
2. [TransferService](../backend/src/main/java/com/veyra/bank/transfer/TransferService.java) сериализует запросы клиента блокировкой строки владельца. Для повторного ключа проверяется совпадение проводки. Совпадающий запрос возвращает прежний идентификатор. Повтор с изменённой суммой возвращает `409 key_reused`.
3. Обе строки счетов блокируются в порядке UUID. Проверяются остаток и, для покупки, статус карты и сумма покупок с начала суток по UTC. Тестовое пополнение использует специальный счёт финансирования.
4. Одна строка в `ledger_transfer` задаёт две стороны операции. Проверки PostgreSQL исключают нулевую и отрицательную сумму, совпадение счетов и несовместимые валюты. Суммы хранятся как `numeric(19,2)` и обрабатываются через `BigDecimal`.
5. Для выписки [PostgresLedger](../backend/src/main/java/com/veyra/bank/ledger/internal/PostgresLedger.java) меняет знак суммы для отправителя и вычисляет баланс до ограничения выдачи. Кошелёк читает все счета в одной транзакции `REPEATABLE READ`.

[Миграция V4](../backend/src/main/resources/db/migration/V4__wallet_products.sql) открывает прежним клиентам пустые счета в USD и EUR. Обмен объединяет две проводки в одной транзакции. Каждая проходит через технический счёт в своей валюте. Поле `exchange_debit` связывает зачисление со списанием. Сумма зачисления равна исходной сумме, умноженной на курс исходной валюты и разделённой на курс получаемой валюты. Сервер округляет результат вниз до сотых и отклоняет нулевое зачисление. [Курсы](../backend/src/main/java/com/veyra/bank/ledger/Exchange.java) фиксированы и выражены в рублях за единицу валюты.

## HTTP API

Базовый адрес локального сервера — `http://localhost:8090/api/v1`. Запросы передают JSON. Защищённые маршруты требуют заголовка `Authorization: Bearer <token>`. Время операций указывается в UTC. Суммы передаются десятичными строками.

| Метод и путь | Доступ | Действие |
|---|---|---|
| `GET /demo/statement` | Публичный | Исходный пример с тремя операциями и балансом 82 239,50 ₽ |
| `POST /auth/demo` | Публичный | Новый гостевой кошелёк и токен |
| `POST /auth/register` | Публичный | Новый профиль по полям `username`, `password` и токен |
| `POST /auth/login` | Публичный | Вход по тому же формату |
| `POST /auth/logout` | Сессия | Отзыв текущего токена, ответ 204 |
| `GET /wallet` | Сессия | Профиль, счета, карты, суммы, история, потраченная за день сумма, курсы, бонусы, цели и вклады, шаблоны, уведомления, настройки, агрегаты расходов, программа кешбэка и запланированные переводы, активный кредит и начисления по дням |
| `PUT /budgets` | Владелец | Месячное ограничение по категории. Поля `month`, `category`, `amount`. Значение `null` снимает ограничение |
| `PUT /cashback/partner` | Владелец | Подключение акции по полям `month` и `category` |
| `POST /products/quote` | Сессия | Расчёт платежей по сумме `amount` и сроку `months` без открытия кредита |
| `PUT /cashback` | Владелец | Замена набора повышенных категорий на текущий месяц |
| `GET /accounts/{accountId}/statement` | Владелец | Полная выписка по счёту в PDF |
| `GET /accounts/{accountId}/receipts/{receipt}` | Владелец | PDF-чек операции с указанным UUID на этом счёте |
| `POST /schedules` | Владелец | Новый запланированный перевод с заголовком `Idempotency-Key` в формате UUID |
| `DELETE /schedules/{id}` | Владелец | Отмена активного перевода по расписанию |
| `PUT /profile` | Сессия | Поля `displayName` от 1 до 32 символов, `avatar` из четырёх вариантов дизайна и `privateMode` |
| `PUT /templates/{id}` | Владелец | Создание и редактирование шаблона по UUID |
| `DELETE /templates/{id}` | Владелец | Удаление шаблона |
| `PUT /notifications/read` | Владелец | Отметка о прочтении по массиву `ids` из 1–50 UUID |
| `PUT /notifications/device` | Сессия | Поле `endpoint` с URL браузерной подписки или Expo Push Token |
| `DELETE /notifications/device` | Сессия | Отключение push для действующей сессии |
| `PUT /accounts/{accountId}/card` | Владелец | Установка `{"frozen": true}` или `{"frozen": false}` |
| `PUT /accounts/{accountId}/limit` | Владелец | Лимит для покупок в валюте карты, например `{"amount":"250.00"}`. Ноль запрещает покупки, `"NONE"` снимает лимит |
| `POST /products` | Владелец | Команда с отдельным ключом `Idempotency-Key` в формате UUID |
| `POST /live-ticket` | Сессия | Одноразовый билет для подключения к WebSocket |
| `POST /transfers` | Владелец | Одна операция с заголовком `Idempotency-Key` в формате UUID |

Для логина допускаются 3–24 латинские буквы, цифры и подчёркивания. Первый символ — буква. Регистр не учитывается. Пароль должен содержать не менее 8 символов и занимать до 72 байт UTF-8. Используется BCrypt. В БД хранится только хеш случайного токена. Срок сессии составляет 12 часов. Сайт хранит токен в HttpOnly-cookie с SameSite=Strict, прокси подставляет его в заголовок при обращении к Spring. Expo сохраняет токен в SecureStore. При включённой локальной блокировке мобильный клиент запрашивает PIN или системную биометрию до восстановления сессии. SecureStore хранит хеш PIN с солью и счётчик попыток. Биометрические данные обрабатывает ОС. Срок серверной сессии остаётся прежним.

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
| `OWN` | `destinationId` | Зачисление на другой свой счёт в той же валюте |
| `EXCHANGE` | `destinationId` | Обмен между своими счетами в разных валютах |
| `USER` | `username` | Зачисление рублей на основной счёт другого зарегистрированного клиента |
| `TOP_UP` | Нет | Тестовое зачисление на выбранный счёт |
| `PURCHASE` | Необязательные `category` и `expectedRate` | Тестовая оплата картой выбранного счёта с начислением баллов |

Успешный ответ содержит `id` операции. Среди ошибок встречаются `400 invalid_amount`, `403 login_required`, `404 recipient_not_found`, `409 insufficient_funds`, `409 limit_exceeded` и `409 card_frozen`. При истечении сессии сервер отвечает 401.

### Кешбэк по месяцам

Программа `cashback` из `GET /wallet` содержит месяц `month` в формате `YYYY-MM`, ставку `base`, лимит `maximum` и массив `offers`. Клиент показывает для каждой категории магазин, ставку и отметку о выборе. [Миграция V6](../backend/src/main/resources/db/migration/V6__cashback_and_schedules.sql) сохраняет выбор отдельно для каждого профиля и месяца. В начале нового месяца действует базовая ставка. Сервер определяет месяц по UTC в транзакции PostgreSQL.

| Код | Место покупки | Категория | Ставка при выборе |
|---|---|---|---|
| `GROCERIES` | Супермаркет | Продукты | 5% |
| `CAFE` | Кофейня | Кафе и рестораны | 7% |
| `TRANSPORT` | Такси | Транспорт | 5% |
| `ENTERTAINMENT` | Кинотеатр | Развлечения | 10% |
| `HEALTH` | Аптека | Здоровье | 5% |
| `SHOPPING` | Магазин одежды | Покупки | 3% |

Для сессии из предыдущего раздела выберем две категории и оплатим покупку в кофейне.

```bash
choice=$(echo "$wallet" | jq -c '{month:.cashback.month,categories:["CAFE","GROCERIES"]}')
curl -fsS -X PUT -H "Authorization: Bearer $token" -H "Content-Type: application/json" -d "$choice" "$api/cashback"
purchase=$(echo "$wallet" | jq -c '{kind:"PURCHASE",accountId:.accounts[0].account.id,amount:"120.49",category:"CAFE",expectedRate:7}')
key=$(node -p 'crypto.randomUUID()')
curl -fsS -H "Authorization: Bearer $token" -H "Idempotency-Key: $key" -H "Content-Type: application/json" -d "$purchase" "$api/transfers"
```

`PUT /cashback` принимает от нуля до трёх различных категорий. Пустой массив снимает повышенные ставки категорий. Активированная акция партнёра сохраняется. Выбор и оплата блокируют одну строку клиента. Если месяц устарел или ставка при оплате отличается от `expectedRate`, сервер отвечает `409 cashback_changed`. Клиент обновляет расчёт и запрашивает повторное подтверждение оплаты.

Сервер рассчитывает количество баллов по рублёвому эквиваленту и округляет вниз до сотых. Базовая ставка 1% действует без выбранной категории и активированной акции. Покупка из примера вернёт `cashback: "8.43"` и `rate: 7`. Эти поля в истории и чеке берутся из сохранённых `bonus_delta` и `cashback_rate`. Смена категорий и погашение баллов не меняют старые начисления. Повторный запрос с тем же ключом и операцией возвращает исходный результат. Для остальных видов операций оба поля равны `null`.

### Бюджеты, акции и начисления

[Миграция V7](../backend/src/main/resources/db/migration/V7__credit_and_spending.sql) добавляет месячные бюджеты, акции и кредитные продукты. Для каждой позиции `cashback.offers` поле `spent` содержит расходы с начала месяца по UTC, `budget` — ограничение в рублях или `null`. Учитываются покупки у демомагазинов со всех карт, включая начальную историю, по фиксированным курсам. Покупки без категории относятся к `SHOPPING`. Остальные переводы и погашение долга исключены.

Пример запроса `PUT /budgets` для декабря 2026 года

```json
{"month":"2026-12","category":"HEALTH","amount":"250.00"}
```

Сервер сверяет месяц с текущим. При превышении заданного бюджета оплата отклоняется с `409 budget_exceeded`. Расходы, проверка и проводка выполняются под блокировкой владельца в одной транзакции. При установке лимита ниже суммы уже сделанных покупок блокируются только новые расходы. В новом месяце лимиты нужно установить заново.

`cashback.partners` содержит три категории с наибольшими расходами. При равной сумме используется порядок категорий в каталоге. В `cashback.partner` хранится одна активированная категория. Повторный выбор того же партнёра идемпотентен, замена до конца месяца возвращает `409 partner_changed`. К ставке конкретного магазина добавляются `boost` процентных пунктов, в том числе при базовой ставке. На «Демо-магазин» акция не распространяется.

[Insights](../backend/src/main/java/com/veyra/bank/ledger/Insights.java) группирует положительные начисления по дню UTC и магазину за текущий и 11 предыдущих календарных месяцев. Поле `rewardsHistory` кошелька независимо от выдачи 20 последних операций. Оба клиента строят временные ряды и разбивку по категориям из общей функции `rewardStats`.

### QR и переводы по расписанию

Код Veyra содержит строку вида `veyra://pay/alex?amount=150.00`. Сумма необязательна. Клиент проверяет формат и открывает форму перевода `USER`. Операция требует обычного подтверждения.

`POST /schedules` принимает объект `order` формата `OWN` или `USER`, первый срок `firstDue` в ISO 8601 с часовым смещением и `frequency` из `ONCE`, `WEEKLY`, `MONTHLY`. Первый платёж должен быть в будущем в пределах двух лет. Доступно до 20 активных планов. Кошелёк показывает до 40 записей, активные идут первыми. Идентификатор совпадает с ключом запроса.

[Обработчик](../backend/src/main/java/com/veyra/bank/transfer/Schedules.java) каждые 30 секунд выбирает до 50 наступивших планов. Строка блокируется через `FOR UPDATE SKIP LOCKED`. Списание и изменение статуса или даты фиксируются одной транзакцией. Повторы рассчитываются по UTC с привязкой к исходному дню месяца. При отсутствии этого дня выбирается последний день месяца. После простоя выполняется один перевод, следующий срок переносится в будущее. При нехватке средств план получает статус `FAILED`, владелец видит уведомление.

### Шаблоны переводов

У одного профиля может быть до 20 шаблонов. Название должно быть уникальным без учёта регистра. Клиент генерирует постоянный UUID для `PUT /templates/{id}` и передаёт название и параметры будущего перевода.

```json
{
  "title": "На отпуск",
  "order": {
    "kind": "OWN",
    "accountId": "11111111-1111-4111-8111-111111111111",
    "destinationId": "22222222-2222-4222-8222-222222222222",
    "amount": "500.00"
  }
}
```

Вместо демонстрационных UUID нужны ID счетов из `GET /wallet`. Допустимы `OWN`, `USER` и `EXCHANGE`. Сервис проверяет владельца, валюты и адресата. Сохранение не создаёт проводку и не требует наличия суммы на счёте. При выборе шаблона интерфейс восстанавливает счёт списания и получателя. Клиент может изменить сумму. Для исполнения после подтверждения создаётся новый ключ идемпотентности и выполняется обычный `POST /transfers`.

### Аналитика

[Expenses](../backend/src/main/java/com/veyra/bank/ledger/Expenses.java) группирует списания по счёту, дню UTC и категории. Учитываются покупки у демомагазинов и исходящие переводы другим клиентам. Внутренние переводы, обмен и сбережения исключены. Для каждого счёта поле `expenses` содержит данные за сегодня и предыдущие 59 суток. Каждая строка содержит число дней до сегодняшнего дня `age`, категорию, сумму и количество операций. Пустые дни клиент заполняет нулями.

Общий TypeScript-клиент складывает суммы в минимальных единицах валюты. Для периода длиной N дней он сравнивает дни 0…N−1 с днями N…2N−1. Среднее считается по всем дням периода. Если в предыдущем периоде расходов не было, процент изменения не показывается.

### Карты, сбережения и бонусы

`POST /products` возвращает `{"id":"..."}`. При повторном запросе отправьте исходные тело и ключ. В таблице `product_request` для каждой пары клиента и ключа сохраняются команда и результат. В пределах этого маршрута повтор того же запроса возвращает прежний результат, а изменение команды с тем же ключом приводит к `409 key_reused`.

| Поле `action` | Дополнительные поля | Результат |
|---|---|---|
| `ISSUE` | `currency` из RUB, USD, EUR и `design` из IRIS, LAGOON, COBALT, SUNSET | ID нового счёта. У клиента может быть до 10 карт |
| `GOAL` | `title` до 40 символов и `amount` | ID пустой цели с указанной суммой |
| `SAVE` | `planId`, `amount` | Взнос с основного счёта в пределах остатка до цели |
| `DEPOSIT` | `amount` | ID вклада на 30 дней, деньги сразу списываются с основного счёта |
| `CLOSE` | `planId` | Возврат средств цели или вклада на основной счёт |
| `REDEEM` | Нет | Зачисление всех бонусов в рублях на основной счёт |
| `CREDIT` | Нет | Выпуск одной кредитной карты с лимитом 50 000 ₽. Возвращает ID счёта |
| `PAY_CARD` | `planId` кредитного счёта, `amount` | Частичное или полное погашение долга с основного счёта |
| `LOAN` | `amount` от 1 000 до 500 000 ₽, `months` из 3, 6, 12, 24 | Зачисление кредита на основной счёт. Возвращает ID договора |
| `PAY_LOAN` | `planId` договора, `installment` с номером следующего взноса от 1 | Оплата одного взноса с основного счёта |

Цели и вклады используют отдельные резервные счета в рублях. Одновременно доступно до восьми открытых целей и вкладов в сумме. При закрытии вклада через 720 часов или позже проценты равны сумме вклада × 0,12 × 30 / 365 с округлением до копеек. При досрочном закрытии возвращается только внесённая сумма. Бонусный баланс равен сумме `bonus_delta`. При зачислении баллов на основной счёт создаётся проводка с отрицательным `bonus_delta`. Курс обмена составляет 1 ₽ за балл.

### Лимит карты и график кредита

Кредитный счёт `CREDIT` создаётся с нулевым балансом. Баланс по проводкам отражает долг со знаком минус. Доступно для покупок `card.creditLimit + balance`. Обычные переводы, пополнение и обмен с участием кредитного счёта запрещены. К покупкам применяются заморозка, дневной лимит, бюджет и кешбэк. Первая покупка открывает льготный период на 1 320 часов. Новые покупки и частичные платежи не продлевают `card.graceUntil`. После истечения срока возникает `409 grace_expired`, а полное погашение сбрасывает срок. Сумма взноса ограничена остатком долга.

[Loans](../backend/src/main/java/com/veyra/bank/products/Loans.java) рассчитывает аннуитет под 18% годовых с месячной ставкой 1,5%. Пример тела предварительного расчёта — `{"amount":"120000.00","months":12}`. Ответ содержит `total`, `interest` и массив `schedule`. Суммы округляются до копеек методом `HALF_UP`. Последний взнос закрывает оставшийся основной долг и проценты. Даты считаются от дня выдачи по UTC с учётом длины месяца.

У профиля может быть один активный кредит. Каждый ручной платёж списывается через журнал проводок в одной транзакции с изменением счётчика `paid`. Если клиент уже оплатил этот взнос с другого устройства, новый запрос со старым номером вернёт `409 loan_changed`. После последнего платежа поле `loan` становится `null`. В демо нет автосписаний по кредиту, штрафов или перерасчёта процентов при досрочном внесении очередного платежа.

### Обновление обзора

1. Авторизованный клиент запрашивает билет и открывает `/wallet-live?ticket=...` по WS или WSS на том же сервере. Билет действует 20 секунд и погашается при подключении.
2. После фиксации транзакции Spring отправляет сообщение `wallet.changed` подписчикам затронутых профилей. Для перевода по логину это отправитель и получатель. Кадр содержит только имя события.
3. Клиент перечитывает `GET /wallet` с действующей сессией. При переподключении он запрашивает новый билет и снова загружает данные. Пока сокет недоступен, активный обзор проверяет данные каждые пять секунд. Билеты и подписки хранятся в памяти одного экземпляра API.

### Уведомления и доставка

[Миграция V5](../backend/src/main/resources/db/migration/V5__personal_wallet.sql) добавляет профилю настройки и создаёт таблицы шаблонов, уведомлений и подписок. Обработчик `Inbox` записывает сообщение из события `WalletChanged` в транзакции самой операции. Если транзакция откатится, сообщение также исчезнет. При повторном запросе с тем же ключом событие не публикуется. Внутренние изменения настроек, шаблонов и статуса прочтения лишь обновляют обзор.

После фиксации транзакции [PushDelivery](../backend/src/main/java/com/veyra/bank/notifications/PushDelivery.java) в отдельном виртуальном потоке запрашивает активные подписки. Подписка привязана к идентификатору одной сессии и удаляется каскадно при выходе. При повторной регистрации устройства доставка переключается на новую сессию. Просроченные сессии исключаются из выборки. Клиенты видят статус `push.enabled` и открытый ключ `push.publicKey`. Адреса подписок в ответ не входят.

Браузерный канал отправляет пустой Web Push с авторизацией VAPID. [Service worker](../web/public/notifications.js) показывает общее сообщение. Мобильный канал передаёт Expo общий текст и маршрут `inbox`. Отправитель использует фиксированный адрес Expo и ограниченный список HTTPS-адресов Web Push, перенаправления отключены. Недействительные подписки с ответами 404, 410 или DeviceNotRegistered удаляются. Ошибка доставки не меняет результат банковской операции. Очереди повторных доставок и фоновой обработки квитанций Expo в демо нет. [Настройка устройств](../README.md#системные-уведомления).

## Границы демо

Профили и проводки хранятся в тестовой БД и сохраняются после выхода. Очистка старых гостевых данных и ограничение частоты запросов пока не реализованы. Сервисы рассчитаны на локальный запуск или частный предпросмотр. Для публичного развёртывания потребуются отдельные настройки безопасности, лимиты регистрации и политика хранения данных.
