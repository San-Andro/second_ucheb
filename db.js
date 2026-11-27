const path = require("path");
const crypto = require("crypto");
const Database = require("better-sqlite3");

const dbPath = path.join(__dirname, "СТО_DB");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(password, salt, 64).toString("hex");
    return `${salt}:${derived}`;
}

function initDb() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            login TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL,
            phone_number TEXT,
            email TEXT,
            role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client', 'admin'))
        );

        CREATE TABLE IF NOT EXISTS cars (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            brand TEXT NOT NULL,
            model TEXT NOT NULL,
            year INTEGER NOT NULL,
            vin TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS services (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            description TEXT,
            price REAL NOT NULL
        );

        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            car_id INTEGER NOT NULL,
            service_id INTEGER NOT NULL,
            description TEXT,
            status TEXT NOT NULL DEFAULT 'Новая',
            created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (car_id) REFERENCES cars(id) ON DELETE CASCADE,
            FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
        );
    `);

    const userCount = db.prepare("SELECT COUNT(*) AS cnt FROM users").get().cnt;
    if (userCount === 0) {
        const insertUser = db.prepare(
            "INSERT INTO users (login, password, phone_number, email, role) VALUES (?, ?, ?, ?, ?)"
        );
        insertUser.run("admin", hashPassword("admin123"), "+7 (900) 111-22-33", "admin@autoservice.ru", "admin");
        const clientResult = insertUser.run(
            "client",
            hashPassword("client123"),
            "+7 (900) 444-55-66",
            "client@example.ru",
            "client"
        );

        const insertCar = db.prepare(
            "INSERT INTO cars (user_id, brand, model, year, vin) VALUES (?, ?, ?, ?, ?)"
        );
        const carResult = insertCar.run(
            clientResult.lastInsertRowid,
            "Toyota",
            "Camry",
            2020,
            "JTNB11HK003012345"
        );

        const serviceCount = db.prepare("SELECT COUNT(*) AS cnt FROM services").get().cnt;
        if (serviceCount === 0) {
            seedServices();
        }

        const firstService = db.prepare("SELECT id FROM services ORDER BY id ASC LIMIT 1").get();
        if (firstService) {
            db.prepare(
                "INSERT INTO orders (user_id, car_id, service_id, description, status) VALUES (?, ?, ?, ?, ?)"
            ).run(
                clientResult.lastInsertRowid,
                carResult.lastInsertRowid,
                firstService.id,
                "Плановое ТО, пробег 60 000 км, прошу проверить уровень всех жидкостей.",
                "В работе"
            );
        }
    } else {
        const serviceCount = db.prepare("SELECT COUNT(*) AS cnt FROM services").get().cnt;
        if (serviceCount === 0) {
            seedServices();
        }
    }
}

function seedServices() {
    const insertService = db.prepare(
        "INSERT INTO services (title, description, price) VALUES (?, ?, ?)"
    );
    const services = [
        ["Замена масла и фильтров", "Замена моторного масла, масляного и воздушного фильтров с проверкой уровней жидкостей.", 2500],
        ["Компьютерная диагностика", "Полное сканирование электронных систем автомобиля, чтение и сброс ошибок.", 1800],
        ["Замена тормозных колодок", "Замена передних или задних тормозных колодок с очисткой и смазкой направляющих суппорта.", 3200],
        ["Развал-схождение 3D", "Регулировка углов установки колес на современном 3D-стенде.", 2800],
        ["Шиномонтаж и балансировка", "Сезонная переобувка четырех колес с балансировкой и проверкой давления.", 3000],
        ["Диагностика и ремонт подвески", "Осмотр амортизаторов, шаровых опор, сайлентблоков и рулевых тяг на подъемнике.", 1500],
        ["Заправка автокондиционера", "Вакуумирование системы, проверка герметичности и заправка фреоном R134a.", 2600],
        ["Замена ремня ГРМ", "Комплексная замена ремня/цепи ГРМ и натяжных роликов с проверкой меток.", 8500]
    ];

    const insertMany = db.transaction((items) => {
        for (const item of items) {
            insertService.run(...item);
        }
    });
    insertMany(services);
}

initDb();

module.exports = {
    db,
    hashPassword
};
