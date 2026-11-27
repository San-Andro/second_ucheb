const state = {
    user: null,
    services: [],
    cars: [],
    orders: [],
    adminOrders: [],
    activeView: "services",
    activeAdminTab: "orders",
    preselectedServiceId: null
};

const STATUS_BADGE_MAP = {
    "Новая": "badge-new",
    "В работе": "badge-progress",
    "Ожидает запчасти": "badge-parts",
    "Готова": "badge-ready",
    "Выдана": "badge-done",
    "Отменена": "badge-cancel"
};

const ALLOWED_STATUSES = [
    "Новая",
    "В работе",
    "Ожидает запчасти",
    "Готова",
    "Выдана",
    "Отменена"
];

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatPrice(price) {
    return new Intl.NumberFormat("ru-RU").format(Number(price || 0)) + " ₽";
}

function showToast(message, type = "info") {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
        toast.remove();
    }, 3500);
}

async function api(url, options = {}) {
    const config = {
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        },
        ...options
    };
    const response = await fetch(url, config);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || "Ошибка запроса к серверу");
    }
    return data;
}

// ==================== НАВИГАЦИЯ И АВТОРИЗАЦИЯ ====================

function setView(viewName) {
    if ((viewName === "cars" || viewName === "orders") && !state.user) {
        openAuthModal("login");
        return;
    }
    if (viewName === "admin" && (!state.user || state.user.role !== "admin")) {
        showToast("Доступ разрешен только администратору", "error");
        return;
    }

    state.activeView = viewName;
    document.querySelectorAll(".nav-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    document.querySelectorAll(".view").forEach((section) => {
        section.classList.toggle("active", section.id === `view-${viewName}`);
    });

    if (viewName === "orders" && state.preselectedServiceId) {
        const select = document.getElementById("orderService");
        if (select) {
            select.value = String(state.preselectedServiceId);
        }
        state.preselectedServiceId = null;
    }
}

function openAuthModal(tab = "login") {
    document.getElementById("authModal").classList.remove("hidden");
    switchAuthTab(tab);
}

function closeAuthModal() {
    document.getElementById("authModal").classList.add("hidden");
}

function switchAuthTab(tab) {
    document.querySelectorAll(".auth-tab").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.authtab === tab);
    });
    document.getElementById("loginForm").classList.toggle("hidden", tab !== "login");
    document.getElementById("registerForm").classList.toggle("hidden", tab !== "register");
}

function renderAuthUI() {
    const authControls = document.getElementById("authControls");
    const guestHero = document.getElementById("guestHero");
    const navCars = document.getElementById("navCars");
    const navOrders = document.getElementById("navOrders");
    const navAdmin = document.getElementById("navAdmin");

    if (!state.user) {
        guestHero.classList.remove("hidden");
        navCars.classList.add("hidden");
        navOrders.classList.add("hidden");
        navAdmin.classList.add("hidden");
        authControls.innerHTML = `
            <button type="button" class="btn btn-primary btn-sm" id="openAuthBtn">Войти / Регистрация</button>
        `;
        document.getElementById("openAuthBtn").addEventListener("click", () => openAuthModal("login"));
        if (state.activeView !== "services") {
            setView("services");
        }
        return;
    }

    guestHero.classList.add("hidden");
    navCars.classList.remove("hidden");
    navOrders.classList.remove("hidden");
    navAdmin.classList.toggle("hidden", state.user.role !== "admin");

    const roleLabel = state.user.role === "admin" ? "Администратор" : "Клиент";
    authControls.innerHTML = `
        <span class="user-pill">
            <strong>${escapeHtml(state.user.login)}</strong>
            <span class="badge badge-info">${roleLabel}</span>
        </span>
        <button type="button" class="btn btn-secondary btn-sm" id="logoutBtn">Выйти</button>
    `;
    document.getElementById("logoutBtn").addEventListener("click", handleLogout);
}

async function handleLogout() {
    try {
        await api("/api/auth/logout", { method: "POST" });
        state.user = null;
        state.cars = [];
        state.orders = [];
        state.adminOrders = [];
        renderAuthUI();
        renderServices();
        showToast("Вы вышли из системы");
    } catch (err) {
        showToast(err.message, "error");
    }
}

// ==================== ЗАГРУЗКА ДАННЫХ ====================

async function loadInitialData() {
    try {
        const me = await api("/api/auth/me");
        state.user = me.user;
    } catch {
        state.user = null;
    }
    renderAuthUI();
    await loadServices();
    if (state.user) {
        await Promise.all([loadCars(), loadClientOrders()]);
        if (state.user.role === "admin") {
            await loadAdminOrders();
        }
    }
}

async function loadServices() {
    state.services = await api("/api/services");
    renderServices();
    renderOrderServiceSelect();
    if (state.user?.role === "admin") {
        renderAdminServices();
    }
}

async function loadCars() {
    state.cars = await api("/api/cars");
    renderCars();
    renderOrderCarSelect();
}

async function loadClientOrders() {
    state.orders = await api("/api/orders");
    renderClientOrders();
}

async function loadAdminOrders() {
    state.adminOrders = await api("/api/admin/orders");
    renderAdminOrders();
}

// ==================== РЕНДЕР: УСЛУГИ ====================

function renderServices() {
    const list = document.getElementById("servicesList");
    const query = (document.getElementById("serviceSearch").value || "").trim().toLowerCase();
    const filtered = state.services.filter((s) =>
        s.title.toLowerCase().includes(query) ||
        (s.description || "").toLowerCase().includes(query)
    );

    if (filtered.length === 0) {
        list.innerHTML = `<div class="empty-state">Услуги по вашему запросу не найдены.</div>`;
        return;
    }

    list.innerHTML = filtered.map((service) => `
        <article class="card service-card">
            <div>
                <h3>${escapeHtml(service.title)}</h3>
                <p class="muted">${escapeHtml(service.description || "Описание отсутствует")}</p>
            </div>
            <div class="service-footer">
                <span class="price-tag">${formatPrice(service.price)}</span>
                <button type="button" class="btn btn-primary btn-sm book-service-btn" data-id="${service.id}">
                    Оформить заявку
                </button>
            </div>
        </article>
    `).join("");

    list.querySelectorAll(".book-service-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const serviceId = Number(btn.dataset.id);
            if (!state.user) {
                state.preselectedServiceId = serviceId;
                openAuthModal("login");
                showToast("Войдите или зарегистрируйтесь для оформления заявки");
                return;
            }
            state.preselectedServiceId = serviceId;
            setView("orders");
        });
    });
}

// ==================== РЕНДЕР: АВТОМОБИЛИ ====================

function renderCars() {
    const container = document.getElementById("carsList");
    if (state.cars.length === 0) {
        container.innerHTML = `<div class="empty-state">У вас пока нет добавленных автомобилей.</div>`;
        return;
    }

    container.innerHTML = state.cars.map((car) => `
        <div class="item-row">
            <div>
                <h4>${escapeHtml(car.brand)} ${escapeHtml(car.model)} (${escapeHtml(car.year)})</h4>
                <div class="item-meta">
                    <span>VIN: <strong>${escapeHtml(car.vin)}</strong></span>
                </div>
            </div>
            <div class="item-actions">
                <button type="button" class="btn btn-danger btn-xs delete-car-btn" data-id="${car.id}">Удалить</button>
            </div>
        </div>
    `).join("");

    container.querySelectorAll(".delete-car-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = Number(btn.dataset.id);
            try {
                await api(`/api/cars/${id}`, { method: "DELETE" });
                showToast("Автомобиль удален", "success");
                await loadCars();
            } catch (err) {
                showToast(err.message, "error");
            }
        });
    });
}

function renderOrderCarSelect() {
    const select = document.getElementById("orderCar");
    const hint = document.getElementById("noCarsHint");
    const submitBtn = document.getElementById("submitOrderBtn");

    if (state.cars.length === 0) {
        select.innerHTML = `<option value="">Нет доступных автомобилей</option>`;
        select.disabled = true;
        submitBtn.disabled = true;
        hint.classList.remove("hidden");
        return;
    }

    select.disabled = false;
    submitBtn.disabled = false;
    hint.classList.add("hidden");
    select.innerHTML = `<option value="">Выберите автомобиль...</option>` +
        state.cars.map((car) =>
            `<option value="${car.id}">${escapeHtml(car.brand)} ${escapeHtml(car.model)} (${escapeHtml(car.year)}) — ${escapeHtml(car.vin)}</option>`
        ).join("");
}

function renderOrderServiceSelect() {
    const select = document.getElementById("orderService");
    const current = select.value;
    select.innerHTML = `<option value="">Выберите услугу...</option>` +
        state.services.map((s) =>
            `<option value="${s.id}">${escapeHtml(s.title)} — ${formatPrice(s.price)}</option>`
        ).join("");
    if (current) {
        select.value = current;
    }
}

// ==================== РЕНДЕР: ЗАЯВКИ КЛИЕНТА ====================

function renderClientOrders() {
    const container = document.getElementById("clientOrdersList");
    if (state.orders.length === 0) {
        container.innerHTML = `<div class="empty-state">У вас пока нет оформленных заявок на ремонт.</div>`;
        return;
    }

    container.innerHTML = state.orders.map((order) => {
        const badgeClass = STATUS_BADGE_MAP[order.status] || "badge-info";
        return `
            <div class="item-row">
                <div>
                    <h4>Заявка №${order.id} — ${escapeHtml(order.service_title)}</h4>
                    <div class="item-meta">
                        <span>Авто: <strong>${escapeHtml(order.car_brand)} ${escapeHtml(order.car_model)} (${escapeHtml(order.car_year)})</strong></span>
                        <span>VIN: ${escapeHtml(order.car_vin)}</span>
                        <span>Стоимость: <strong>${formatPrice(order.service_price)}</strong></span>
                        <span>Создана: ${escapeHtml(order.created_at)}</span>
                    </div>
                    ${order.description ? `<p class="muted" style="margin-top: 6px;">${escapeHtml(order.description)}</p>` : ""}
                </div>
                <span class="badge ${badgeClass}">${escapeHtml(order.status)}</span>
            </div>
        `;
    }).join("");
}

// ==================== РЕНДЕР: АДМИНИСТРИРОВАНИЕ ====================

function renderAdminOrders() {
    const statsContainer = document.getElementById("adminStats");
    const tbody = document.getElementById("adminOrdersTableBody");
    const query = (document.getElementById("adminOrderSearch").value || "").trim().toLowerCase();
    const statusFilter = document.getElementById("adminStatusFilter").value;

    const total = state.adminOrders.length;
    const countNew = state.adminOrders.filter((o) => o.status === "Новая").length;
    const countInProgress = state.adminOrders.filter((o) => o.status === "В работе" || o.status === "Ожидает запчасти").length;
    const countReady = state.adminOrders.filter((o) => o.status === "Готова").length;

    statsContainer.innerHTML = `
        <div class="stat-card"><div class="stat-label">Всего заявок</div><div class="stat-val">${total}</div></div>
        <div class="stat-card"><div class="stat-label">Новые</div><div class="stat-val">${countNew}</div></div>
        <div class="stat-card"><div class="stat-label">В работе / Ожидают</div><div class="stat-val">${countInProgress}</div></div>
        <div class="stat-card"><div class="stat-label">Готовы к выдаче</div><div class="stat-val">${countReady}</div></div>
    `;

    const filtered = state.adminOrders.filter((o) => {
        if (statusFilter && o.status !== statusFilter) return false;
        if (!query) return true;
        const haystack = [
            o.user_login,
            o.user_phone,
            o.car_brand,
            o.car_model,
            o.car_vin,
            o.service_title,
            o.description
        ].join(" ").toLowerCase();
        return haystack.includes(query);
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">Заявки не найдены.</div></td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map((order) => `
        <tr>
            <td><strong>#${order.id}</strong></td>
            <td>${escapeHtml(order.created_at)}</td>
            <td>
                <strong>${escapeHtml(order.user_login)}</strong><br>
                <span class="muted">${escapeHtml(order.user_phone || "—")}</span>
                ${order.user_email ? `<br><span class="muted">${escapeHtml(order.user_email)}</span>` : ""}
            </td>
            <td>
                ${escapeHtml(order.car_brand)} ${escapeHtml(order.car_model)} (${escapeHtml(order.car_year)})<br>
                <span class="muted">VIN: ${escapeHtml(order.car_vin)}</span>
            </td>
            <td>
                <strong>${escapeHtml(order.service_title)}</strong><br>
                <span class="muted">${formatPrice(order.service_price)}</span>
            </td>
            <td>${escapeHtml(order.description || "—")}</td>
            <td>
                <select class="status-select admin-status-select" data-id="${order.id}">
                    ${ALLOWED_STATUSES.map((s) =>
                        `<option value="${escapeHtml(s)}" ${s === order.status ? "selected" : ""}>${escapeHtml(s)}</option>`
                    ).join("")}
                </select>
            </td>
        </tr>
    `).join("");

    tbody.querySelectorAll(".admin-status-select").forEach((select) => {
        select.addEventListener("change", async () => {
            const orderId = Number(select.dataset.id);
            const status = select.value;
            try {
                await api(`/api/admin/orders/${orderId}/status`, {
                    method: "PATCH",
                    body: JSON.stringify({ status })
                });
                const target = state.adminOrders.find((o) => o.id === orderId);
                if (target) target.status = status;
                renderAdminOrders();
                await loadClientOrders();
                showToast(`Статус заявки #${orderId} обновлен на «${status}»`, "success");
            } catch (err) {
                showToast(err.message, "error");
                await loadAdminOrders();
            }
        });
    });
}

function renderAdminServices() {
    const container = document.getElementById("adminServicesList");
    if (state.services.length === 0) {
        container.innerHTML = `<div class="empty-state">Список услуг пуст.</div>`;
        return;
    }

    container.innerHTML = state.services.map((service) => `
        <div class="item-row">
            <div>
                <h4>${escapeHtml(service.title)} — <span style="color: var(--primary)">${formatPrice(service.price)}</span></h4>
                <p class="muted">${escapeHtml(service.description || "Без описания")}</p>
            </div>
            <div class="item-actions">
                <button type="button" class="btn btn-secondary btn-xs edit-service-btn" data-id="${service.id}">Изменить</button>
                <button type="button" class="btn btn-danger btn-xs delete-service-btn" data-id="${service.id}">Удалить</button>
            </div>
        </div>
    `).join("");

    container.querySelectorAll(".edit-service-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const service = state.services.find((s) => s.id === Number(btn.dataset.id));
            if (!service) return;
            document.getElementById("editServiceId").value = String(service.id);
            document.getElementById("serviceTitle").value = service.title;
            document.getElementById("servicePrice").value = String(service.price);
            document.getElementById("serviceDesc").value = service.description || "";
            document.getElementById("serviceFormTitle").textContent = `Редактирование услуги #${service.id}`;
            document.getElementById("cancelEditServiceBtn").classList.remove("hidden");
        });
    });

    container.querySelectorAll(".delete-service-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = Number(btn.dataset.id);
            try {
                await api(`/api/services/${id}`, { method: "DELETE" });
                showToast("Услуга удалена", "success");
                await loadServices();
            } catch (err) {
                showToast(err.message, "error");
            }
        });
    });
}

function resetServiceForm() {
    document.getElementById("editServiceId").value = "";
    document.getElementById("adminServiceForm").reset();
    document.getElementById("serviceFormTitle").textContent = "Добавить услугу";
    document.getElementById("cancelEditServiceBtn").classList.add("hidden");
}

// ==================== ИНИЦИАЛИЗАЦИЯ СОБЫТИЙ ====================

function bindEvents() {
    document.getElementById("brandLink").addEventListener("click", (e) => {
        e.preventDefault();
        setView("services");
    });

    document.querySelectorAll(".nav-btn").forEach((btn) => {
        btn.addEventListener("click", () => setView(btn.dataset.view));
    });

    document.getElementById("heroAuthBtn").addEventListener("click", () => openAuthModal("login"));
    document.getElementById("heroRegisterBtn").addEventListener("click", () => openAuthModal("register"));
    document.getElementById("closeAuthModal").addEventListener("click", closeAuthModal);
    document.getElementById("authModal").addEventListener("click", (e) => {
        if (e.target.id === "authModal") closeAuthModal();
    });

    document.querySelectorAll(".auth-tab").forEach((btn) => {
        btn.addEventListener("click", () => switchAuthTab(btn.dataset.authtab));
    });

    document.getElementById("fillClientDemo").addEventListener("click", () => {
        document.getElementById("loginUsername").value = "client";
        document.getElementById("loginPassword").value = "client123";
    });

    document.getElementById("fillAdminDemo").addEventListener("click", () => {
        document.getElementById("loginUsername").value = "admin";
        document.getElementById("loginPassword").value = "admin123";
    });

    document.getElementById("loginForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const login = document.getElementById("loginUsername").value.trim();
        const password = document.getElementById("loginPassword").value;
        try {
            const res = await api("/api/auth/login", {
                method: "POST",
                body: JSON.stringify({ login, password })
            });
            state.user = res.user;
            closeAuthModal();
            renderAuthUI();
            await Promise.all([loadCars(), loadClientOrders()]);
            if (state.user.role === "admin") {
                await loadAdminOrders();
                renderAdminServices();
            }
            if (state.preselectedServiceId) {
                setView("orders");
            }
            showToast(`Добро пожаловать, ${state.user.login}!`, "success");
        } catch (err) {
            showToast(err.message, "error");
        }
    });

    document.getElementById("registerForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const payload = {
            login: document.getElementById("regUsername").value.trim(),
            phone_number: document.getElementById("regPhone").value.trim(),
            email: document.getElementById("regEmail").value.trim(),
            password: document.getElementById("regPassword").value
        };
        try {
            const res = await api("/api/auth/register", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            state.user = res.user;
            closeAuthModal();
            renderAuthUI();
            await Promise.all([loadCars(), loadClientOrders()]);
            if (state.preselectedServiceId) {
                setView("orders");
            }
            showToast("Регистрация прошла успешно!", "success");
        } catch (err) {
            showToast(err.message, "error");
        }
    });

    document.getElementById("serviceSearch").addEventListener("input", renderServices);

    document.getElementById("addCarForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const payload = {
            brand: document.getElementById("carBrand").value.trim(),
            model: document.getElementById("carModel").value.trim(),
            year: Number(document.getElementById("carYear").value),
            vin: document.getElementById("carVin").value.trim()
        };
        try {
            await api("/api/cars", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            e.target.reset();
            await loadCars();
            showToast("Автомобиль добавлен", "success");
        } catch (err) {
            showToast(err.message, "error");
        }
    });

    document.getElementById("goToCarsLink").addEventListener("click", (e) => {
        e.preventDefault();
        setView("cars");
    });

    document.getElementById("createOrderForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const payload = {
            car_id: Number(document.getElementById("orderCar").value),
            service_id: Number(document.getElementById("orderService").value),
            description: document.getElementById("orderDescription").value.trim()
        };
        try {
            await api("/api/orders", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            e.target.reset();
            await loadClientOrders();
            if (state.user?.role === "admin") {
                await loadAdminOrders();
            }
            showToast("Заявка на ремонт создана!", "success");
        } catch (err) {
            showToast(err.message, "error");
        }
    });

    document.querySelectorAll(".subtab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const tab = btn.dataset.admintab;
            state.activeAdminTab = tab;
            document.querySelectorAll(".subtab-btn").forEach((b) => {
                b.classList.toggle("active", b.dataset.admintab === tab);
            });
            document.getElementById("admin-panel-orders").classList.toggle("active", tab === "orders");
            document.getElementById("admin-panel-services").classList.toggle("active", tab === "services");
        });
    });

    document.getElementById("adminOrderSearch").addEventListener("input", renderAdminOrders);
    document.getElementById("adminStatusFilter").addEventListener("change", renderAdminOrders);

    document.getElementById("adminServiceForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const editId = document.getElementById("editServiceId").value;
        const payload = {
            title: document.getElementById("serviceTitle").value.trim(),
            price: Number(document.getElementById("servicePrice").value),
            description: document.getElementById("serviceDesc").value.trim()
        };

        try {
            if (editId) {
                await api(`/api/services/${editId}`, {
                    method: "PUT",
                    body: JSON.stringify(payload)
                });
                showToast("Услуга обновлена", "success");
            } else {
                await api("/api/services", {
                    method: "POST",
                    body: JSON.stringify(payload)
                });
                showToast("Услуга добавлена", "success");
            }
            resetServiceForm();
            await loadServices();
        } catch (err) {
            showToast(err.message, "error");
        }
    });

    document.getElementById("cancelEditServiceBtn").addEventListener("click", resetServiceForm);
}

document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    loadInitialData();
});
