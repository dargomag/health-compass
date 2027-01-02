(function () {
  "use strict";

  const STORAGE_KEY = "health-compass-profile-v1";
  const steps = ["Основные параметры", "Диагнозы и лекарства", "Питание и продукты", "Физическая активность и упражнения", "Паспорт здоровья", "Справочник здоровья"];
  const emptyState = () => ({
    version: 5,
    currentStep: 0,
    personal: { birthDate: "", age: "", sex: "", height: "", weight: "", waist: "", activity: "" },
    diagnoses: [{ name: "", code: "", status: "unclassified", entryType: "unclassified", source: null, originalName: "", foundationUri: "", linearizationUri: "", medicines: [{ name: "", dose: "", frequency: "", startDate: "", duration: "", tradeName: "", ingredient: "", genericName: "", form: "", strength: "", rxcui: "", source: null }] }],
    medical: { allergies: "", intolerances: "", restrictions: "" },
    doctorNutrition: "",
    doctorActivity: "",
    checkedProducts: [],
    checkedExercises: []
  });
  let state = emptyState();
  let toastTimer;
  const drugSearchCache = new Map();
  let pendingVoicePreview = null;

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

  function normalizeMedicine(item) {
    return {
      name: safeString(item && item.name, 200),
      dose: safeString(item && item.dose, 200),
      frequency: safeString(item && item.frequency, 200),
      startDate: safeString(item && item.startDate, 10),
      duration: safeString(item && item.duration, 200),
      tradeName: safeString(item && item.tradeName, 200),
      ingredient: safeString(item && item.ingredient, 300),
      genericName: safeString(item && item.genericName, 300),
      form: safeString(item && item.form, 200),
      strength: safeString(item && item.strength, 200),
      rxcui: safeString(item && item.rxcui, 30),
      source: item && item.source && typeof item.source === "object" ? {
        name: safeString(item.source.name, 200),
        url: safeString(item.source.url, 500),
        checkedAt: safeString(item.source.checkedAt, 30),
        version: safeString(item.source.version, 100)
      } : null
    };
  }

  function normalizeImported(input) {
    if (!input || typeof input !== "object" || ![1, 2, 3, 4, 5].includes(input.version)) throw new Error("Формат файла не поддерживается.");
    const result = emptyState();
    const personal = input.personal && typeof input.personal === "object" ? input.personal : {};
    result.personal = {
      birthDate: safeString(personal.birthDate, 10),
      age: safeString(String(personal.age == null ? "" : personal.age), 3),
      sex: ["male", "female"].includes(personal.sex) ? personal.sex : "",
      height: safeString(String(personal.height == null ? "" : personal.height), 6),
      weight: safeString(String(personal.weight == null ? "" : personal.weight), 6),
      waist: safeString(String(personal.waist == null ? "" : personal.waist), 6),
      activity: ["low", "moderate", "high"].includes(personal.activity) ? personal.activity : ""
    };
    if (Array.isArray(input.diagnoses) && input.diagnoses.length) {
      result.diagnoses = input.diagnoses.slice(0, 100).map((item) => {
        if (typeof item === "string") return { name: safeString(item, 1000), code: "", status: "unclassified", entryType: "unclassified", source: null, originalName: "", foundationUri: "", linearizationUri: "", medicines: [{ name: "", dose: "", frequency: "", startDate: "", duration: "", tradeName: "", ingredient: "", genericName: "", form: "", strength: "", rxcui: "", source: null }] };
        const medicines = Array.isArray(item && item.medicines)
          ? item.medicines.slice(0, 100).map(normalizeMedicine)
          : [];
        if (!medicines.length) medicines.push({ name: "", dose: "", frequency: "", startDate: "", duration: "", tradeName: "", ingredient: "", genericName: "", form: "", strength: "", rxcui: "", source: null });
        return {
          name: safeString(item && item.name, 1000),
          code: safeString(item && item.code, 100),
          status: ["doctor", "symptom", "unclassified"].includes(item && item.status) ? item.status : "unclassified",
          entryType: ["symptom", "complaint", "disease", "diagnosis", "unclassified"].includes(item && item.entryType) ? item.entryType : "unclassified",
          source: item && item.source && typeof item.source === "object" ? {
            name: safeString(item.source.name, 200), url: safeString(item.source.url, 500),
            checkedAt: safeString(item.source.checkedAt, 30), version: safeString(item.source.version, 100)
          } : null,
          originalName: safeString(item && item.originalName, 1000),
          foundationUri: safeString(item && item.foundationUri, 500),
          linearizationUri: safeString(item && item.linearizationUri, 500),
          medicines
        };
      });
    }
    if (Array.isArray(input.medicines) && input.medicines.length) {
      const legacyMedicines = input.medicines.slice(0, 100).map(normalizeMedicine);
      if (legacyMedicines.length) result.diagnoses[0].medicines = legacyMedicines;
    }
    const medical = input.medical && typeof input.medical === "object" ? input.medical : {};
    result.medical = {
      allergies: safeString(medical.allergies, 3000),
      intolerances: safeString(medical.intolerances, 3000),
      restrictions: safeString(medical.restrictions, 3000)
    };
    result.doctorNutrition = safeString(input.doctorNutrition, 3000);
    result.doctorActivity = safeString(input.doctorActivity, 3000);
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
      if (saved) {
        state = normalizeImported(JSON.parse(saved));
        persist();
      }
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
    pageContent.innerHTML = [renderBasics, renderMedical, renderProducts, renderActivity, renderSummary, renderHandbook][state.currentStep]();
    if (state.currentStep === 1) {
      setupSearchTools();
      pageContent.querySelectorAll("[data-diagnosis-search]").forEach(setupDiagnosisSearchInput);
      pageContent.querySelectorAll("[data-medicine-search]").forEach(setupDrugSearchInput);
    }
    pageContent.focus({ preventScroll: true });
  }

  function renderBasics() {
    const p = state.personal;
    return `<p class="eyebrow">НАЧАЛО ПУТИ</p>
      <h1>Основные параметры</h1>
      <p class="intro">Заполните профиль, чтобы собрать важную информацию о здоровье в одном месте. Все данные вводите только вы.</p>
      <div class="callout">«Помни! Что полезно для одного, может быть вредно для другого. Пользуйтесь данными доказательной медицины!»</div>
      <section class="factor-overview" aria-labelledby="factor-heading">
        <h2 id="factor-heading">ЧЕТЫРЕ ГРУППЫ ФАКТОРОВ, ВЛИЯЮЩИХ НА ЗДОРОВЬЕ</h2>
        <div class="factor-range-grid">
          <article class="factor-range"><div><span>Образ жизни</span><strong>50–55%</strong></div></article>
          <article class="factor-range"><div><span>Наследственность</span><strong>15–20%</strong></div></article>
          <article class="factor-range"><div><span>Окружающая среда</span><strong>20–25%</strong></div></article>
          <article class="factor-range"><div><span>Медицинское обеспечение</span><strong>10–15%</strong></div></article>
        </div>
        <p class="factor-source">По исторической оценке Межведомственной комиссии Совета безопасности Российской Федерации по охране здоровья населения (1994). Эти показатели представляют собой ориентировочную модель для населения, а не индивидуальный прогноз и не универсальный закон.</p>
        <a class="factor-link" href="https://niioz.ru/upload/iblock/447/447dc497e6ead2a103f1429ad2f4cea1.pdf" target="_blank" rel="noopener noreferrer">Источник: НИИ организации здравоохранения и медицинского менеджмента</a>
      </section>
      <h2>Основные параметры</h2>
      <div class="form-grid">
        <div class="field"><label for="birthDate">Дата рождения <span class="hint">(или укажите возраст)</span></label><input id="birthDate" type="date" max="${new Date().toISOString().slice(0, 10)}" data-path="personal.birthDate" ${valueAttr(p.birthDate)}></div>
        <div class="field"><label for="age">Возраст, полных лет</label><input id="age" type="number" min="1" max="120" inputmode="numeric" data-path="personal.age" ${valueAttr(p.age)}>${voiceFieldMarkup("age")}</div>
        <div class="field full"><span class="field-label">Биологический пол</span><div class="choice-row">
          ${[["male", "Мужской"], ["female", "Женский"]].map(([val, label]) => `<label class="choice"><input type="radio" name="sex" value="${val}" data-path="personal.sex" ${p.sex === val ? "checked" : ""}> ${label}</label>`).join("")}
        </div></div>
        <div class="field"><label for="height">Рост, см <span class="required">*</span></label><input id="height" type="number" min="50" max="250" step="0.1" inputmode="decimal" data-path="personal.height" ${valueAttr(p.height)} required>${voiceFieldMarkup("height")}</div>
        <div class="field"><label for="weight">Вес, кг <span class="required">*</span></label><input id="weight" type="number" min="2" max="500" step="0.1" inputmode="decimal" data-path="personal.weight" ${valueAttr(p.weight)} required>${voiceFieldMarkup("weight")}</div>
        <div class="field"><label for="waist">Окружность талии, см</label><input id="waist" type="number" min="20" max="250" step="0.1" inputmode="decimal" data-path="personal.waist" ${valueAttr(p.waist)}>${voiceFieldMarkup("waist")}</div>
        <div class="field"><label for="activity">Физическая активность</label><select id="activity" data-path="personal.activity"><option value="">Не указывать</option><option value="low" ${p.activity === "low" ? "selected" : ""}>Низкая</option><option value="moderate" ${p.activity === "moderate" ? "selected" : ""}>Умеренная</option><option value="high" ${p.activity === "high" ? "selected" : ""}>Высокая</option></select></div>
      </div>
      <h2>Ежедневные привычки для здоровья</h2>
      <div class="info-grid">
        <article class="info-card"><h3>Ходьба</h3><p>5–6 тысяч шагов в день — ориентир, а не универсальная норма.</p></article>
        <article class="info-card"><h3>Жидкость</h3><p>1,5–2 литра в день — общий ориентир; потребность зависит от здоровья, активности, климата и других факторов.</p></article>
      </div>
      <p class="hint">Индивидуальные рекомендации обсудите со специалистом, особенно при хронических заболеваниях или ограничениях по жидкости.</p>
      <h2>Продолжить с сохранённым профилем</h2>
      <div class="field"><label for="import-file">Загрузить ранее сохранённый HTML-файл</label><input id="import-file" type="file" accept=".html,.htm,text/html"><small>Файл будет обработан локально. Его HTML-код не исполняется.</small></div>`;
  }

  function diagnosisSourceMarkup(diagnosis, diagnosisIndex) {
    if (!diagnosis.code && !diagnosis.source) return `<div class="source-meta" id="diagnosis-source-${diagnosisIndex}"></div>`;
    const source = diagnosis.source || {};
    return `<div class="source-meta" id="diagnosis-source-${diagnosisIndex}"><strong>МКБ-11:</strong> ${esc(diagnosis.code || "код не указан")}<br>
      ${diagnosis.originalName ? `<strong>Название записи:</strong> ${esc(diagnosis.originalName)}<br>` : ""}
      ${diagnosis.entryType ? `<strong>Тип справочной записи:</strong> ${esc(({ symptom: "симптом или жалоба", complaint: "жалоба", disease: "запись заболевания", diagnosis: "запись диагноза", unclassified: "справочник не сообщил тип записи" })[diagnosis.entryType] || "справочник не сообщил тип записи")}<br>` : ""}
      <strong>Справочник:</strong> ${source.url ? `<a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.name || "МКБ-11 — ВОЗ")}</a>` : "МКБ-11 — ВОЗ"}${source.checkedAt ? `<br><small>Проверено: ${esc(source.checkedAt)}${source.version ? `; версия: ${esc(source.version)}` : ""}</small>` : ""}</div>`;
  }

  function medicineSourceMarkup(medicine, diagnosisIndex, medicineIndex) {
    const source = medicine.source;
    const id = `medicine-source-${diagnosisIndex}-${medicineIndex}`;
    if (!source && !medicine.rxcui) return `<div class="source-meta full" id="${id}"></div>`;
    return `<div class="source-meta full" id="${id}"><strong>Торговое название:</strong> ${esc(medicine.tradeName || medicine.name || "не указано")}<br>
      <strong>МНН / действующее вещество:</strong> ${esc(medicine.genericName || medicine.ingredient || "не указано")}<br>
      ${medicine.form ? `<strong>Форма:</strong> ${esc(medicine.form)}<br>` : ""}
      ${medicine.strength ? `<strong>Доза формы:</strong> ${esc(medicine.strength)}<br>` : ""}
      ${medicine.rxcui ? `<strong>RxCUI:</strong> ${esc(medicine.rxcui)}<br>` : ""}
      ${source ? `<strong>Справочник:</strong> <a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.name)}</a>${source.checkedAt ? `<br><small>Проверено: ${esc(source.checkedAt)}${source.version ? `; версия: ${esc(source.version)}` : ""}</small>` : ""}` : ""}</div>`;
  }

  const icdSearchCache = new Map();
  const diagnosisSearchTimers = new Map();

  function setupSearchTools() {
    // The direct ICD API search is configured below by setupDiagnosisSearchInput.
  }

  function setupDiagnosisSearchInput(input) {
    if (!input) return;
    input.addEventListener("input", () => {
      const diagnosisIndex = Number(input.dataset.diagnosisSearch);
      clearTimeout(diagnosisSearchTimers.get(diagnosisIndex));
      const timer = setTimeout(() => searchIcd(input.value.trim(), diagnosisIndex), 350);
      diagnosisSearchTimers.set(diagnosisIndex, timer);
    });
  }

  function stripHtml(value) {
    const template = document.createElement("template");
    template.innerHTML = String(value || "");
    return (template.content.textContent || "").replace(/\s+/g, " ").trim();
  }

  async function searchIcd(query, diagnosisIndex) {
    const resultsContainer = byId(`icd-results-${diagnosisIndex}`);
    if (!resultsContainer) return;
    if (query.length < 2) { resultsContainer.innerHTML = ""; return; }
    resultsContainer.innerHTML = `<div class="search-status">Поиск в МКБ-11…</div>`;
    try {
      const url = `https://icd11restapi-developer-test.azurewebsites.net/icd/release/11/2026-01/mms/search?q=${encodeURIComponent(query)}&flatResults=true&highlightingEnabled=false&language=ru`;
      const response = await fetch(url, { headers: { "Accept": "application/json", "API-Version": "v2", "Accept-Language": "ru" } });
      if (!response.ok) throw new Error(`ICD API ${response.status}`);
      const payload = await response.json();
      const items = (payload.destinationEntities || payload.entities || []).slice(0, 8).map((entity) => {
        const title = stripHtml(entity.title || entity.label || entity.bestMatchText || "");
        const originalName = stripHtml(entity.originalTitle || entity.stemTitle || entity.title || "");
        return {
          name: title,
          originalName: originalName || title,
          code: String(entity.theCode || entity.code || "").trim(),
          foundationUri: String(entity.id || entity.foundationUri || ""),
          linearizationUri: String(entity.id || entity.linearizationUri || ""),
          entryType: "unclassified"
        };
      }).filter((item) => item.name);
      if (!items.length) {
        resultsContainer.innerHTML = `<div class="search-status">Совпадений МКБ-11 не найдено. Можно оставить ручное описание и выбрать статус самостоятельно.</div>`;
        return;
      }
      icdSearchCache.set(String(diagnosisIndex), items);
      resultsContainer.innerHTML = items.map((item, index) =>
        `<button class="search-option" type="button" data-icd-result="${diagnosisIndex}.${index}">
          <strong>${esc(item.name)}</strong>
          ${item.code ? `<span>Код МКБ-11: ${esc(item.code)}</span>` : ""}
          <span>Тип: справочник не сообщает тип записи; выберите статус самостоятельно</span>
          <small>МКБ-11 — ВОЗ; источник для проверки записи</small>
        </button>`).join("");
    } catch (error) {
      resultsContainer.innerHTML = `<div class="search-status search-unavailable">Поиск МКБ-11 временно недоступен. Можно продолжить ручной ввод. Старые подсказки не используются.</div>`;
    }
  }

  const drugSearchTimers = new Map();
  function setupDrugSearchInput(input) {
    if (!input) return;
    input.addEventListener("input", () => {
      const [diagnosisIndex, medicineIndex] = input.dataset.medicineSearch.split(".").map(Number);
      const key = `${diagnosisIndex}-${medicineIndex}`;
      clearTimeout(drugSearchTimers.get(key));
      const timer = setTimeout(() => searchMedicines(input.value.trim(), diagnosisIndex, medicineIndex), 350);
      drugSearchTimers.set(key, timer);
    });
  }

  async function searchMedicines(query, diagnosisIndex, medicineIndex) {
    const resultsContainer = byId(`medicine-results-${diagnosisIndex}-${medicineIndex}`);
    if (!resultsContainer) return;
    if (query.length < 2) { resultsContainer.innerHTML = ""; return; }
    resultsContainer.innerHTML = `<div class="search-status">Поиск в RxTerms/RxNav…</div>`;
    try {
      const response = await fetch(`https://clinicaltables.nlm.nih.gov/api/rxterms/v3/search?terms=${encodeURIComponent(query)}&ef=STRENGTHS_AND_FORMS,RXCUIS`);
      if (!response.ok) throw new Error("RxTerms unavailable");
      const payload = await response.json();
      const names = payload[1] || [];
      const strengths = payload[2]?.STRENGTHS_AND_FORMS || [];
      const rxcuis = payload[2]?.RXCUIS || [];
      if (!names.length) {
        resultsContainer.innerHTML = `<div class="search-status">Совпадений в справочнике не найдено. Можно продолжить ручной ввод.</div>`;
        return;
      }
      const checkedAt = new Date().toISOString().slice(0, 10);
      const items = names.slice(0, 8).map((name, index) => ({
        name,
        rxcui: String(rxcuis[index]?.[0] || ""),
        strength: Array.isArray(strengths[index]) ? strengths[index].join("; ") : String(strengths[index] || ""),
        source: { name: "RxTerms — NLM Clinical Tables / RxNav", url: "https://clinicaltables.nlm.nih.gov/", checkedAt, version: "NLM current API" }
      }));
      const cacheKey = `${diagnosisIndex}.${medicineIndex}`;
      drugSearchCache.set(cacheKey, items);
      resultsContainer.innerHTML = items.map((item, index) =>
        `<button class="search-option" type="button" data-drug-result="${cacheKey}.${index}">
          <strong>${esc(item.name)}</strong>
          ${item.strength ? `<span>${esc(item.strength)}</span>` : ""}
          ${item.rxcui ? `<small>RxCUI: ${esc(item.rxcui)}</small>` : ""}
          <small>Источник: NLM RxTerms/RxNav · проверено ${esc(item.source.checkedAt)}</small>
        </button>`).join("");
    } catch (error) {
      resultsContainer.innerHTML = `<div class="search-status search-unavailable">Поиск лекарств временно недоступен. Можно продолжить ручной ввод. Данные не сохраняются из недоступного справочника.</div>`;
    }
  }

  async function fetchMedicineDetails(rxcui, diagnosisIndex, medicineIndex) {
    if (!rxcui) return;
    try {
      const response = await fetch(`https://rxnav.nlm.nih.gov/REST/rxcui/${encodeURIComponent(rxcui)}/related.json?tty=IN+SCD+SBD+DF`);
      if (!response.ok) return;
      const payload = await response.json();
      const groups = payload?.allRelatedGroup?.conceptGroup || [];
      const ingredientGroup = groups.find((group) => group.tty === "IN");
      const formGroup = groups.find((group) => group.tty === "DF");
      const ingredient = ingredientGroup?.conceptProperties?.[0]?.name;
      const form = formGroup?.conceptProperties?.[0]?.name;
      const medicine = state.diagnoses[diagnosisIndex]?.medicines[medicineIndex];
      if (!medicine) return;
      if (ingredient) medicine.ingredient = ingredient;
      if (ingredient) medicine.genericName = ingredient;
      if (form) medicine.form = form;
      persist();
      const sourceContainer = byId(`medicine-source-${diagnosisIndex}-${medicineIndex}`);
      if (sourceContainer) sourceContainer.outerHTML = medicineSourceMarkup(medicine, diagnosisIndex, medicineIndex);
    } catch (error) {
      // Selection remains usable from RxTerms even if RxNav detail lookup fails.
    }
  }

  function renderMedical() {
    return `<p class="eyebrow">ВАША ИНФОРМАЦИЯ</p><h1>Диагнозы и лекарства</h1>
      <p class="intro">Указывайте подтверждённые врачом диагнозы отдельно от жалоб и симптомов. Все записи можно исправить вручную.</p>
      <section class="voice-panel" aria-labelledby="voice-heading">
        <div class="voice-panel-head">
          <div><h2 id="voice-heading">Голосовой ввод</h2><p class="hint">Подойдёт для заполнения по фразе целиком. Результат сначала появится для проверки.</p></div>
          <button class="button button-secondary" id="voice-start" type="button">🎙 Начать запись</button>
        </div>
        <p class="voice-privacy">КЗ не получает аудио или данные о здоровье на свой сервер. Перед записью нужно отдельно разрешить браузеру распознавать речь: поставщик браузера может обрабатывать аудио вне сайта.</p>
        <label class="voice-consent"><input id="voice-consent" type="checkbox"> Я разрешаю браузеру выполнить распознавание речи и понимаю, что аудио может обрабатываться его поставщиком вне сайта.</label>
        <label class="field" for="voice-review">Распознанная фраза для проверки</label>
        <textarea id="voice-review" maxlength="3000" placeholder="Произнесите или вставьте текст для предварительного разбора"></textarea>
        <div class="voice-actions"><button class="button button-secondary" id="voice-preview" type="button">Показать для проверки</button><button class="button button-primary" id="voice-confirm" type="button" disabled>Подтвердить и сохранить</button></div>
        <div id="voice-preview-result" class="voice-preview-result" aria-live="polite"></div>
      </section>
      <div class="callout warning">Поиск справочника помогает найти формулировку записи. Он не устанавливает диагноз и не подтверждает состояние пользователя.</div>
      <div class="section-heading"><div><h2>Диагнозы и жалобы</h2><p class="hint">Для каждой записи отдельно укажите, установлен ли диагноз врачом или это жалоба/симптом.</p></div></div>
      <div class="record-list" id="diagnosis-list">${state.diagnoses.map((diagnosis, diagnosisIndex) => `<article class="diagnosis-editor">
        <div class="record-editor-head"><strong class="diagnosis-label">ДИАГНОЗ № ${diagnosisIndex + 1}</strong>${state.diagnoses.length > 1 ? `<button class="button button-remove" type="button" data-remove-diagnosis="${diagnosisIndex}" aria-label="Удалить диагноз ${diagnosisIndex + 1}">Удалить диагноз</button>` : ""}</div>
        <div class="field"><label for="diagnosis-${diagnosisIndex}">Поиск диагноза или ввод жалобы</label><input id="diagnosis-${diagnosisIndex}" type="search" maxlength="1000" autocomplete="off" data-diagnosis="${diagnosisIndex}" data-diagnosis-search="${diagnosisIndex}" ${valueAttr(diagnosis.name)} aria-describedby="diagnosis-help-${diagnosisIndex}">${voiceFieldMarkup(`diagnosis-${diagnosisIndex}`)}<small id="diagnosis-help-${diagnosisIndex}">По мере ввода будут предложены записи МКБ-11. Варианты можно пропустить и оставить описание вручную.</small></div>
        <div class="search-results icd-results" id="icd-results-${diagnosisIndex}" aria-live="polite"></div>
        ${diagnosisSourceMarkup(diagnosis, diagnosisIndex)}
        <div class="field"><label for="diagnosis-status-${diagnosisIndex}">Статус записи</label><select id="diagnosis-status-${diagnosisIndex}" data-diagnosis-status="${diagnosisIndex}">
          <option value="doctor" ${diagnosis.status === "doctor" ? "selected" : ""}>Диагноз, установленный врачом</option>
          <option value="symptom" ${diagnosis.status === "symptom" ? "selected" : ""}>Жалоба или симптом</option>
          <option value="unclassified" ${diagnosis.status === "unclassified" ? "selected" : ""}>Пользовательское описание, не классифицированное справочником</option>
        </select></div>
        <h3 class="medicine-heading">Принимаемые лекарства</h3>
        <div class="record-list medicine-list">${diagnosis.medicines.length ? diagnosis.medicines.map((medicine, medicineIndex) =>
          `<div class="record-editor medicine-editor">
            <div class="record-editor-head"><strong>Препарат ${medicineIndex + 1}</strong><button class="button button-remove" type="button" data-remove-medicine="${diagnosisIndex}.${medicineIndex}" aria-label="Удалить препарат ${medicineIndex + 1} у диагноза ${diagnosisIndex + 1}">Удалить лекарство</button></div>
            <div class="form-grid">
              <div class="field full"><label for="medicine-${diagnosisIndex}-${medicineIndex}-name">${medicineIndex === 0 ? "Лекарство, назначенное врачом!" : "Поиск препарата"}</label><input id="medicine-${diagnosisIndex}-${medicineIndex}-name" type="search" maxlength="200" autocomplete="off" data-medicine="${diagnosisIndex}.${medicineIndex}.name" data-medicine-search="${diagnosisIndex}.${medicineIndex}" ${valueAttr(medicine.name)}>${voiceFieldMarkup(`medicine-${diagnosisIndex}-${medicineIndex}-name`)}<div class="search-results" id="medicine-results-${diagnosisIndex}-${medicineIndex}" aria-live="polite"></div><small>Поиск по торговому названию или МНН через RxTerms/RxNav. Ручной ввод сохраняется, если совпадение не найдено.</small></div>
              ${medicineSourceMarkup(medicine, diagnosisIndex, medicineIndex)}
              ${medicineField(diagnosisIndex, medicineIndex, "dose", "Дозировка", medicine.dose)}
              ${medicineField(diagnosisIndex, medicineIndex, "frequency", "Кратность приёма", medicine.frequency)}
              <div class="field"><label for="medicine-${diagnosisIndex}-${medicineIndex}-startDate">Дата начала</label><input id="medicine-${diagnosisIndex}-${medicineIndex}-startDate" type="date" data-medicine="${diagnosisIndex}.${medicineIndex}.startDate" ${valueAttr(medicine.startDate)}></div>
              ${medicineField(diagnosisIndex, medicineIndex, "duration", "Продолжительность или постоянный приём", medicine.duration)}
            </div>
          </div>`).join("") : `<div class="muted-empty">Лекарства для этого диагноза не добавлены.</div>`}</div>
        <button class="button button-add" type="button" data-add-medicine="${diagnosisIndex}">＋ Добавить лекарство</button>
      </article>`).join("")}</div>
      <button class="button button-add" id="add-diagnosis" type="button">＋ Добавить диагноз</button>
      <h2>Дополнительные сведения о здоровье</h2>
      <div class="form-grid">
        ${textareaField("medical.allergies", "Аллергии", state.medical.allergies)}
        ${textareaField("medical.intolerances", "Непереносимость препаратов и продуктов", state.medical.intolerances)}
        ${textareaField("medical.restrictions", "Другие важные ограничения", state.medical.restrictions, true)}
      </div>
      <p class="hint">Все разделы этой страницы можно не заполнять.</p>`;
  }

  function medicineField(diagnosisIndex, medicineIndex, key, label, value) {
    const id = `medicine-${diagnosisIndex}-${medicineIndex}-${key}`;
    return `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="text" maxlength="200" data-medicine="${diagnosisIndex}.${medicineIndex}.${key}" ${valueAttr(value)}>${voiceFieldMarkup(id)}</div>`;
  }
  function textareaField(path, label, value, full) {
    const id = path.replace(".", "-");
    return `<div class="field${full ? " full" : ""}"><label for="${id}">${label}</label><textarea id="${id}" maxlength="3000" data-path="${path}">${esc(value)}</textarea>${voiceFieldMarkup(id)}</div>`;
  }
  function voiceFieldMarkup(id) {
    return `<div class="dictation-controls"><button class="button button-quiet" type="button" data-dictate-target="${esc(id)}">🎙 Ввести голосом</button><div class="dictation-review" id="dictation-review-${esc(id)}" aria-live="polite"></div></div>`;
  }

  function productCards() {
    if (!state.checkedProducts.length) return `<div class="muted-empty">Пока нет записей. Здесь будут отображаться продукты и результаты их проверки, если такая функция появится в будущей версии.</div>`;
    return state.checkedProducts.map((item, index) => `<article class="record-card"><div class="record-editor-head"><h3>${esc(item.name || "Продукт без названия")}</h3><button class="button button-remove" type="button" data-remove-product="${index}">Удалить</button></div>
      <p><strong>Причина употребления:</strong> ${esc(item.reason || "Не указана")}</p><div class="check-result">Демонстрация: проверка не выполнялась. Запись сохранена только в вашем профиле.</div></article>`).join("");
  }
  function nutritionRecommendationsMarkup() {
    return `<section class="information-level orders-level"><p class="eyebrow">УРОВЕНЬ 1 · НАЗНАЧЕНИЯ ВРАЧА</p><h2>Назначения сохранены в профиле</h2><p>КЗ не изменяет и не отменяет этот текст.</p></section>
      <section class="information-level personal-level"><p class="eyebrow">УРОВЕНЬ 2 · ПЕРСОНАЛЬНЫЕ РЕКОМЕНДАЦИИ КЗ</p><h2>В прототипе не формируются</h2><p>Приложение пока не сопоставляет питание с вашим профилем. Ниже можно сохранить привычные продукты, но их проверка не выполняется и выводов о безопасности нет.</p>
      <div class="callout warning">Если будущая рекомендация разойдётся с назначением врача, КЗ должен показать основания и источники; в этой версии автоматического сравнения нет.</div></section>
      <section class="information-level reference-level"><p class="eyebrow">УРОВЕНЬ 3 · ОБЩИЙ СПРАВОЧНИК</p><p>Нейтральные общие материалы доступны отдельно и не учитывают персональный профиль.</p><button class="button button-secondary" type="button" data-go-step="5">Открыть справочник здоровья</button></section>
      <h2>Проверить привычные продукты</h2><p class="hint">Сохраните название продукта и при необходимости причину употребления. Проверка не выполняется.</p>
      <div class="form-grid">
        <div class="field"><label for="new-product">Название продукта</label><input id="new-product" type="text" maxlength="200" placeholder="Например, название продукта"></div>
        <div class="field"><label for="new-product-reason">Причина употребления</label><input id="new-product-reason" type="text" maxlength="500" placeholder="Например, совет врача"></div>
      </div>
      <button class="button button-add" id="add-product" type="button">＋ Добавить продукт</button>
      <div class="record-list" id="product-list">${productCards()}</div>
      <button class="button button-secondary" id="check-products" type="button">Проверить</button><div id="product-check-result" aria-live="polite"></div>
      <h2>Справочники и источники</h2>${referencesMarkup()}`;
  }
  function renderProducts() {
    return `<p class="eyebrow">ПИТАНИЕ</p><h1>Питание и продукты</h1>
      <section class="doctor-nutrition orders-level">
        <p class="eyebrow">УРОВЕНЬ 1 · НАЗНАЧЕНИЯ ВРАЧА</p>
        <div class="field"><label for="doctor-nutrition">Диета и продукты, рекомендованные врачом</label><textarea id="doctor-nutrition" maxlength="3000" data-path="doctorNutrition" placeholder="Укажите назначения или напишите «Нет»">${esc(state.doctorNutrition)}</textarea>${voiceFieldMarkup("doctor-nutrition")}<small>Укажите назначения либо напишите «Нет», чтобы перейти к следующим разделам.</small></div>
        <button class="button button-secondary" type="button" data-go-step="5">Открыть справочник здоровья</button>
      </section>
      <div id="nutrition-recommendations">${state.doctorNutrition.trim() ? nutritionRecommendationsMarkup() : `<div class="muted-empty">Сначала заполните поле назначений врача или укажите «Нет». До этого разделы рекомендаций и проверки не отображаются.</div>`}</div>`;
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
  function referencesCompactMarkup() {
    return `<aside class="references-compact" aria-label="Справочники и источники">
      <p>Справочники и источники</p>
      <ul class="ref-links">
        <li><a href="https://icd.who.int/" target="_blank" rel="noopener noreferrer">МКБ-11</a></li>
        <li><a href="https://www.who.int/news-room/fact-sheets/detail/healthy-diet" target="_blank" rel="noopener noreferrer">Питание и диеты — ВОЗ</a></li>
        <li><a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer">Справочные данные о продуктах</a></li>
        <li><a href="https://pubmed.ncbi.nlm.nih.gov/" target="_blank" rel="noopener noreferrer">Научные публикации — PubMed</a></li>
      </ul>
    </aside>`;
  }

  function handbookSources(sources) {
    return `<p class="handbook-sources"><strong>Источники:</strong> ${sources.map(([label, url]) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`).join(" · ")}</p>`;
  }

  function handbookCard(title, points, sources) {
    return `<article class="handbook-card"><h3>${title}</h3><dl>${points.map(([label, text]) => `<div><dt>${label}</dt><dd>${text}</dd></div>`).join("")}</dl>${handbookSources(sources)}</article>`;
  }

  function renderHandbook() {
    const sources = {
      whoDiet: ["ВОЗ: здоровое питание", "https://www.who.int/news-room/fact-sheets/detail/healthy-diet"],
      whoActivity: ["ВОЗ: физическая активность", "https://www.who.int/news-room/fact-sheets/detail/physical-activity"],
      nhsWater: ["NHS: вода, напитки и гидратация", "https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/water-drinks-nutrition/"],
      nhlbiHeart: ["NHLBI: жизнь с сердечной недостаточностью", "https://www.nhlbi.nih.gov/health/heart-failure/living-with"],
      efsaCaffeine: ["EFSA: кофеин", "https://www.efsa.europa.eu/en/topics/topic/caffeine"],
      nhsVegan: ["NHS: веганское питание", "https://www.nhs.uk/live-well/eat-well/how-to-eat-a-balanced-diet/the-vegan-diet/"],
      nhsVegetarian: ["NHS: вегетарианское питание", "https://www.nhs.uk/live-well/eat-well/how-to-eat-a-balanced-diet/the-vegetarian-diet/"],
      nhlbiDash: ["NHLBI: план питания DASH", "https://www.nhlbi.nih.gov/health/dash-eating-plan"],
      epaMold: ["EPA: влажность и плесень в помещении", "https://www.epa.gov/mold/mold-course-chapter-2"],
      cdcMold: ["CDC: плесень и здоровье", "https://www.cdc.gov/mold-health/about/index.html"],
      nhlbiSleep: ["NHLBI: сон", "https://www.nhlbi.nih.gov/health/sleep"],
      pubmedMediterranean: ["PubMed: исследования средиземноморского питания", "https://pubmed.ncbi.nlm.nih.gov/?term=mediterranean+diet+systematic+review"],
      pubmedKeto: ["PubMed: исследования кетогенного питания", "https://pubmed.ncbi.nlm.nih.gov/?term=ketogenic+diet+systematic+review"],
      pubmedLowCarb: ["PubMed: исследования низкоуглеводного питания", "https://pubmed.ncbi.nlm.nih.gov/?term=low+carbohydrate+diet+systematic+review"],
      pubmedFasting: ["PubMed: исследования интервального голодания", "https://pubmed.ncbi.nlm.nih.gov/?term=intermittent+fasting+systematic+review"],
      cdcPool: ["CDC: плавание и здоровье", "https://www.cdc.gov/healthy-swimming/about/index.html"],
      cdcPoolChemicals: ["CDC: раздражение от химикатов в бассейне", "https://www.cdc.gov/healthy-swimming/prevention/preventing-eye-irritation-from-pool-chemicals.html"],
      cdcAsthma: ["CDC: об астме", "https://www.cdc.gov/asthma/about/index.html"],
      kidneyHydration: ["National Kidney Foundation: вода и здоровье почек", "https://www.kidney.org/kidney-topics/hydrate"],
      mayoCaffeineBp: ["Mayo Clinic: кофеин и артериальное давление", "https://www.mayoclinic.org/diseases-conditions/high-blood-pressure/expert-answers/blood-pressure/faq-20058543"]
    };
    const sourcesFor = (...keys) => keys.map((key) => sources[key]);
    const diets = [
      {
        title: "Средиземноморский рацион",
        points: [
          ["Основная идея и принципы", "Образец рациона, а не строгий единый набор правил; акцент на разнообразной растительной пище."],
          ["Преобладают", "Овощи, фрукты, бобовые, цельные злаки, орехи и ненасыщенные растительные масла; часто включают рыбу."],
          ["Ограничивается", "Обычно уменьшают долю сильно переработанных продуктов, избытка соли, сладостей и некоторых мясных продуктов."],
          ["Для каких целей изучался", "В том числе в контексте сердечно-сосудистого здоровья и качества рациона."],
          ["Что известно и возможные преимущества", "Исследования оценивают целые модели питания; результаты не обещают одинакового эффекта каждому человеку."],
          ["Недостатки и риски", "Название не гарантирует сбалансированность конкретного меню; учитывать нужно аллергию, доступность и назначения."],
          ["Кому может не подходить", "Единого запрета по названию нет; индивидуальные ограничения и лечебные назначения требуют отдельного учёта."]
        ],
        refs: sourcesFor("whoDiet", "pubmedMediterranean")
      },
      {
        title: "DASH",
        points: [
          ["Основная идея и принципы", "План питания NHLBI с общими целями по группам продуктов и натрию; это не индивидуальное назначение."],
          ["Преобладают", "Овощи, фрукты, цельные злаки, бобовые, орехи, рыба и другие источники белка; детали — в первоисточнике."],
          ["Ограничивается", "План предлагает ограничивать продукты с избытком насыщенных жиров, сладкие напитки и натрий."],
          ["Для каких целей изучалась", "План разрабатывался для изучения влияния рациона на артериальное давление и сердечно-сосудистое здоровье."],
          ["Что известно и возможные преимущества", "NHLBI описывает рацион как гибкий сбалансированный план; пищевые цели и порции зависят от потребностей."],
          ["Недостатки и риски", "Изменение потребления натрия, калия и других компонентов может быть неподходящим при некоторых заболеваниях."],
          ["Кому может не подходить", "Людям с ограничениями по минералам/жидкости или лечебным рационом следует согласовать изменения с врачом."]
        ],
        refs: sourcesFor("nhlbiDash", "whoDiet")
      },
      {
        title: "Кетогенный рацион",
        points: [
          ["Основная идея и принципы", "Очень сильно ограничивает углеводы и меняет долю жиров и белков; точные схемы различаются."],
          ["Преобладают", "Состав зависит от выбранной схемы; сама метка «кето» не подтверждает качество или полноту рациона."],
          ["Ограничивается", "Большинство зерновых, многих фруктов и бобовых может быть резко меньше, но конкретные схемы неодинаковы."],
          ["Для каких целей изучался", "Очень низкоуглеводные режимы используются в некоторых клинических контекстах; это не означает, что они нужны всем."],
          ["Что известно и возможные преимущества", "Опубликованные исследования относятся к разным группам и целям; универсального вывода для каждого человека нет."],
          ["Недостатки и риски", "Ограничительный режим может затруднять разнообразие питания; возможные эффекты и риски зависят от человека и схемы."],
          ["Кому может не подходить", "При хроническом заболевании, беременности, приёме препаратов или лечебном рационе не начинать без консультации специалиста."]
        ],
        refs: sourcesFor("whoDiet", "pubmedKeto")
      },
      {
        title: "Низкоуглеводный рацион",
        points: [
          ["Основная идея и принципы", "Снижает долю углеводов; определения и степень ограничения в исследованиях различаются."],
          ["Преобладают", "Зависят от схемы: источники белка, жиров и углеводов могут быть разными."],
          ["Ограничивается", "Количество некоторых зерновых, фруктов, бобовых и других углеводных продуктов уменьшается по выбранной схеме."],
          ["Для каких целей изучался", "Низко- и очень низкоуглеводные рационы исследуются в отдельных клинических ситуациях."],
          ["Что известно и возможные преимущества", "ВОЗ отмечает применение таких режимов для некоторых состояний, но для большинства подчёркивает роль разнообразных нерафинированных углеводов."],
          ["Недостатки и риски", "Польза зависит от качества заменяющих продуктов и общего рациона; одна лишь цифра углеводов не описывает его качество."],
          ["Кому может не подходить", "При заболеваниях и приёме лекарств изменения рациона следует обсуждать с лечащим специалистом."]
        ],
        refs: sourcesFor("whoDiet", "pubmedLowCarb")
      },
      {
        title: "Вегетарианское питание",
        points: [
          ["Основная идея и принципы", "Исключает мясо и рыбу; некоторые варианты включают яйца и молочные продукты."],
          ["Преобладают", "Растительные продукты; состав зависит от того, включены ли яйца и молочные продукты."],
          ["Ограничивается", "Мясо и рыба; остальные ограничения зависят от разновидности питания."],
          ["Для каких целей изучалось", "Разные вегетарианские рационы изучались в исследованиях питания; цель не определяется названием."],
          ["Что известно и возможные преимущества", "NHS указывает, что сбалансированный рацион может строиться с опорой на разнообразную пищу."],
          ["Недостатки и риски", "Не всякий рацион автоматически полноценен; состав и источники белка и микроэлементов имеют значение."],
          ["Кому может не подходить", "При специальных потребностях, беременности, хронических состояниях или для детей рацион планируют с квалифицированным специалистом."]
        ],
        refs: sourcesFor("nhsVegetarian", "whoDiet")
      },
      {
        title: "Веганское питание",
        points: [
          ["Основная идея и принципы", "Исключает продукты животного происхождения, включая молочные продукты и яйца."],
          ["Преобладают", "Овощи, фрукты, зерновые, бобовые, орехи и продукты растительного происхождения."],
          ["Ограничивается", "Все продукты животного происхождения."],
          ["Для каких целей изучалось", "Изучаются разные растительные модели питания; одна цель или результат не присущи всем вариантам."],
          ["Что известно и возможные преимущества", "NHS отмечает, что разнообразный рацион с обогащёнными продуктами может обеспечить необходимые нутриенты при грамотном планировании."],
          ["Недостатки и риски", "NHS отдельно указывает на нутриенты, которые требуют внимания, включая B12, витамин D, йод, селен и кальций."],
          ["Кому может не подходить", "Детям, беременным и кормящим, а также людям с особыми потребностями требуется индивидуальное планирование."]
        ],
        refs: sourcesFor("nhsVegan")
      },
      {
        title: "Интервальное голодание",
        points: [
          ["Основная идея и принципы", "Меняет время приёмов пищи и периоды без еды; существует несколько отличающихся схем."],
          ["Преобладают", "Сама схема задаёт время, а не перечень продуктов; качество рациона остаётся отдельным вопросом."],
          ["Ограничивается", "Приём пищи в определённые часы или дни — в зависимости от схемы."],
          ["Для каких целей изучалось", "Исследуются разные исходы здоровья и питания; выводы нельзя переносить на каждого человека."],
          ["Что известно и возможные преимущества", "Данные и долгосрочная применимость зависят от изученной группы и схемы; универсальный эффект здесь не заявляется."],
          ["Недостатки и риски", "Голодание может влиять на распорядок еды и требует внимания к лекарствам и индивидуальным состояниям."],
          ["Кому может не подходить", "Перед голоданием при хроническом заболевании, беременности или приёме препаратов следует обратиться к специалисту."]
        ],
        refs: sourcesFor("pubmedFasting", "whoDiet")
      },
      {
        title: "Другие сбалансированные модели питания",
        points: [
          ["Основная идея и принципы", "ВОЗ описывает общие принципы адекватности, баланса, умеренности, разнообразия и безопасности пищи."],
          ["Преобладают", "Разнообразные минимально обработанные продукты; конкретный набор учитывает культуру и доступность."],
          ["Ограничивается", "ВОЗ рекомендует ограничивать избыток соли, свободных сахаров и нездоровых жиров."],
          ["Для каких целей изучалась", "Общие модели питания исследуются для здоровья на протяжении жизни и профилактики неинфекционных заболеваний."],
          ["Что известно и возможные преимущества", "Это общие принципы, а не персональный лечебный план; точный состав рациона меняется с индивидуальными потребностями."],
          ["Недостатки и риски", "Даже общие рекомендации требуют адаптации к состоянию здоровья и назначениям врача."],
          ["Кому может не подходить", "Не является заменой индивидуального рациона, назначенного специалистом."]
        ],
        refs: sourcesFor("whoDiet")
      }
    ];
    const items = [
      {
        title: "Кофе и другие напитки",
        text: "Кофеин стимулирует нервную систему и может повышать бодрость; чувствительность различается. Он может влиять на сон и кратковременно менять артериальное давление у некоторых людей. Источники не означают, что всем подходит одно число чашек или обязательное время «только до обеда». Учитывайте собственную реакцию и ограничения, полученные от врача.",
        refs: sourcesFor("efsaCaffeine", "nhsWater", "nhlbiSleep", "mayoCaffeineBp")
      },
      {
        title: "Ходьба и повседневная активность",
        text: "Ходьба — один из способов двигаться; ВОЗ отмечает, что любая физическая активность лучше её отсутствия и все виды движения учитываются. Ориентир 5–6 тысяч шагов — не установленная ВОЗ обязательная норма. Увеличивать нагрузку следует постепенно; пожилым людям и людям с хроническими состояниями нужна адаптация к возможностям и рекомендациям лечащего специалиста.",
        refs: sourcesFor("whoActivity")
      },
      {
        title: "Вода и питьевой режим",
        text: "NHS приводит 6–8 стаканов жидкости как общий ориентир, но потребность меняется при жаре, нагрузке, болезни, беременности и других обстоятельствах. Это не назначение КЗ. При некоторых состояниях сердца врач может рекомендовать ограничить жидкость; при заболеваниях почек режим зависит от конкретного человека и лечения. Следуйте персональному назначению врача, если оно есть.",
        refs: sourcesFor("nhsWater", "nhlbiHeart", "kidneyHydration")
      },
      {
        title: "Плавание",
        text: "Плавание и упражнения в воде — один из возможных видов физической активности. CDC отмечает возможные преимущества водных упражнений, а также риск раздражения глаз и дыхательных путей от химикатов бассейна. При астме реакция на физическую нагрузку и условия бассейна индивидуальна; если появляются симптомы, прекратите нагрузку и следуйте своему плану действий при астме/обсудите условия с врачом.",
        refs: sourcesFor("cdcPool", "cdcPoolChemicals", "cdcAsthma", "whoActivity")
      },
      {
        title: "Микроклимат дома",
        text: "Регулярно проветривайте помещение с учётом погоды и местных условий, устраняйте протечки и источники сырости, следите за появлением плесени. Увлажнитель не нужен автоматически каждому: избыточная влажность помогает росту плесени, а сырость может усиливать воздействие аллергенов. Универсальная целевая температура или влажность здесь не назначается.",
        refs: sourcesFor("epaMold", "cdcMold")
      },
      {
        title: "Сон и режим дня",
        text: "Сон важен для работы разных систем организма; недостаточный или некачественный сон связан с неблагоприятными последствиями для здоровья и концентрации. Регулярность сна и световой режим могут поддерживать внутренние циклы. При стойких нарушениях сна обратитесь за профессиональной оценкой; справочник не диагностирует их.",
        refs: sourcesFor("nhlbiSleep", "nhlbiHeart")
      }
    ];
    const section = (item) => `<article class="handbook-card"><h3>${item.title}</h3><p>${item.text}</p>${handbookSources(item.refs)}</article>`;
    return `<p class="eyebrow">ОБЩАЯ ИНФОРМАЦИЯ</p><h1>Справочник здоровья</h1>
      <p class="intro">Материалы ниже общие: они не читают профиль и не являются персональными рекомендациями, назначением или диагностикой. Для каждого раздела приведены ссылки на первоисточники; актуальность материалов и доступность страниц проверяйте по указанным ссылкам.</p>
      <div class="callout warning">Если сведения справочника расходятся с назначением врача или официальной инструкцией, не меняйте лечение самостоятельно — уточните расхождение у специалиста.</div>
      <h2>Повседневные темы</h2><div class="handbook-grid">${items.map(section).join("")}</div>
      <h2>Общепризнанные системы питания</h2>
      <p class="hint">Описания ниже дают краткое представление о подходах. Уровень доказательности зависит от конкретного утверждения и исхода; в этой версии единый рейтинг доказательности не присваивается.</p>
      <div class="handbook-grid">${diets.map((diet) => handbookCard(diet.title, diet.points, diet.refs)).join("")}</div>
      <p class="hint">Источники: ВОЗ, NHS, EFSA, NHLBI, EPA, CDC, PubMed и American Lung Association. Доступность внешних сайтов и полнота их материалов могут меняться.</p>`;
  }

  function exerciseCards() {
    if (!state.checkedExercises.length) return `<div class="muted-empty">Упражнения не добавлены. Проверка в этой демонстрационной версии не проводится.</div>`;
    return state.checkedExercises.map((item, index) => `<article class="record-card"><div class="record-editor-head"><h3>${esc(item.name || "Упражнение без названия")}</h3><button class="button button-remove" type="button" data-remove-exercise="${index}">Удалить</button></div><div class="check-result">Демонстрация: проверка не выполнялась. Запись сохранена только в вашем профиле.</div></article>`).join("");
  }
  function activityRecommendationsMarkup() {
    if (!state.doctorActivity.trim()) return `<div class="muted-empty">Сначала укажите назначения врача либо напишите «Нет». После этого появятся поля для списка упражнений и общий справочник.</div>`;
    return `<section class="information-level orders-level"><p class="eyebrow">УРОВЕНЬ 1 · НАЗНАЧЕНИЯ ВРАЧА</p><h2>Назначения сохранены в профиле</h2><p>КЗ не изменяет и не отменяет этот текст.</p></section>
      <section class="information-level personal-level"><p class="eyebrow">УРОВЕНЬ 2 · ПЕРСОНАЛЬНЫЕ РЕКОМЕНДАЦИИ КЗ</p><h2>В прототипе не формируются</h2><p>Приложение пока не оценивает упражнения с учётом профиля, диагнозов, лекарств и ограничений.</p>
      <div class="callout warning">Не считайте сохранённое упражнение проверенным или безопасным. Если есть сомнения или назначения врача — обсудите нагрузку со специалистом.</div></section>
      <section class="information-level reference-level"><p class="eyebrow">УРОВЕНЬ 3 · ОБЩИЙ СПРАВОЧНИК</p><p>Общие материалы об активности не учитывают персональный профиль.</p><button class="button button-secondary" type="button" data-go-step="5">Открыть справочник здоровья</button></section>
      <h2>Проверить упражнение</h2><p class="hint">Сохраните название упражнения. Функция проверки пока недоступна.</p>
      <div class="field"><label for="new-exercise">Название упражнения</label><input id="new-exercise" type="text" maxlength="200" placeholder="Например, название упражнения"></div>
      <button class="button button-add" id="add-exercise" type="button">＋ Добавить упражнение</button>
      <div class="record-list" id="exercise-list">${exerciseCards()}</div>
      <button class="button button-secondary" id="check-exercises" type="button">Проверить</button><div id="exercise-check-result" aria-live="polite"></div>`;
  }
  function renderActivity() {
    return `<p class="eyebrow">ДВИЖЕНИЕ</p><h1>Физическая активность и упражнения</h1>
      <section class="doctor-nutrition orders-level">
      <p class="eyebrow">УРОВЕНЬ 1 · НАЗНАЧЕНИЯ ВРАЧА</p>
      <div class="field"><label for="doctor-activity">Физическая активность и упражнения, рекомендованные врачом</label><textarea id="doctor-activity" maxlength="3000" data-path="doctorActivity" placeholder="Укажите назначения или напишите «Нет»">${esc(state.doctorActivity)}</textarea>${voiceFieldMarkup("doctor-activity")}<small>Укажите назначения либо напишите «Нет», чтобы перейти к следующим разделам.</small></div>
      <button class="button button-secondary" type="button" data-go-step="5">Открыть справочник здоровья</button>
      </section>
      <div id="activity-recommendations">${activityRecommendationsMarkup()}</div>`;
  }

  function printableValue(value) { return value ? esc(value).replace(/\n/g, "<br>") : "Не указано"; }
  function renderSummary() {
    const p = state.personal;
    const diagnoses = state.diagnoses.filter((item) => item.name || item.medicines.some((medicine) => Object.values(medicine).some(Boolean)));
    return `<p class="eyebrow">КОМПАС ЗДОРОВЬЯ</p><h1>Паспорт здоровья</h1>
      <p class="print-date">Дата формирования: ${esc(new Date().toLocaleDateString("ru-RU"))}</p>
      <p class="intro">Краткая сводка состояния здоровья и подробные сведения для любого врача.</p>
      <button class="button button-secondary screen-only" id="print-passport" type="button" onclick="window.print()">🖨 Распечатать паспорт</button>
      <div class="callout warning">Важно: этот документ не является назначением, диагнозом или оценкой безопасности. Обсуждайте решения о здоровье с лечащим врачом.</div>
      <section class="brief-summary"><h2>Краткая сводка</h2><p>${diagnoses.length ? `Диагнозы и жалобы: ${diagnoses.map((item) => esc(item.name || "Название не указано")).join("; ")}` : "Диагнозы и жалобы не указаны."} Аллергии: ${esc(state.medical.allergies || "не указаны")}. Ограничения: ${esc(state.medical.restrictions || "не указаны")}.</p></section>
      <h2>Профиль</h2><div class="summary-grid">
        <div class="summary-item"><strong>Возраст / дата рождения</strong><span>${p.age ? `${esc(p.age)} лет` : "Возраст не указан"}${p.birthDate ? `; ${esc(p.birthDate)}` : ""}</span></div>
        <div class="summary-item"><strong>Биологический пол</strong><span>${esc(({ female: "Женский", male: "Мужской" })[p.sex] || "Не указан")}</span></div>
        <div class="summary-item"><strong>Рост / вес</strong><span>${p.height ? `${esc(p.height)} см` : "Не указан"} / ${p.weight ? `${esc(p.weight)} кг` : "Не указан"}</span></div>
        <div class="summary-item"><strong>Талия / активность</strong><span>${p.waist ? `${esc(p.waist)} см` : "Не указана"} / ${esc(({ low: "низкая", moderate: "умеренная", high: "высокая" })[p.activity] || "не указана")}</span></div>
      </div>
      <h2>Назначения врача по питанию</h2><div class="summary-item full"><span>${state.doctorNutrition ? esc(state.doctorNutrition).replace(/\n/g, "<br>") : "Назначения врача ещё не заполнены. Рекомендации КЗ скрыты."}</span></div>
      ${state.doctorNutrition ? "" : `<div class="muted-empty">Рекомендации КЗ по питанию появятся после заполнения поля «Диета и продукты, назначенные врачом».</div>`}
      <h2>Питание и продукты</h2><div class="muted-empty">Персональные рекомендации по питанию и продуктам пока не созданы.</div>
      <h3 class="subheading">Привычные продукты</h3>${state.checkedProducts.length ? `<div class="record-list">${state.checkedProducts.map((x) => `<article class="record-card"><h3>${esc(x.name || "Без названия")}</h3><p>Причина: ${printableValue(x.reason)}</p><p>Проверка не выполнялась.</p></article>`).join("")}</div>` : `<p class="hint">Продукты не добавлены.</p>`}
      <h2>Физическая активность и упражнения</h2><div class="muted-empty">Персональные рекомендации по активности пока не созданы.</div>
      <h3 class="subheading">Назначения врача по физической активности</h3><div class="summary-item full"><span>${state.doctorActivity ? printableValue(state.doctorActivity) : "Назначения врача ещё не заполнены."}</span></div>
      ${state.checkedExercises.length ? `<div class="record-list">${state.checkedExercises.map((x) => `<article class="record-card"><h3>${esc(x.name || "Без названия")}</h3><p>Проверка не выполнялась.</p></article>`).join("")}</div>` : `<p class="hint">Упражнения не добавлены.</p>`}
      <h2>Сведения, внесённые пользователем</h2>
      <div class="summary-grid">
        <div class="summary-item full"><strong>Диагнозы и связанные лекарства</strong><span>${diagnoses.length ? diagnoses.map((diagnosis, index) => {
          const medicines = diagnosis.medicines.filter((medicine) => Object.values(medicine).some(Boolean));
          const status = ({ doctor: "Диагноз, установленный врачом", symptom: "Жалоба или симптом", unclassified: "Пользовательское описание, не классифицированное справочником" })[diagnosis.status] || "Пользовательское описание";
          return `<strong>ДИАГНОЗ № ${index + 1}: ${esc(diagnosis.name || "Название не указано")}</strong><br><strong>Статус:</strong> ${status}${diagnosis.entryType ? `<br><strong>Тип справочной записи:</strong> ${esc(({ symptom: "симптом или жалоба", complaint: "жалоба", disease: "запись заболевания", diagnosis: "запись диагноза", unclassified: "не уточнён" })[diagnosis.entryType] || "не уточнён")}` : ""}${diagnosis.code ? `<br><strong>МКБ-11:</strong> ${esc(diagnosis.code)}` : ""}${diagnosis.source ? `<br><strong>Источник:</strong> ${esc(diagnosis.source.name)}${diagnosis.source.checkedAt ? `, проверено ${esc(diagnosis.source.checkedAt)}` : ""}` : ""}<br>${medicines.length ? medicines.map((medicine) => [
            ["Название", medicine.name], ["Дозировка", medicine.dose], ["Кратность", medicine.frequency],
            ["Дата начала", medicine.startDate], ["Продолжительность", medicine.duration],
            ["RxCUI", medicine.rxcui], ["МНН / действующее вещество", medicine.genericName || medicine.ingredient],
            ["Справочник", medicine.source ? `${medicine.source.name}${medicine.source.checkedAt ? `, проверено ${medicine.source.checkedAt}` : ""}` : ""]
          ].filter(([, value]) => value).map(([label, value]) => `${label}: ${esc(value)}`).join("<br>")).join("<br><br>") : "Лекарства не указаны"}`;
        }).join("<br><br>") : "Не указаны"}</span></div>
        <div class="summary-item"><strong>Аллергии</strong><span>${printableValue(state.medical.allergies)}</span></div>
        <div class="summary-item"><strong>Непереносимость</strong><span>${printableValue(state.medical.intolerances)}</span></div>
        <div class="summary-item"><strong>Другие ограничения</strong><span>${printableValue(state.medical.restrictions)}</span></div>
      </div>
      <h2>Источники</h2>${referencesMarkup()}
      <p class="hint">Сохранённый файл включает читаемую копию этой страницы и структурированный профиль для восстановления. Храните его в безопасном месте.</p>
      <button class="button button-primary" id="save-recommendations" type="button">Сохранить Паспорт здоровья (HTML)</button>`;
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
      if (key) state[group][key] = target.value;
      else state[group] = target.value;
      if (target.id === "doctor-nutrition") {
        const container = byId("nutrition-recommendations");
        if (container) container.innerHTML = target.value.trim() ? nutritionRecommendationsMarkup() : `<div class="muted-empty">Сначала заполните поле назначений врача или укажите «Нет». До этого разделы рекомендаций и проверки не отображаются.</div>`;
      }
      if (target.id === "doctor-activity") {
        const container = byId("activity-recommendations");
        if (container) container.innerHTML = activityRecommendationsMarkup();
      }
    } else if (target.matches("[data-diagnosis]")) {
      const diagnosisIndex = Number(target.dataset.diagnosis);
      if (state.diagnoses[diagnosisIndex]) {
        const diagnosis = state.diagnoses[diagnosisIndex];
        if (diagnosis.code && target.value !== diagnosis.name) {
          diagnosis.code = "";
          diagnosis.entryType = "unclassified";
          diagnosis.source = null;
          diagnosis.originalName = "";
          diagnosis.foundationUri = "";
          diagnosis.linearizationUri = "";
        }
        diagnosis.name = target.value;
        if (!diagnosis.code) diagnosis.status = "unclassified";
      }
    } else if (target.matches("[data-medicine]")) {
      const [diagnosisIndex, medicineIndex, key] = target.dataset.medicine.split(".");
      const medicine = state.diagnoses[Number(diagnosisIndex)]?.medicines[Number(medicineIndex)];
      if (medicine && key) {
        medicine[key] = target.value;
        if (key === "name" && target.value !== (medicine.tradeName || "")) {
          medicine.tradeName = "";
          medicine.ingredient = "";
          medicine.genericName = "";
          medicine.form = "";
          medicine.strength = "";
          medicine.rxcui = "";
          medicine.source = null;
        }
      }
    }
    persist();
  }

  function stateForFile() {
    const copy = JSON.parse(JSON.stringify(state));
    copy.version = 5;
    return JSON.stringify(copy).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  }

  function downloadHtml() {
    const date = new Date().toLocaleDateString("ru-RU");
    const encoded = stateForFile();
    const standalone = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Компас здоровья (КЗ) — Паспорт здоровья</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:850px;margin:2rem auto;padding:0 1rem;color:#19352f}h1,h2{line-height:1.2}h1{font-size:2rem}h2{margin-top:2rem}p,li{overflow-wrap:anywhere}.notice{padding:1rem;background:#fff6e5;border-left:4px solid #dda53e}.item{padding:.8rem;border:1px solid #dce8e2;border-radius:8px;margin:.6rem 0}.muted{color:#687d77}.print-summary{padding:.8rem 1rem;border:1px solid #dce8e2;border-radius:10px;background:#f5f9f7}@media print{body{margin:0;max-width:none;font-size:11pt}.item{break-inside:avoid}.notice{print-color-adjust:exact}}@media(max-width:600px){body{margin:1rem auto}}</style></head>
<body><main><h1>Компас здоровья (КЗ) — Паспорт здоровья</h1><p class="muted">Сохранено ${esc(date)}. Файл можно читать без интернета или загрузить на сайте для восстановления данных и этапа.</p>
<div class="notice">Документ содержит сведения, введённые пользователем. Он не является медицинской рекомендацией и не выполняет диагностику.</div>
${standaloneSummary()}
<h2>Справочные источники</h2>${referencesMarkup()}
<script type="application/json" id="health-compass-profile">${encoded}</script>
</main></body></html>`;
    const blob = new Blob([standalone], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "passport-zdorovya.html";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("HTML-файл профиля сохранён на устройстве.");
  }

  function standaloneSummary() {
    const p = state.personal;
    const diagnoses = state.diagnoses.filter((diagnosis) => diagnosis.name || diagnosis.medicines.some((medicine) => Object.values(medicine).some(Boolean)));
    const list = (items, formatter, empty) => items.length ? items.map((item, index) => `<div class="item">${formatter(item, index)}</div>`).join("") : `<p class="muted">${empty}</p>`;
    return `<h2>Краткая сводка</h2><div class="print-summary"><p>${diagnoses.length ? `Диагнозы и жалобы: ${diagnoses.map((item) => esc(item.name || "Название не указано")).join("; ")}` : "Диагнозы и жалобы не указаны."} Аллергии: ${esc(state.medical.allergies || "не указаны")}. Ограничения: ${esc(state.medical.restrictions || "не указаны")}.</p></div>
      <h2>Профиль</h2><div class="item"><strong>Дата рождения / возраст:</strong> ${p.birthDate ? esc(p.birthDate) : "Не указана"} / ${p.age ? `${esc(p.age)} лет` : "Не указан"}<br>
      <strong>Пол:</strong> ${esc(({ female: "Женский", male: "Мужской" })[p.sex] || "Не указан")}<br><strong>Рост / вес:</strong> ${p.height ? `${esc(p.height)} см` : "Не указан"} / ${p.weight ? `${esc(p.weight)} кг` : "Не указан"}<br>
      <strong>Талия:</strong> ${p.waist ? `${esc(p.waist)} см` : "Не указана"}<br><strong>Активность:</strong> ${esc(({ low: "Низкая", moderate: "Умеренная", high: "Высокая" })[p.activity] || "Не указана")}</div>
      <h2>Назначения врача по питанию</h2><div class="item">${state.doctorNutrition ? printableValue(state.doctorNutrition) : "Назначения врача ещё не заполнены. Рекомендации КЗ не сформированы."}</div>
      <h2>Назначения врача по физической активности</h2><div class="item">${state.doctorActivity ? printableValue(state.doctorActivity) : "Назначения врача ещё не заполнены."}</div>
      <h2>Диагнозы и связанные лекарства</h2>${list(state.diagnoses.filter((diagnosis) => diagnosis.name || diagnosis.medicines.some((medicine) => Object.values(medicine).some(Boolean))), (diagnosis, diagnosisIndex) => {
        const medicines = diagnosis.medicines.filter((medicine) => Object.values(medicine).some(Boolean));
        const status = ({ doctor: "Диагноз, установленный врачом", symptom: "Жалоба или симптом", unclassified: "Пользовательское описание, не классифицированное справочником" })[diagnosis.status] || "Пользовательское описание";
        return `<strong>ДИАГНОЗ № ${diagnosisIndex + 1}: ${esc(diagnosis.name || "Название не указано")}</strong><br><strong>Статус:</strong> ${status}${diagnosis.entryType ? `<br><strong>Тип справочной записи:</strong> ${esc(({ symptom: "симптом или жалоба", complaint: "жалоба", disease: "запись заболевания", diagnosis: "запись диагноза", unclassified: "не уточнён" })[diagnosis.entryType] || "не уточнён")}` : ""}${diagnosis.code ? `<br><strong>МКБ-11:</strong> ${esc(diagnosis.code)}` : ""}${diagnosis.source ? `<br><strong>Источник:</strong> ${esc(diagnosis.source.name)}${diagnosis.source.checkedAt ? `, проверено ${esc(diagnosis.source.checkedAt)}` : ""}` : ""}<br>${medicines.length ? medicines.map((medicine) => [
          ["Название препарата", medicine.name], ["Дозировка", medicine.dose], ["Кратность приёма", medicine.frequency],
            ["Дата начала", medicine.startDate], ["Продолжительность", medicine.duration],
          ["RxCUI", medicine.rxcui], ["МНН / действующее вещество", medicine.genericName || medicine.ingredient],
          ["Справочник", medicine.source ? `${medicine.source.name}${medicine.source.checkedAt ? `, проверено ${medicine.source.checkedAt}` : ""}` : ""]
        ].filter(([, value]) => value).map(([label, value]) => `<strong>${label}:</strong> ${esc(value)}`).join("<br>")).join("<br><br>") : "Лекарства не указаны."}`;
      }, "Не указаны.")}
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
      if (!dataNode || dataNode.type !== "application/json") throw new Error("В файле не найден профиль «Компас здоровья» (КЗ).");
      const nextState = normalizeImported(JSON.parse(dataNode.textContent || ""));
      state = nextState;
      persist();
      render();
      toast("Профиль восстановлен. Продолжайте с сохранённого этапа.");
    } catch (error) {
      toast(error.message || "Файл не удалось прочитать. Исходные данные не изменены.");
    }
  }

  function parseVoiceProfile(text) {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean) return null;
    let diagnosisText = clean;
    let medicineText = "";
    const medicineMarker = clean.match(/(?:принимаю|принимает|принимала|принимал|принимаем)\s*(.+)$/i);
    if (medicineMarker) {
      medicineText = medicineMarker[1];
      diagnosisText = clean.slice(0, medicineMarker.index).replace(/[.!]?\s*$/, "").replace(/[,:]$/, "");
    }
    const diagnosisNames = diagnosisText
      .replace(/^у меня\s*/i, "")
      .split(/[,;]|\s+и\s+/i)
      .map((item) => item.trim().replace(/[.!]+$/, ""))
      .filter((item) => item && item.length > 1);
    const medicines = medicineText
      .split(/\s*(?:,|;|\s+и\s+)\s*/i)
      .map((item) => item.trim().replace(/[.!]+$/, ""))
      .filter(Boolean)
      .map((item) => {
        const durationMatch = /постоянно/i.test(item);
        const asNeededMatch = item.match(/при\s+(обострении|необходимости)/i);
        const doseMatch = item.match(/(\d+(?:[.,]\d+)?\s*(?:мг|мкг|г|мл|таблет(?:ка|ки|ок)?))/i);
        let name = item
          .replace(doseMatch?.[0] || "", "")
          .replace(/постоянно/gi, "")
          .replace(/при\s+(обострении|необходимости)/gi, "")
          .replace(/[-—–]\s*$/g, "")
          .replace(/\s+/g, " ")
          .trim();
        return {
          name: name || "",
          dose: doseMatch?.[1] || "",
          frequency: asNeededMatch ? `При ${asNeededMatch[1]}` : "",
          startDate: "",
          duration: durationMatch ? "Постоянно" : ""
        };
      });
    return {
      diagnoses: diagnosisNames.map((name) => ({ name, medicines: [] })),
      medicines: medicines.map((medicine) => ({ ...medicine, association: "" }))
    };
  }

  function previewVoiceProfile(text) {
    const preview = parseVoiceProfile(text);
    if (!preview) return;
    pendingVoicePreview = preview;
    const container = byId("voice-preview-result");
    const confirmButton = byId("voice-confirm");
    if (!container) return;
    const associationOptions = [
      ...state.diagnoses.flatMap((diagnosis, index) => diagnosis.name.trim() ? [[`existing.${index}`, `Текущая запись: ${diagnosis.name}`]] : []),
      ...preview.diagnoses.flatMap((diagnosis, index) => diagnosis.name ? [[`new.${index}`, `Распознано в этой фразе: ${diagnosis.name}`]] : [])
    ];
    container.innerHTML = `<div class="voice-review-card"><p><strong>Проверьте распознанное</strong></p>
      <p><strong>Диагнозы и жалобы:</strong> ${preview.diagnoses.length ? preview.diagnoses.map((item) => esc(item.name || "Не распознано")).join("; ") : "Не распознано"}</p>
      ${preview.medicines.length ? `<h3>Лекарства — выберите диагноз отдельно для каждого</h3>${preview.medicines.map((item, index) => `<div class="voice-medicine-review"><p><strong>${esc([item.name, item.dose, item.frequency, item.duration].filter(Boolean).join(" — ") || "Не распознано")}</strong></p><label for="voice-medicine-association-${index}">Связать с записью</label><select id="voice-medicine-association-${index}" data-voice-association="${index}"><option value="">Выберите запись</option>${associationOptions.map(([value, label]) => `<option value="${value}">${esc(label)}</option>`).join("")}</select></div>`).join("")}` : ""}
      ${preview.medicines.length && !associationOptions.length ? `<p class="search-status search-unavailable">Для лекарств не найдено ни одной заполненной записи. Добавьте диагноз или жалобу вручную, затем повторите предварительный просмотр.</p>` : ""}
      <p class="hint">Распознавание не устанавливает диагноз. Неизвестные дозировки остаются пустыми. Лекарства не будут сохранены, пока вы явно не выберете для каждого связь.</p></div>`;
    if (confirmButton) confirmButton.disabled = preview.medicines.length > 0;
  }

  function confirmVoiceProfile() {
    if (!pendingVoicePreview) return;
    const preview = pendingVoicePreview;
    if (preview.medicines.some((item) => !item.association)) {
      toast("Выберите, к какой записи относится каждое распознанное лекарство. Ничего ещё не сохранено.");
      return;
    }
    for (const medicine of preview.medicines) {
      const [kind, indexText] = medicine.association.split(".");
      const index = Number(indexText);
      if (kind === "existing" && !state.diagnoses[index]?.name.trim()) {
        toast("Связь с существующей записью больше недоступна. Проверьте предварительный просмотр заново.");
        return;
      }
      if (kind === "new" && !preview.diagnoses[index]?.name) {
        toast("Для лекарства нужно выбрать распознанную или существующую запись.");
        return;
      }
    }
    const newDiagnosisTargets = new Map();
    preview.diagnoses.forEach((item, diagnosisIndex) => {
      if (!item.name) return;
      let targetIndex = state.diagnoses.findIndex((diagnosis) => !diagnosis.name.trim() && diagnosis.medicines.every((medicine) => !medicine.name.trim()));
      if (targetIndex < 0) {
        targetIndex = state.diagnoses.length;
        state.diagnoses.push({ name: "", code: "", status: "unclassified", entryType: "unclassified", source: null, originalName: "", foundationUri: "", linearizationUri: "", medicines: [{ name: "", dose: "", frequency: "", startDate: "", duration: "", tradeName: "", ingredient: "", genericName: "", form: "", strength: "", rxcui: "", source: null }] });
      }
      state.diagnoses[targetIndex].name = item.name;
      state.diagnoses[targetIndex].status = "unclassified";
      newDiagnosisTargets.set(diagnosisIndex, targetIndex);
    });
    preview.medicines.forEach((item) => {
      const [kind, indexText] = item.association.split(".");
      const targetIndex = kind === "existing" ? Number(indexText) : newDiagnosisTargets.get(Number(indexText));
      const target = state.diagnoses[targetIndex];
      if (!target) return;
      const blankMedicine = target.medicines.find((medicine) => !medicine.name.trim());
      const medicine = {
        name: item.name, dose: item.dose, frequency: item.frequency, startDate: item.startDate, duration: item.duration,
        tradeName: "", ingredient: "", genericName: "", form: "", strength: "", rxcui: "", source: null
      };
      if (blankMedicine) Object.assign(blankMedicine, medicine);
      else target.medicines.push(medicine);
    });
    persist();
    render();
    toast("Распознанные сведения сохранены после вашей проверки и подтверждения.");
  }

  function startVoiceInput() {
    if (!byId("voice-consent")?.checked) {
      toast("Перед записью отметьте согласие на обработку речи сервисом браузера. Можно продолжить обычный ввод.");
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      toast("Голосовой ввод не поддерживается этим браузером. Можно продолжить обычный ввод.");
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "ru-RU";
    recognition.interimResults = true;
    recognition.continuous = false;
    const review = byId("voice-review");
    if (review) review.value = "";
    recognition.onresult = (event) => {
      let transcript = "";
      for (let index = event.resultIndex; index < event.results.length; index++) transcript += event.results[index][0].transcript;
      if (review) review.value = transcript;
    };
    recognition.onerror = (event) => {
      toast(event.error === "not-allowed"
        ? "Доступ к микрофону не разрешён. Проверьте разрешение браузера или продолжите обычный ввод."
        : "Распознавание не завершено. Повторите запись или исправьте текст вручную.");
    };
    recognition.onend = () => {
      if (review?.value.trim()) previewVoiceProfile(review.value.trim());
    };
    try { recognition.start(); toast("Разрешённая запись начата. Произнесите сведения для проверки."); }
    catch (error) { toast("Невозможно начать запись. Проверьте разрешение микрофона."); }
  }

  function startFieldDictation(targetId) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      toast("Голосовой ввод не поддерживается этим браузером. Можно продолжить обычный ввод.");
      return;
    }
    if (!window.confirm("Распознавание выполняет браузер; аудио может обрабатываться его поставщиком вне сайта. Продолжить?")) return;
    const recognition = new Recognition();
    recognition.lang = "ru-RU";
    recognition.interimResults = false;
    recognition.continuous = false;
    let transcript = "";
    recognition.onresult = (event) => {
      transcript = Array.from(event.results).map((result) => result[0].transcript).join(" ").trim();
    };
    recognition.onerror = (event) => {
      toast(event.error === "not-allowed"
        ? "Доступ к микрофону не разрешён. Продолжите обычный ввод."
        : "Распознавание не завершено. Повторите запись или введите текст вручную.");
    };
    recognition.onend = () => {
      const review = byId(`dictation-review-${targetId}`);
      if (!review || !transcript) return;
      review.innerHTML = `<label for="dictation-value-${esc(targetId)}">Проверьте распознанный текст</label><textarea id="dictation-value-${esc(targetId)}" maxlength="3000">${esc(transcript)}</textarea><div class="dictation-actions"><button class="button button-secondary" type="button" data-apply-dictation="${esc(targetId)}">Подтвердить текст</button><button class="button button-quiet" type="button" data-discard-dictation="${esc(targetId)}">Отменить</button></div>`;
    };
    try { recognition.start(); }
    catch (error) { toast("Невозможно начать запись. Проверьте разрешение микрофона."); }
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
    if (event.target.id === "voice-review") {
      pendingVoicePreview = null;
      const confirmButton = byId("voice-confirm");
      if (confirmButton) confirmButton.disabled = true;
    }
    if (event.target.matches("[data-path], [data-diagnosis], [data-medicine]")) syncControl(event.target);
  });
  document.addEventListener("change", (event) => {
    if (event.target.matches("[data-path], [data-diagnosis], [data-medicine]")) syncControl(event.target);
    if (event.target.matches("[data-voice-association]") && pendingVoicePreview) {
      const medicine = pendingVoicePreview.medicines[Number(event.target.dataset.voiceAssociation)];
      if (medicine) medicine.association = event.target.value;
      const confirmButton = byId("voice-confirm");
      if (confirmButton) confirmButton.disabled = pendingVoicePreview.medicines.some((item) => !item.association);
    }
    if (event.target.matches("[data-diagnosis-status]")) {
      const diagnosisIndex = Number(event.target.dataset.diagnosisStatus);
      if (state.diagnoses[diagnosisIndex]) state.diagnoses[diagnosisIndex].status = ["doctor", "symptom", "unclassified"].includes(event.target.value) ? event.target.value : "unclassified";
      persist();
    }
  });
  document.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.dataset.goStep !== undefined) { navigate(Number(target.dataset.goStep)); return; }
    if (target.dataset.dictateTarget !== undefined) { startFieldDictation(target.dataset.dictateTarget); return; }
    if (target.dataset.applyDictation !== undefined) {
      const field = byId(target.dataset.applyDictation);
      const review = byId(`dictation-value-${target.dataset.applyDictation}`);
      if (field && review) {
        field.value = review.value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
        const container = byId(`dictation-review-${target.dataset.applyDictation}`);
        if (container) container.innerHTML = `<p class="search-status">Распознанный текст подтверждён и внесён. При необходимости исправьте его вручную.</p>`;
      }
      return;
    }
    if (target.dataset.discardDictation !== undefined) {
      const container = byId(`dictation-review-${target.dataset.discardDictation}`);
      if (container) container.innerHTML = "";
      return;
    }
    if (target.id === "voice-start") { startVoiceInput(); return; }
    if (target.id === "voice-preview") { previewVoiceProfile(byId("voice-review")?.value || ""); return; }
    if (target.id === "voice-confirm") { confirmVoiceProfile(); return; }
    if (target.dataset.icdResult !== undefined) {
      const [diagnosisIndex, itemIndex] = target.dataset.icdResult.split(".").map(Number);
      const item = icdSearchCache.get(String(diagnosisIndex))?.[itemIndex];
      const diagnosis = state.diagnoses[diagnosisIndex];
      if (!item || !diagnosis) return;
      diagnosis.name = item.name;
      diagnosis.originalName = item.originalName;
      diagnosis.code = item.code;
      diagnosis.entryType = item.entryType;
      diagnosis.foundationUri = item.foundationUri;
      diagnosis.linearizationUri = item.linearizationUri;
      diagnosis.status = "unclassified";
      diagnosis.source = {
        name: "МКБ-11 — Всемирная организация здравоохранения",
        url: item.code ? `https://icd.who.int/browse11/l-m/en#/http://id.who.int/icd/release/11/2026-01/mms/${encodeURIComponent(item.code)}` : "https://icd.who.int/",
        checkedAt: new Date().toISOString().slice(0, 10),
        version: "2026-01 developer API"
      };
      persist();
      const input = byId(`diagnosis-${diagnosisIndex}`);
      if (input) input.value = item.name;
      const sourceContainer = byId(`diagnosis-source-${diagnosisIndex}`);
      if (sourceContainer) sourceContainer.outerHTML = diagnosisSourceMarkup(diagnosis, diagnosisIndex);
      const statusSelect = byId(`diagnosis-status-${diagnosisIndex}`);
      if (statusSelect) statusSelect.value = "unclassified";
      const resultsContainer = byId(`icd-results-${diagnosisIndex}`);
      if (resultsContainer) resultsContainer.innerHTML = `<div class="search-status">Выбранная запись сохранена как неуточнённая. Статус можно изменить самостоятельно.</div>`;
      return;
    }
    if (target.dataset.drugResult !== undefined) {
      const [diagnosisIndex, medicineIndex, itemIndex] = target.dataset.drugResult.split(".").map(Number);
      const items = drugSearchCache.get(`${diagnosisIndex}.${medicineIndex}`);
      const item = items && items[itemIndex];
      const medicine = state.diagnoses[diagnosisIndex]?.medicines[medicineIndex];
      if (!item || !medicine) return;
      medicine.name = item.name;
      medicine.tradeName = item.name;
      medicine.rxcui = item.rxcui;
      medicine.strength = item.strength;
      medicine.form = "";
      medicine.source = item.source;
      persist();
      const input = byId(`medicine-${diagnosisIndex}-${medicineIndex}-name`);
      if (input) input.value = item.name;
      const sourceContainer = byId(`medicine-source-${diagnosisIndex}-${medicineIndex}`);
      if (sourceContainer) sourceContainer.outerHTML = medicineSourceMarkup(medicine, diagnosisIndex, medicineIndex);
      const resultsContainer = byId(`medicine-results-${diagnosisIndex}-${medicineIndex}`);
      if (resultsContainer) resultsContainer.innerHTML = `<div class="search-status">Выбранное совпадение сохранено. Проверьте торговое название и дозировку формы в справочнике.</div>`;
      fetchMedicineDetails(item.rxcui, diagnosisIndex, medicineIndex);
      return;
    }
    if (target.id === "add-diagnosis") { state.diagnoses.push({ name: "", code: "", status: "unclassified", entryType: "unclassified", source: null, originalName: "", foundationUri: "", linearizationUri: "", medicines: [{ name: "", dose: "", frequency: "", startDate: "", duration: "", tradeName: "", ingredient: "", genericName: "", form: "", strength: "", rxcui: "", source: null }] }); persist(); render(); return; }
    if (target.dataset.removeDiagnosis !== undefined) { state.diagnoses.splice(Number(target.dataset.removeDiagnosis), 1); if (!state.diagnoses.length) state.diagnoses.push({ name: "", code: "", status: "unclassified", entryType: "unclassified", source: null, originalName: "", foundationUri: "", linearizationUri: "", medicines: [{ name: "", dose: "", frequency: "", startDate: "", duration: "", tradeName: "", ingredient: "", genericName: "", form: "", strength: "", rxcui: "", source: null }] }); persist(); render(); return; }
    if (target.dataset.addMedicine !== undefined) { const diagnosis = state.diagnoses[Number(target.dataset.addMedicine)]; if (diagnosis) diagnosis.medicines.push({ name: "", dose: "", frequency: "", startDate: "", duration: "", tradeName: "", ingredient: "", genericName: "", form: "", strength: "", rxcui: "", source: null }); persist(); render(); return; }
    if (target.dataset.removeMedicine !== undefined) { const [diagnosisIndex, medicineIndex] = target.dataset.removeMedicine.split(".").map(Number); if (state.diagnoses[diagnosisIndex]) state.diagnoses[diagnosisIndex].medicines.splice(medicineIndex, 1); persist(); render(); return; }
    if (target.id === "add-product") { addProduct(); return; }
    if (target.dataset.removeProduct !== undefined) { state.checkedProducts.splice(Number(target.dataset.removeProduct), 1); persist(); render(); return; }
    if (target.id === "check-products") { byId("product-check-result").innerHTML = `<div class="check-result">В демонстрационной версии проверка не выполняется. Никакие выводы о безопасности продукта не сделаны.</div>`; return; }
    if (target.id === "add-exercise") { addExercise(); return; }
    if (target.dataset.removeExercise !== undefined) { state.checkedExercises.splice(Number(target.dataset.removeExercise), 1); persist(); render(); return; }
    if (target.id === "check-exercises") { byId("exercise-check-result").innerHTML = `<div class="check-result">В демонстрационной версии проверка не выполняется. Никакие выводы о безопасности упражнения не сделаны.</div>`; return; }
    if (target.id === "save-recommendations") { downloadHtml(); return; }
  });
  byId("back-button").addEventListener("click", () => navigate(state.currentStep - 1));
  byId("next-button").addEventListener("click", () => {
    if (state.currentStep < steps.length - 1) navigate(state.currentStep + 1);
    else toast("Данные сохранены в этом браузере. При необходимости скачайте HTML-файл.");
  });
  byId("export-profile").addEventListener("click", downloadHtml);
  byId("voice-profile").addEventListener("click", () => {
    if (state.currentStep !== 1) {
      navigate(1);
    } else {
      byId("voice-heading")?.scrollIntoView({ behavior: "smooth", block: "center" });
      byId("voice-review")?.focus();
    }
  });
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
