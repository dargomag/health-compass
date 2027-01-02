(function () {
  "use strict";

  const STORAGE_KEY = "health-compass-profile-v1";
  const steps = ["Основные параметры", "Медицинские сведения", "Продукты", "Активность", "Мои рекомендации"];
  const emptyState = () => ({
    version: 1,
    currentStep: 0,
    personal: { birthDate: "", age: "", sex: "", height: "", weight: "", waist: "", activity: "" },
    diagnoses: [""],
    medicines: [],
    medical: { allergies: "", intolerances: "", restrictions: "" },
    checkedProducts: [],
    checkedExercises: []
  });
  let state = emptyState();
  let toastTimer;

  const byId = (id) => document.getElementById(id);
  const pageContent = byId("page-content");
  const esc = (value) => String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const valueAttr = (value) => `value="${esc(value)}"`;

  function toast(message) {
    const element = byId("toast");
    element.textContent = message;
    element.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove("is-visible"), 3200);
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      toast("Не удалось сохранить данные в браузере. Проверьте доступное место и настройки хранения.");
    }
  }

  function safeString(value, maxLength) {
    return typeof value === "string" && value.length <= maxLength ? value : "";
  }

  function normalizeImported(input) {
    if (!input || typeof input !== "object" || input.version !== 1) throw new Error("Формат файла не поддерживается.");
    const result = emptyState();
    const personal = input.personal && typeof input.personal === "object" ? input.personal : {};
    result.personal = {
      birthDate: safeString(personal.birthDate, 10),
      age: safeString(String(personal.age == null ? "" : personal.age), 3),
      sex: safeString(personal.sex, 40),
      height: safeString(String(personal.height == null ? "" : personal.height), 6),
      weight: safeString(String(personal.weight == null ? "" : personal.weight), 6),
      waist: safeString(String(personal.waist == null ? "" : personal.waist), 6),
      activity: ["low", "moderate", "high"].includes(personal.activity) ? personal.activity : ""
    };
    if (Array.isArray(input.diagnoses)) result.diagnoses = input.diagnoses.slice(0, 100).map((item) => safeString(item, 1000));
    if (!result.diagnoses.length) result.diagnoses = [""];
    if (Array.isArray(input.medicines)) result.medicines = input.medicines.slice(0, 100).map((item) => ({
      name: safeString(item && item.name, 200), dose: safeString(item && item.dose, 200),
      frequency: safeString(item && item.frequency, 200), reason: safeString(item && item.reason, 500),
      startDate: safeString(item && item.startDate, 10), duration: safeString(item && item.duration, 200)
    }));
    const medical = input.medical && typeof input.medical === "object" ? input.medical : {};
    result.medical = {
      allergies: safeString(medical.allergies, 3000),
      intolerances: safeString(medical.intolerances, 3000),
      restrictions: safeString(medical.restrictions, 3000)
    };
    if (Array.isArray(input.checkedProducts)) result.checkedProducts = input.checkedProducts.slice(0, 100).map((item) => ({
      name: safeString(item && item.name, 200), reason: safeString(item && item.reason, 500)
    }));
    if (Array.isArray(input.checkedExercises)) result.checkedExercises = input.checkedExercises.slice(0, 100).map((item) => ({
      name: safeString(item && item.name, 200)
    }));
    const step = Number(input.currentStep);
    result.currentStep = Number.isInteger(step) && step >= 0 && step < steps.length ? step : 0;
    return result;
  }

  function restoreStored() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) state = normalizeImported(JSON.parse(saved));
    } catch (error) {
      state = emptyState();
      toast("Сохранённые данные прочитать не удалось. Создан пустой профиль.");
    }
  }

  function navMarkup() {
    byId("step-navigation").innerHTML = steps.map((label, index) =>
      `<button class="step-link${index < state.currentStep ? " is-done" : ""}" type="button" data-go-step="${index}" ${index > state.currentStep ? "disabled" : ""} ${index === state.currentStep ? 'aria-current="step"' : ""}>
        <span class="step-number">${index < state.currentStep ? "✓" : index + 1}</span><span>${label}</span>
      </button>`).join("");
  }

  function render() {
    navMarkup();
    byId("step-count").textContent = `ЭТАП ${state.currentStep + 1} ИЗ ${steps.length}`;
    byId("progress-label").textContent = steps[state.currentStep];
    byId("progress-bar").style.width = `${((state.currentStep + 1) / steps.length) * 100}%`;
    byId("back-button").disabled = state.currentStep === 0;
    byId("back-button").style.visibility = state.currentStep === 0 ? "hidden" : "visible";
    byId("next-button").textContent = state.currentStep === steps.length - 1 ? "Готово" : "Продолжить →";
    byId("form-error").hidden = true;
    pageContent.innerHTML = [renderBasics, renderMedical, renderProducts, renderActivity, renderSummary][state.currentStep]();
    pageContent.focus({ preventScroll: true });
  }

  function renderBasics() {
    const p = state.personal;
    return `<p class="eyebrow">НАЧАЛО ПУТИ</p>
      <h1>Ваш персональный ЗОЖ-компас</h1>
      <p class="intro">Заполните профиль, чтобы собрать важную информацию о здоровье в одном месте. Все данные вводите только вы.</p>
      <div class="callout">«Помни! Что полезно для одного, может быть вредно для другого. Пользуйтесь данными доказательной медицины!»</div>
      <h2>Что влияет на здоровье</h2>
      <div class="factor-grid">
        <article class="info-card"><h3>Образ жизни</h3><p>Питание, движение, сон, привычки и повседневный распорядок.</p></article>
        <article class="info-card"><h3>Наследственность</h3><p>Особенности, связанные с семейной историей и генетикой.</p></article>
        <article class="info-card"><h3>Окружающая среда</h3><p>Условия дома и работы, воздух, вода и социальная среда.</p></article>
        <article class="info-card"><h3>Медицинское обеспечение</h3><p>Доступность медицинской помощи и профилактических услуг.</p></article>
      </div>
      <p class="hint">Факторы взаимосвязаны; проценты не приводятся, поскольку их вклад нельзя свести к универсальной формуле.</p>
      <h2>Основные параметры</h2>
      <div class="form-grid">
        <div class="field"><label for="birthDate">Дата рождения <span class="hint">(или укажите возраст)</span></label><input id="birthDate" type="date" max="${new Date().toISOString().slice(0, 10)}" data-path="personal.birthDate" ${valueAttr(p.birthDate)}></div>
        <div class="field"><label for="age">Возраст, полных лет</label><input id="age" type="number" min="1" max="120" inputmode="numeric" data-path="personal.age" ${valueAttr(p.age)}></div>
        <div class="field full"><span class="field-label">Биологический пол</span><div class="choice-row">
          ${[["female", "Женский"], ["male", "Мужской"], ["intersex", "Интерсекс"], ["unspecified", "Не указывать"]].map(([val, label]) => `<label class="choice"><input type="radio" name="sex" value="${val}" data-path="personal.sex" ${p.sex === val ? "checked" : ""}> ${label}</label>`).join("")}
        </div><small>Поле необязательное; укажите, только если хотите.</small></div>
        <div class="field"><label for="height">Рост, см <span class="required">*</span></label><input id="height" type="number" min="50" max="250" step="0.1" inputmode="decimal" data-path="personal.height" ${valueAttr(p.height)} required></div>
        <div class="field"><label for="weight">Вес, кг <span class="required">*</span></label><input id="weight" type="number" min="2" max="500" step="0.1" inputmode="decimal" data-path="personal.weight" ${valueAttr(p.weight)} required></div>
        <div class="field"><label for="waist">Окружность талии, см</label><input id="waist" type="number" min="20" max="250" step="0.1" inputmode="decimal" data-path="personal.waist" ${valueAttr(p.waist)}></div>
        <div class="field"><label for="activity">Физическая активность</label><select id="activity" data-path="personal.activity"><option value="">Не указывать</option><option value="low" ${p.activity === "low" ? "selected" : ""}>Низкая</option><option value="moderate" ${p.activity === "moderate" ? "selected" : ""}>Умеренная</option><option value="high" ${p.activity === "high" ? "selected" : ""}>Высокая</option></select></div>
      </div>
      <h2>Ежедневные привычки для здоровья</h2>
      <div class="info-grid">
        <article class="info-card"><h3>Ходьба</h3><p>5–6 тысяч шагов в день — ориентир, а не универсальная норма.</p></article>
        <article class="info-card"><h3>Жидкость</h3><p>1,5–2 литра в день — общий ориентир; потребность зависит от здоровья, активности, климата и других факторов.</p></article>
      </div>
      <p class="hint">Индивидуальные рекомендации обсудите с медицинским специалистом, особенно при хронических заболеваниях или ограничениях по жидкости.</p>
      <h2>Продолжить с сохранённым профилем</h2>
      <div class="field"><label for="import-file">Загрузить ранее сохранённый HTML-файл</label><input id="import-file" type="file" accept=".html,.htm,text/html"><small>Файл будет обработан локально. Его HTML-код не исполняется.</small></div>`;
  }

  function renderMedical() {
    return `<p class="eyebrow">ВАША ИНФОРМАЦИЯ</p><h1>Медицинские сведения</h1>
      <p class="intro">Заполняйте только то, чем хотите поделиться с собой. Диагнозы указывайте только если они установлены врачом.</p>
      <div class="section-heading"><div><h2>Диагнозы, установленные врачами</h2><p class="hint">Не указывайте здесь симптомы как диагноз.</p></div></div>
      <div class="record-list" id="diagnosis-list">${state.diagnoses.map((value, index) => `<div class="record-editor">
        <div class="record-editor-head"><strong>Диагноз ${index + 1}</strong>${state.diagnoses.length > 1 ? `<button class="button button-remove" type="button" data-remove-diagnosis="${index}" aria-label="Удалить диагноз ${index + 1}">Удалить</button>` : ""}</div>
        <div class="field"><label for="diagnosis-${index}">Диагноз</label><input id="diagnosis-${index}" type="text" maxlength="1000" data-diagnosis="${index}" ${valueAttr(value)}></div>
      </div>`).join("")}</div>
      <button class="button button-add" id="add-diagnosis" type="button">＋ Добавить диагноз</button>
      <div class="section-heading"><div><h2>Принимаемые лекарства</h2><p class="hint">Указывайте информацию с упаковки или назначения врача.</p></div><button class="button button-add" id="add-medicine" type="button">＋ Добавить препарат</button></div>
      <div class="record-list">${state.medicines.length ? state.medicines.map((medicine, index) => `<div class="record-editor">
        <div class="record-editor-head"><strong>Препарат ${index + 1}</strong><button class="button button-remove" type="button" data-remove-medicine="${index}">Удалить</button></div>
        <div class="form-grid">
          ${medicineField(index, "name", "Название", medicine.name)}
          ${medicineField(index, "dose", "Дозировка", medicine.dose)}
          ${medicineField(index, "frequency", "Кратность приёма", medicine.frequency)}
          ${medicineField(index, "reason", "Причина назначения", medicine.reason)}
          <div class="field"><label for="medicine-${index}-startDate">Дата начала</label><input id="medicine-${index}-startDate" type="date" data-medicine="${index}.startDate" ${valueAttr(medicine.startDate)}></div>
          ${medicineField(index, "duration", "Продолжительность или постоянный приём", medicine.duration)}
        </div>
      </div>`).join("") : `<div class="muted-empty">Препараты не добавлены. Это поле можно оставить пустым.</div>`}</div>
      <h2>Дополнительные медицинские сведения</h2>
      <div class="form-grid">
        ${textareaField("medical.allergies", "Аллергии", state.medical.allergies)}
        ${textareaField("medical.intolerances", "Непереносимость препаратов и продуктов", state.medical.intolerances)}
        ${textareaField("medical.restrictions", "Другие важные ограничения", state.medical.restrictions, true)}
      </div>
      <p class="hint">Все разделы этой страницы можно не заполнять.</p>`;
  }

  function medicineField(index, key, label, value) {
    return `<div class="field"><label for="medicine-${index}-${key}">${label}</label><input id="medicine-${index}-${key}" type="text" maxlength="${key === "reason" ? 500 : 200}" data-medicine="${index}.${key}" ${valueAttr(value)}></div>`;
  }
  function textareaField(path, label, value, full) {
    return `<div class="field${full ? " full" : ""}"><label for="${path.replace(".", "-")}">${label}</label><textarea id="${path.replace(".", "-")}" maxlength="3000" data-path="${path}">${esc(value)}</textarea></div>`;
  }

  function productCards() {
    if (!state.checkedProducts.length) return `<div class="muted-empty">Пока нет записей. Здесь будут отображаться продукты и результаты их проверки, если такая функция появится в будущей версии.</div>`;
    return state.checkedProducts.map((item, index) => `<article class="record-card"><div class="record-editor-head"><h3>${esc(item.name || "Продукт без названия")}</h3><button class="button button-remove" type="button" data-remove-product="${index}">Удалить</button></div>
      <p><strong>Причина употребления:</strong> ${esc(item.reason || "Не указана")}</p><div class="check-result">Демонстрация: медицинская проверка не выполнялась. Запись сохранена только в вашем профиле.</div></article>`).join("");
  }
  function renderProducts() {
    return `<p class="eyebrow">ПИТАНИЕ</p><h1>Рекомендуемые продукты</h1>
      <p class="intro">Этот раздел подготовлен для будущих персональных рекомендаций. Сейчас сервис не подбирает продукты и не выполняет медицинскую проверку.</p>
      <div class="recommendation-card"><p class="eyebrow">БУДУЩИЕ РЕКОМЕНДАЦИИ</p><h3>Персональные предложения пока не формируются</h3><p>В будущей версии карточка продукта может включать название, количество или условия употребления, пользу, ограничения, противопоказания, ссылки и уровень доказательности.</p></div>
      <div class="callout warning">Если будущая рекомендация разойдётся с советом лечащего врача, система должна показать основания и источники, а не объявлять врача неправым.</div>
      <h2>Проверить привычные продукты</h2><p class="hint">Добавьте продукты, которые вы употребляете, и укажите причину. Кнопка «Проверить» сейчас только показывает, что проверка в прототипе не выполняется.</p>
      <div class="form-grid">
        <div class="field"><label for="new-product">Название продукта</label><input id="new-product" type="text" maxlength="200" placeholder="Например, название продукта"></div>
        <div class="field"><label for="new-product-reason">Причина употребления</label><input id="new-product-reason" type="text" maxlength="500" placeholder="Например, совет врача"></div>
      </div>
      <button class="button button-add" id="add-product" type="button">＋ Добавить продукт</button>
      <div class="record-list" id="product-list">${productCards()}</div>
      <button class="button button-secondary" id="check-products" type="button">Проверить</button><div id="product-check-result" aria-live="polite"></div>
      <h2>Справочники и источники</h2>${referencesMarkup()}`;
  }
  function referencesMarkup() {
    return `<ul class="ref-links">
      <li><a href="https://icd.who.int/" target="_blank" rel="noopener noreferrer">МКБ-11 — Всемирная организация здравоохранения</a></li>
      <li><a href="https://www.who.int/news-room/fact-sheets/detail/healthy-diet" target="_blank" rel="noopener noreferrer">Здоровое питание — ВОЗ</a></li>
      <li><a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer">FoodData Central — Министерство сельского хозяйства США</a></li>
      <li><a href="https://www.nhs.uk/medicines/" target="_blank" rel="noopener noreferrer">Лекарства: справочная информация — NHS</a></li>
      <li><a href="https://pubmed.ncbi.nlm.nih.gov/" target="_blank" rel="noopener noreferrer">PubMed — поиск научных публикаций</a></li>
      <li><a href="https://www.nice.org.uk/guidance" target="_blank" rel="noopener noreferrer">Клинические рекомендации — NICE</a></li>
      <li><a href="https://pacompendium.com/" target="_blank" rel="noopener noreferrer">Справочник физических активностей — Compendium of Physical Activities</a></li>
      <li><a href="https://www.who.int/news-room/fact-sheets/detail/physical-activity" target="_blank" rel="noopener noreferrer">Физическая активность — ВОЗ</a></li>
    </ul>`;
  }

  function exerciseCards() {
    if (!state.checkedExercises.length) return `<div class="muted-empty">Упражнения не добавлены. Проверка в этой демонстрационной версии не проводится.</div>`;
    return state.checkedExercises.map((item, index) => `<article class="record-card"><div class="record-editor-head"><h3>${esc(item.name || "Упражнение без названия")}</h3><button class="button button-remove" type="button" data-remove-exercise="${index}">Удалить</button></div><div class="check-result">Демонстрация: медицинская проверка не выполнялась. Запись сохранена только в вашем профиле.</div></article>`).join("");
  }
  function renderActivity() {
    return `<p class="eyebrow">ДВИЖЕНИЕ</p><h1>Физическая активность и упражнения</h1>
      <p class="intro">Раздел для будущих персональных рекомендаций по активности и упражнениям с учётом ограничений. Сейчас рекомендации и медицинская проверка не выполняются.</p>
      <div class="recommendation-card"><p class="eyebrow">БУДУЩИЕ РЕКОМЕНДАЦИИ</p><h3>Персональная программа пока не формируется</h3><p>Будущий раздел сможет содержать виды активности, упражнения и ЛФК, инструкции, интенсивность и продолжительность, противопоказания, безопасные альтернативы и источники.</p></div>
      <h2>Проверить упражнение</h2><p class="hint">Добавьте названия упражнений, чтобы сохранить список. Проверка сейчас не имитирует медицинскую оценку.</p>
      <div class="field"><label for="new-exercise">Название упражнения</label><input id="new-exercise" type="text" maxlength="200" placeholder="Например, название упражнения"></div>
      <button class="button button-add" id="add-exercise" type="button">＋ Добавить упражнение</button>
      <div class="record-list" id="exercise-list">${exerciseCards()}</div>
      <button class="button button-secondary" id="check-exercises" type="button">Проверить</button><div id="exercise-check-result" aria-live="polite"></div>
      <h2>Справочники и источники</h2>${referencesMarkup()}
      <p class="hint">Классификаторы и клинические рекомендации следует выбирать и проверять при разработке медицинской функции; демонстрация не оценивает безопасность упражнений.</p>`;
  }

  function printableValue(value) { return value ? esc(value).replace(/\n/g, "<br>") : "Не указано"; }
  function renderSummary() {
    const p = state.personal;
    const diagnoses = state.diagnoses.filter(Boolean);
    const medicines = state.medicines.filter((item) => Object.values(item).some(Boolean));
    return `<p class="eyebrow">ВАШ ЛИЧНЫЙ ДОКУМЕНТ</p><h1>Мои рекомендации</h1>
      <p class="intro">Здесь собраны данные, которые вы внесли. Персональные медицинские рекомендации не генерируются.</p>
      <div class="callout warning">Важно: этот документ не является назначением, диагнозом или оценкой безопасности. Обсуждайте решения о здоровье с лечащим врачом.</div>
      <h2>Профиль</h2><div class="summary-grid">
        <div class="summary-item"><strong>Возраст / дата рождения</strong><span>${p.age ? `${esc(p.age)} лет` : "Возраст не указан"}${p.birthDate ? `; ${esc(p.birthDate)}` : ""}</span></div>
        <div class="summary-item"><strong>Биологический пол</strong><span>${esc(({ female: "Женский", male: "Мужской", intersex: "Интерсекс", unspecified: "Не указан" })[p.sex] || "Не указан")}</span></div>
        <div class="summary-item"><strong>Рост / вес</strong><span>${p.height ? `${esc(p.height)} см` : "Не указан"} / ${p.weight ? `${esc(p.weight)} кг` : "Не указан"}</span></div>
        <div class="summary-item"><strong>Талия / активность</strong><span>${p.waist ? `${esc(p.waist)} см` : "Не указана"} / ${esc(({ low: "низкая", moderate: "умеренная", high: "высокая" })[p.activity] || "не указана")}</span></div>
      </div>
      <h2>Питание и продукты</h2><div class="muted-empty">Персональные рекомендации по питанию и продуктам пока не созданы.</div>
      <h3 class="subheading">Привычные продукты</h3>${state.checkedProducts.length ? `<div class="record-list">${state.checkedProducts.map((x) => `<article class="record-card"><h3>${esc(x.name || "Без названия")}</h3><p>Причина: ${printableValue(x.reason)}</p><p>Проверка не выполнялась.</p></article>`).join("")}</div>` : `<p class="hint">Продукты не добавлены.</p>`}
      <h2>Физическая активность и упражнения</h2><div class="muted-empty">Персональные рекомендации по активности пока не созданы.</div>
      ${state.checkedExercises.length ? `<div class="record-list">${state.checkedExercises.map((x) => `<article class="record-card"><h3>${esc(x.name || "Без названия")}</h3><p>Проверка не выполнялась.</p></article>`).join("")}</div>` : `<p class="hint">Упражнения не добавлены.</p>`}
      <h2>Сведения, внесённые пользователем</h2>
      <div class="summary-grid">
        <div class="summary-item"><strong>Диагнозы, указанные пользователем</strong><span>${diagnoses.length ? diagnoses.map(esc).join("; ") : "Не указаны"}</span></div>
        <div class="summary-item"><strong>Препараты, указанные пользователем</strong><span>${medicines.length ? medicines.map((x) => [
          ["Название", x.name], ["Дозировка", x.dose], ["Кратность", x.frequency],
          ["Причина назначения", x.reason], ["Дата начала", x.startDate], ["Продолжительность", x.duration]
        ].filter(([, value]) => value).map(([label, value]) => `${label}: ${esc(value)}`).join("<br>")).join("<br><br>") : "Не указаны"}</span></div>
        <div class="summary-item"><strong>Аллергии</strong><span>${printableValue(state.medical.allergies)}</span></div>
        <div class="summary-item"><strong>Непереносимость</strong><span>${printableValue(state.medical.intolerances)}</span></div>
        <div class="summary-item"><strong>Другие ограничения</strong><span>${printableValue(state.medical.restrictions)}</span></div>
      </div>
      <h2>Источники</h2>${referencesMarkup()}
      <p class="hint">Сохранённый файл включает читаемую копию этой страницы и структурированный профиль для восстановления. Храните его в безопасном месте.</p>
      <button class="button button-primary" id="save-recommendations" type="button">Сохранить рекомендации (HTML)</button>`;
  }

  function validateBasics() {
    const p = state.personal;
    if (!p.birthDate && !p.age) return "Укажите дату рождения или возраст.";
    if (p.birthDate && p.age) return "Укажите только дату рождения или возраст, не оба варианта.";
    if (p.age && (!Number.isInteger(Number(p.age)) || Number(p.age) < 1 || Number(p.age) > 120)) return "Возраст должен быть целым числом от 1 до 120 лет.";
    if (p.birthDate) {
      const date = new Date(`${p.birthDate}T00:00:00`);
      if (Number.isNaN(date.getTime()) || date > new Date()) return "Проверьте дату рождения.";
    }
    if (!p.height || Number(p.height) < 50 || Number(p.height) > 250) return "Укажите рост от 50 до 250 см.";
    if (!p.weight || Number(p.weight) < 2 || Number(p.weight) > 500) return "Укажите вес от 2 до 500 кг.";
    return "";
  }

  function syncControl(target) {
    if (target.matches("[data-path]")) {
      const [group, key] = target.dataset.path.split(".");
      state[group][key] = target.value;
    } else if (target.matches("[data-diagnosis]")) {
      state.diagnoses[Number(target.dataset.diagnosis)] = target.value;
    } else if (target.matches("[data-medicine]")) {
      const [index, key] = target.dataset.medicine.split(".");
      if (state.medicines[Number(index)]) state.medicines[Number(index)][key] = target.value;
    }
    persist();
  }

  function stateForFile() {
    const copy = JSON.parse(JSON.stringify(state));
    copy.version = 1;
    return JSON.stringify(copy).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  }

  function downloadHtml() {
    const date = new Date().toLocaleDateString("ru-RU");
    const encoded = stateForFile();
    const standalone = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Health Compass — сохранённый профиль</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:850px;margin:2rem auto;padding:0 1rem;color:#19352f}h1,h2{line-height:1.2}h1{font-size:2rem}h2{margin-top:2rem}p,li{overflow-wrap:anywhere}.notice{padding:1rem;background:#fff6e5;border-left:4px solid #dda53e}.item{padding:.8rem;border:1px solid #dce8e2;border-radius:8px;margin:.6rem 0}.muted{color:#687d77}@media(max-width:600px){body{margin:1rem auto}}</style></head>
<body><main><h1>Health Compass — сохранённый профиль</h1><p class="muted">Сохранено ${esc(date)}. Файл можно читать без интернета или загрузить на сайте для восстановления данных и этапа.</p>
<div class="notice">Документ содержит сведения, введённые пользователем. Он не является медицинской рекомендацией и не выполняет диагностику.</div>
${standaloneSummary()}
<h2>Справочные источники</h2>${referencesMarkup()}
<script type="application/json" id="health-compass-profile">${encoded}</script>
</main></body></html>`;
    const blob = new Blob([standalone], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "health-compass-profile.html";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("HTML-файл профиля сохранён на устройстве.");
  }

  function standaloneSummary() {
    const p = state.personal;
    const medicines = state.medicines.filter((x) => Object.values(x).some(Boolean));
    const list = (items, formatter, empty) => items.length ? items.map((item) => `<div class="item">${formatter(item)}</div>`).join("") : `<p class="muted">${empty}</p>`;
    return `<h2>Профиль</h2><div class="item"><strong>Дата рождения / возраст:</strong> ${p.birthDate ? esc(p.birthDate) : "Не указана"} / ${p.age ? `${esc(p.age)} лет` : "Не указан"}<br>
      <strong>Пол:</strong> ${esc(({ female: "Женский", male: "Мужской", intersex: "Интерсекс", unspecified: "Не указан" })[p.sex] || "Не указан")}<br><strong>Рост / вес:</strong> ${p.height ? `${esc(p.height)} см` : "Не указан"} / ${p.weight ? `${esc(p.weight)} кг` : "Не указан"}<br>
      <strong>Талия:</strong> ${p.waist ? `${esc(p.waist)} см` : "Не указана"}<br><strong>Активность:</strong> ${esc(({ low: "Низкая", moderate: "Умеренная", high: "Высокая" })[p.activity] || "Не указана")}</div>
      <h2>Диагнозы (указаны пользователем)</h2>${list(state.diagnoses.filter(Boolean), esc, "Не указаны.")}
      <h2>Препараты (указаны пользователем)</h2>${list(medicines, (x) => [
        ["Название", x.name], ["Дозировка", x.dose], ["Кратность", x.frequency],
        ["Причина назначения", x.reason], ["Дата начала", x.startDate], ["Продолжительность", x.duration]
      ].filter(([, value]) => value).map(([label, value]) => `<strong>${label}:</strong> ${esc(value)}`).join("<br>"), "Не указаны.")}
      <h2>Дополнительные сведения</h2><div class="item"><strong>Аллергии:</strong> ${printableValue(state.medical.allergies)}<br><strong>Непереносимость:</strong> ${printableValue(state.medical.intolerances)}<br><strong>Ограничения:</strong> ${printableValue(state.medical.restrictions)}</div>
      <h2>Привычные продукты (проверка не выполнялась)</h2>${list(state.checkedProducts, (x) => `<strong>${esc(x.name || "Без названия")}</strong><br>Причина: ${printableValue(x.reason)}`, "Не добавлены.")}
      <h2>Упражнения (проверка не выполнялась)</h2>${list(state.checkedExercises, (x) => esc(x.name || "Без названия"), "Не добавлены.")}
      <h2>Рекомендации</h2><p>Персональные рекомендации не сформированы. Сведения представлены для удобства пользователя и не являются назначением.</p>`;
  }

  async function importFile(file) {
    if (!file || file.size > 5 * 1024 * 1024) {
      toast("Выберите HTML-файл размером не более 5 МБ.");
      return;
    }
    try {
      const text = await file.text();
      const doc = new DOMParser().parseFromString(text, "text/html");
      const dataNode = doc.getElementById("health-compass-profile");
      if (!dataNode || dataNode.type !== "application/json") throw new Error("В файле не найден профиль Health Compass.");
      const nextState = normalizeImported(JSON.parse(dataNode.textContent || ""));
      state = nextState;
      persist();
      render();
      toast("Профиль восстановлен. Продолжайте с сохранённого этапа.");
    } catch (error) {
      toast(error.message || "Файл не удалось прочитать. Исходные данные не изменены.");
    }
  }

  function addProduct() {
    const name = byId("new-product").value.trim();
    if (!name) { toast("Сначала укажите название продукта."); byId("new-product").focus(); return; }
    state.checkedProducts.push({ name, reason: byId("new-product-reason").value.trim() });
    persist(); render();
  }
  function addExercise() {
    const name = byId("new-exercise").value.trim();
    if (!name) { toast("Сначала укажите название упражнения."); byId("new-exercise").focus(); return; }
    state.checkedExercises.push({ name });
    persist(); render();
  }
  function navigate(nextStep) {
    if (nextStep > state.currentStep) {
      const error = validateBasics();
      if (error) {
        if (state.currentStep !== 0) {
          state.currentStep = 0;
          persist();
          render();
        }
        const box = byId("form-error");
        box.textContent = error;
        box.hidden = false;
        pageContent.querySelector("input:invalid")?.focus();
        return;
      }
    }
    state.currentStep = Math.max(0, Math.min(steps.length - 1, nextStep));
    persist(); render();
  }

  document.addEventListener("input", (event) => {
    if (event.target.matches("[data-path], [data-diagnosis], [data-medicine]")) syncControl(event.target);
  });
  document.addEventListener("change", (event) => {
    if (event.target.matches("[data-path], [data-diagnosis], [data-medicine]")) syncControl(event.target);
  });
  document.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.dataset.goStep !== undefined) { navigate(Number(target.dataset.goStep)); return; }
    if (target.id === "add-diagnosis") { state.diagnoses.push(""); persist(); render(); return; }
    if (target.dataset.removeDiagnosis !== undefined) { state.diagnoses.splice(Number(target.dataset.removeDiagnosis), 1); if (!state.diagnoses.length) state.diagnoses.push(""); persist(); render(); return; }
    if (target.id === "add-medicine") { state.medicines.push({ name: "", dose: "", frequency: "", reason: "", startDate: "", duration: "" }); persist(); render(); return; }
    if (target.dataset.removeMedicine !== undefined) { state.medicines.splice(Number(target.dataset.removeMedicine), 1); persist(); render(); return; }
    if (target.id === "add-product") { addProduct(); return; }
    if (target.dataset.removeProduct !== undefined) { state.checkedProducts.splice(Number(target.dataset.removeProduct), 1); persist(); render(); return; }
    if (target.id === "check-products") { byId("product-check-result").innerHTML = `<div class="check-result">В демонстрационной версии медицинская проверка не выполняется. Никакие выводы о безопасности продукта не сделаны.</div>`; return; }
    if (target.id === "add-exercise") { addExercise(); return; }
    if (target.dataset.removeExercise !== undefined) { state.checkedExercises.splice(Number(target.dataset.removeExercise), 1); persist(); render(); return; }
    if (target.id === "check-exercises") { byId("exercise-check-result").innerHTML = `<div class="check-result">В демонстрационной версии медицинская проверка не выполняется. Никакие выводы о безопасности упражнения не сделаны.</div>`; return; }
    if (target.id === "save-recommendations") { downloadHtml(); return; }
  });
  byId("back-button").addEventListener("click", () => navigate(state.currentStep - 1));
  byId("next-button").addEventListener("click", () => {
    if (state.currentStep < steps.length - 1) navigate(state.currentStep + 1);
    else toast("Данные сохранены в этом браузере. При необходимости скачайте HTML-файл.");
  });
  byId("export-profile").addEventListener("click", downloadHtml);
  byId("clear-profile").addEventListener("click", () => {
    if (!window.confirm("Удалить профиль из этого браузера? Скачанные HTML-файлы останутся на устройстве.")) return;
    localStorage.removeItem(STORAGE_KEY);
    state = emptyState(); render(); toast("Данные профиля удалены из этого браузера.");
  });
  document.addEventListener("change", (event) => {
    if (event.target.id === "import-file") importFile(event.target.files && event.target.files[0]);
  });
  restoreStored();
  render();
})();
