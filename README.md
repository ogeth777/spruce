# ЁЛКА 🎄 — агент на Fly.io Sprite для Hackmas 2026

Персональный агент, который живёт на **Sprite**, просыпается по запросу и
собирает сводку по GitHub-репозиторию через **Sprites-коннектор**.

Ключевая идея Hackmas: **ключ к внешнему сервису не попадает в Sprite.**
Креденшл хранится в организации Fly.io, а агент ходит в gateway:

```
http://sprite.internal/v1/gateway/<provider>/<connection_id>/<path-to-api>
```

В запросе нет заголовка `Authorization` — gateway сам подставляет токен.

## Что делает агент

- `GET /` — новогодняя страница управления
- `GET /health` — жив ли процесс
- `GET /api/status` — настроен ли коннектор и какой репозиторий смотрим
- `POST /api/digest` — собрать сводку (открытые issue, PR, последние коммиты)
  и записать Markdown в `DIGEST_PATH`
- `POST /api/digest/preview` — собрать сводку на лету для любых owner/repo,
  файл не трогать
- `GET /api/digest` — отдать последнюю собранную сводку из файла

CLI-вариант для расписаний Sprite:

```bash
node src/cli.js digest
```

## Стек

- Node.js ≥ 20, **ноль зависимостей** — только стандартная библиотека.
  Поэтому `npm install` не нужен, а Docker-образ собирается за секунды.
- `Dockerfile` слушает `0.0.0.0:$PORT` (по умолчанию 8080) — это требование
  и Fly Machines, и Sprites.

## Быстрый старт

### Вариант A — через дашборд Fly.io «Launch from GitHub» (Machines)

1. Создай репозиторий на GitHub, например **`yolka`**, и залей туда файлы
   из этой папки (см. раздел «Как залить на GitHub» ниже).
2. В дашборде Fly.io: организация **`oliverceo`** → **Launch** →
   **Launch from GitHub** → выбери этот репозиторий.
3. Fly подхватит `Dockerfile`, создаст приложение в org `oliverceo`.
   Если имя приложения `yolka-agent` занято — смени его в `fly.toml`.
4. Задай секреты/переменные окружения (не в `fly.toml`, а через
   `fly secrets set` или дашборд):
   `CONNECTOR_PROVIDER`, `CONNECTOR_ID`, `GITHUB_OWNER`, `GITHUB_REPO`.

> На Free-плане: максимум 3 Machines, машина останавливается через ~5 минут
> простоя — для агента это нормально.

### Вариант B — на Sprite (основной путь для Hackmas)

Требования Hackmas: агент на Sprite + минимум один Sprites-коннектор.

```bash
export PATH="$HOME/.fly/bin:$PATH"
fly auth login

# 1. Создать Sprite и зайти в него
fly sprites create yolka
fly sprites use yolka

# 2. Скопировать код (из локальной папки yolka/)
fly sprites exec -- mkdir -p /home/sprite/yolka
#    ... залей файлы любым способом, e.g. scp/ssh внутрь Sprite

# 3. HTTP-сервис внутри Sprite
sprite-env services create yolka --http-port 8080 --command "node /home/sprite/yolka/src/server.js"

# 4. (Опционально) публичный URL у Sprite
fly sprites config update --url-auth public
```

### Настройка коннектора (обязательно для обеих веток)

1. В дашборде Fly.io открой свою организацию → **Connectors** →
   **Add connection** → выбери провайдер (например **GitHub**, вход через OAuth).
2. Скопируй **ID соединения** (`conn_...`).
3. Выдай Sprite доступ к этому соединению (deny-by-default: без выдачи
   gateway вернёт 401/403).
4. Пропиши в окружение агента:

```
CONNECTOR_PROVIDER=github
CONNECTOR_ID=conn_xxxxxxxxxxxx
GITHUB_OWNER=ogeth777
GITHUB_REPO=DOMACATCHER
DIGEST_PATH=/home/sprite/yolka/digest.md
```

Шаблон — в `.env.example`. Секреты клади через `fly secrets set`, никогда
в `fly.toml` и не в код.

## Как залить на GitHub

**Способ 1 — через веб (без git на своей машине):**
скачай из этой папки все файлы (`package.json`, `Dockerfile`, `.dockerignore`,
`.gitignore`, `.env.example`, `fly.toml`, `LICENSE`, `README.md`, `src/*.js`),
создай на github.com репозиторий `yolka` и перетащи файлы в окно
«uploading an existing file». Папку `src` нужно создать в репозитории кнопкой
«Create new file» → `src/server.js` и т.д., либо загрузить файлы внутрь папки.

**Способ 2 — через git:**

```bash
git init
git add .
git commit -m "yolka: Hackmas agent on Fly.io Sprite + GitHub connector"
git branch -M main
git remote add origin https://github.com/ogeth777/yolka.git
git push -u origin main
```

## Проверка локально

```bash
node src/server.js          # http://127.0.0.1:8080
curl localhost:8080/health  # {"ok": true, ...}
curl localhost:8080/api/status
```

Без `CONNECTOR_ID` сводка честно вернёт ошибку
«Коннектор не настроен» — это ожидаемо: без выданного доступа gateway
не пустит.

## Структура

```
src/
  connector.js   # вызов gateway Sprites (Sprites 2 и 1, без Authorization)
  github.js      # сводка по репозиторию через GitHub REST API
  cli.js         # node src/cli.js digest — для cron/automation в Sprite
  server.js      # HTTP: /, /health, /api/status, /api/digest(+preview)
Dockerfile
fly.toml         # вариант для Fly Machines (org oliverceo)
.env.example
```

## Демо для подачи на Hackmas

1. Подними агент (Sprite или Machines).
2. Открой `/`, нажми «🎁 Собрать».
3. Покажи Markdown-сводку по репозиторию и блок «Состояние»,
   где видно провайдера и ID коннектора.
4. Запиши короткий скринкаст/скриншоты и приложи к заявке вместе с ссылкой
   на этот репозиторий.

Дедлайн Hackmas 2026 — до полуночи PST 1 января 2027; призы: $2500 / $1500 /
$1000 + партнёрские номинации.

## Лицензия

MIT — см. `LICENSE`.
