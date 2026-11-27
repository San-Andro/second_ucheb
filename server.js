const express = require("express");
const path = require("path");
const { db, hashPassword } = require("./db");
const {
    verifyPassword,
    setSessionCookie,
    clearSessionCookie,
    attachUser,
    requireAuth,
    requireAdmin
} = require("./auth");

const app = express();
const PORT = process.env.PORT || 3000;

const ALLOWED_STATUSES = [
    "Новая",
    "В работе",
    "Ожидает запчасти",
    "Готова",
    "Выдана",
    "Отменена"
];

app.use(express.json());
app.use(attachUser);
app.use(express.static(path.join(__dirname, "public")));

app.get("/about", (req, res) => {
    res.send("АвтоСервис — информационная система для приема и обработки заявок на ремонт автомобилей.");
});

app.get("/contacts", (req, res) => {
    res.send("Телефон: +7 (800) 555-35-35");
});

// ==================== АУТЕНТИФИКАЦИЯ ====================

app.get("/api/auth/me", (req, res) => {
    res.json({ user: req.user || null });
});

app.post("/api/auth/register", (req, res) => {
    const login = String(req.body.login || "").trim();
    const password = String(req.body.password || "");
    const phone_number = String(req.body.phone_number || "").trim();
    const email = String(req.body.email || "").trim();

    if (login.length < 3) {
        return res.status(400).json({ error: "Логин должен содержать минимум 3 символа" });
    }
    if (password.length < 4) {
        return res.status(400).json({ error: "Пароль должен содержать минимум 4 символа" });
    }
    if (!phone_number) {
        return res.status(400).json({ error: "Укажите номер телефона" });
    }

    const existing = db.prepare("SELECT id FROM users WHERE login = ?").get(login);
    if (existing) {
        return res.status(409).json({ error: "Пользователь с таким логином уже существует" });
    }

    const passwordHash = hashPassword(password);
    const result = db
        .prepare("INSERT INTO users (login, password, phone_number, email, role) VALUES (?, ?, ?, ?, 'client')")
        .run(login, passwordHash, phone_number, email);

    const user = db
        .prepare("SELECT id, login, phone_number, email, role FROM users WHERE id = ?")
        .get(result.lastInsertRowid);

    setSessionCookie(res, user.id);
    res.status(201).json({ user });
});

app.post("/api/auth/login", (req, res) => {
    const login = String(req.body.login || "").trim();
    const password = String(req.body.password || "");

    if (!login || !password) {
        return res.status(400).json({ error: "Введите логин и пароль" });
    }

    const userRecord = db.prepare("SELECT * FROM users WHERE login = ?").get(login);
    if (!userRecord || !verifyPassword(password, userRecord.password)) {
        return res.status(401).json({ error: "Неверный логин или пароль" });
    }

    setSessionCookie(res, userRecord.id);
    res.json({
        user: {
            id: userRecord.id,
            login: userRecord.login,
            phone_number: userRecord.phone_number,
            email: userRecord.email,
            role: userRecord.role
        }
    });
});

app.post("/api/auth/logout", (req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
});

// ==================== УСЛУГИ ====================

app.get("/api/services", (req, res) => {
    const services = db.prepare("SELECT id, title, description, price FROM services ORDER BY id ASC").all();
    res.json(services);
});

app.post("/api/services", requireAdmin, (req, res) => {
    const title = String(req.body.title || "").trim();
    const description = String(req.body.description || "").trim();
    const price = Number(req.body.price);

    if (!title) {
        return res.status(400).json({ error: "Укажите название услуги" });
    }
    if (!Number.isFinite(price) || price < 0) {
        return res.status(400).json({ error: "Укажите корректную цену" });
    }

    const result = db
        .prepare("INSERT INTO services (title, description, price) VALUES (?, ?, ?)")
        .run(title, description, price);

    const created = db
        .prepare("SELECT id, title, description, price FROM services WHERE id = ?")
        .get(result.lastInsertRowid);

    res.status(201).json(created);
});

app.put("/api/services/:id", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const title = String(req.body.title || "").trim();
    const description = String(req.body.description || "").trim();
    const price = Number(req.body.price);

    if (!title) {
        return res.status(400).json({ error: "Укажите название услуги" });
    }
    if (!Number.isFinite(price) || price < 0) {
        return res.status(400).json({ error: "Укажите корректную цену" });
    }

    const existing = db.prepare("SELECT id FROM services WHERE id = ?").get(id);
    if (!existing) {
        return res.status(404).json({ error: "Услуга не найдена" });
    }

    db.prepare("UPDATE services SET title = ?, description = ?, price = ? WHERE id = ?").run(
        title,
        description,
        price,
        id
    );

    const updated = db
        .prepare("SELECT id, title, description, price FROM services WHERE id = ?")
        .get(id);

    res.json(updated);
});

app.delete("/api/services/:id", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare("SELECT id FROM services WHERE id = ?").get(id);
    if (!existing) {
        return res.status(404).json({ error: "Услуга не найдена" });
    }

    const usedInOrders = db.prepare("SELECT COUNT(*) AS cnt FROM orders WHERE service_id = ?").get(id).cnt;
    if (usedInOrders > 0) {
        return res.status(409).json({
            error: "Нельзя удалить услугу, на которую уже оформлены заявки"
        });
    }

    db.prepare("DELETE FROM services WHERE id = ?").run(id);
    res.json({ ok: true });
});

// ==================== АВТОМОБИЛИ КЛИЕНТА ====================

app.get("/api/cars", requireAuth, (req, res) => {
    const cars = db
        .prepare("SELECT id, user_id, brand, model, year, vin FROM cars WHERE user_id = ? ORDER BY id DESC")
        .all(req.user.id);
    res.json(cars);
});

app.post("/api/cars", requireAuth, (req, res) => {
    const brand = String(req.body.brand || "").trim();
    const model = String(req.body.model || "").trim();
    const year = Number(req.body.year);
    const vin = String(req.body.vin || "").trim().toUpperCase();

    if (!brand || !model) {
        return res.status(400).json({ error: "Укажите марку и модель автомобиля" });
    }
    const maxYear = new Date().getFullYear() + 1;
    if (!Number.isInteger(year) || year < 1900 || year > maxYear) {
        return res.status(400).json({ error: `Укажите корректный год выпуска (1900–${maxYear})` });
    }
    if (vin.length < 5) {
        return res.status(400).json({ error: "Укажите корректный VIN-номер (минимум 5 символов)" });
    }

    const result = db
        .prepare("INSERT INTO cars (user_id, brand, model, year, vin) VALUES (?, ?, ?, ?, ?)")
        .run(req.user.id, brand, model, year, vin);

    const created = db
        .prepare("SELECT id, user_id, brand, model, year, vin FROM cars WHERE id = ?")
        .get(result.lastInsertRowid);

    res.status(201).json(created);
});

app.delete("/api/cars/:id", requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const car = db.prepare("SELECT id, user_id FROM cars WHERE id = ?").get(id);
    if (!car) {
        return res.status(404).json({ error: "Автомобиль не найден" });
    }
    if (car.user_id !== req.user.id && req.user.role !== "admin") {
        return res.status(403).json({ error: "Нет прав для удаления этого автомобиля" });
    }

    const usedInOrders = db.prepare("SELECT COUNT(*) AS cnt FROM orders WHERE car_id = ?").get(id).cnt;
    if (usedInOrders > 0) {
        return res.status(409).json({
            error: "Нельзя удалить автомобиль, по которому есть заявки"
        });
    }

    db.prepare("DELETE FROM cars WHERE id = ?").run(id);
    res.json({ ok: true });
});

// ==================== ЗАЯВКИ НА РЕМОНТ ====================

app.get("/api/orders", requireAuth, (req, res) => {
    const orders = db
        .prepare(`
            SELECT
                o.id,
                o.user_id,
                o.car_id,
                o.service_id,
                o.description,
                o.status,
                o.created_at,
                c.brand AS car_brand,
                c.model AS car_model,
                c.year AS car_year,
                c.vin AS car_vin,
                s.title AS service_title,
                s.price AS service_price
            FROM orders o
            JOIN cars c ON c.id = o.car_id
            JOIN services s ON s.id = o.service_id
            WHERE o.user_id = ?
            ORDER BY o.id DESC
        `)
        .all(req.user.id);

    res.json(orders);
});

app.post("/api/orders", requireAuth, (req, res) => {
    const car_id = Number(req.body.car_id);
    const service_id = Number(req.body.service_id);
    const description = String(req.body.description || "").trim();

    if (!Number.isInteger(car_id) || !Number.isInteger(service_id)) {
        return res.status(400).json({ error: "Выберите автомобиль и услугу" });
    }

    const car = db
        .prepare("SELECT id, user_id FROM cars WHERE id = ? AND user_id = ?")
        .get(car_id, req.user.id);
    if (!car) {
        return res.status(404).json({ error: "Выбранный автомобиль не найден" });
    }

    const service = db.prepare("SELECT id FROM services WHERE id = ?").get(service_id);
    if (!service) {
        return res.status(404).json({ error: "Выбранная услуга не найдена" });
    }

    const result = db
        .prepare("INSERT INTO orders (user_id, car_id, service_id, description, status) VALUES (?, ?, ?, ?, 'Новая')")
        .run(req.user.id, car_id, service_id, description);

    const created = db
        .prepare(`
            SELECT
                o.id,
                o.user_id,
                o.car_id,
                o.service_id,
                o.description,
                o.status,
                o.created_at,
                c.brand AS car_brand,
                c.model AS car_model,
                c.year AS car_year,
                c.vin AS car_vin,
                s.title AS service_title,
                s.price AS service_price
            FROM orders o
            JOIN cars c ON c.id = o.car_id
            JOIN services s ON s.id = o.service_id
            WHERE o.id = ?
        `)
        .get(result.lastInsertRowid);

    res.status(201).json(created);
});

// ==================== АДМИНИСТРИРОВАНИЕ ЗАЯВОК ====================

app.get("/api/admin/orders", requireAdmin, (req, res) => {
    const orders = db
        .prepare(`
            SELECT
                o.id,
                o.user_id,
                o.car_id,
                o.service_id,
                o.description,
                o.status,
                o.created_at,
                u.login AS user_login,
                u.phone_number AS user_phone,
                u.email AS user_email,
                c.brand AS car_brand,
                c.model AS car_model,
                c.year AS car_year,
                c.vin AS car_vin,
                s.title AS service_title,
                s.price AS service_price
            FROM orders o
            JOIN users u ON u.id = o.user_id
            JOIN cars c ON c.id = o.car_id
            JOIN services s ON s.id = o.service_id
            ORDER BY o.id DESC
        `)
        .all();

    res.json(orders);
});

app.patch("/api/admin/orders/:id/status", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const status = String(req.body.status || "").trim();

    if (!ALLOWED_STATUSES.includes(status)) {
        return res.status(400).json({ error: "Недопустимый статус заявки" });
    }

    const existing = db.prepare("SELECT id FROM orders WHERE id = ?").get(id);
    if (!existing) {
        return res.status(404).json({ error: "Заявка не найдена" });
    }

    db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(status, id);
    const updated = db.prepare("SELECT id, status FROM orders WHERE id = ?").get(id);
    res.json(updated);
});

app.listen(PORT, () => {
    console.log(`Сервер работает: http://localhost:${PORT}`);
});
