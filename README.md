# Информационная система «АвтоСервис СТО»

Веб-приложение для приема и обработки заявок на ремонт автомобилей.

## Стек технологий
- **Backend:** Node.js + Express (`server.js`, `auth.js`)
- **База данных:** SQLite (`better-sqlite3`, файл БД `СТО_DB`)
- **Frontend:** HTML, CSS, JavaScript (`public/index.html`, `public/styles.css`, `public/app.js`)

## Установка и запуск
```bash
npm install
npm start
```
После запуска откройте в браузере: `http://localhost:3000`

При первом запуске автоматически создается файл базы данных `СТО_DB`, таблицы (`users`, `cars`, `services`, `orders`), базовый прайс-лист из 8 услуг и тестовые учетные записи:
- **Клиент:** логин `client`, пароль `client123`
- **Администратор:** логин `admin`, пароль `admin123`

## Просмотр базы данных в DBeaver
1. Откройте **DBeaver** → **Новая база данных (New Database Connection)**.
2. Выберите драйвер **SQLite**.
3. В поле **Path** укажите путь к файлу `СТО_DB` в корне проекта.
4. Нажмите **Готово (Finish)** — будут видны таблицы `users`, `cars`, `services`, `orders`.
