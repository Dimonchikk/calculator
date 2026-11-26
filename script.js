const currencyNames = {
  CNY: "Китайський юань",
  USD: "Долар США",
  EUR: "Євро",
  GBP: "Фунт стерлінгів",
  PLN: "Польський злотий",
  CHF: "Швейцарський франк",
};

const currencySymbols = {
  CNY: "¥",
  USD: "$",
  EUR: "€",
  GBP: "£",
  PLN: "zł",
  CHF: "₣",
};

const currencyCodes = {
  840: "USD",
  978: "EUR",
  826: "GBP",
  985: "PLN",
  756: "CHF",
  156: "CNY",
};

// Порядок показу в списку курсів (юань перший — він головний для Poizon)
const ORDER = ["CNY", "USD", "EUR", "PLN", "GBP", "CHF"];
const FEE = 0.03;
// Митниця України (станом на 2026): безмитно до €150 на посилку,
// понад ліміт — 10% мита + 20% ПДВ (від перевищення + мито).
const DUTY_FREE_EUR = 150;
const DUTY = 0.10;
const VAT = 0.20;
const NEAR_LIMIT = 0.85;

const $ = (id) => document.getElementById(id);

const refreshBtn = $("refreshBtn");
const lastUpdateEl = $("lastUpdate");
const liveDot = $("liveDot");
const ratesStatusEl = $("ratesStatus");
const cardsContainer = $("cardsContainer");
const amountInput = $("amountInput");
const fromCurrencySelect = $("fromCurrency");
const toCurrencySelect = $("toCurrency");
const resultBox = $("resultBox");
const swapBtn = $("swapBtn");

const cnyAmountInput = $("cnyAmount");
const cnyBaseEl = $("cnyBase");
const cnyFeeEl = $("cnyFee");
const cnyWithFeeEl = $("cnyWithFee");
const cnyInUahEl = $("cnyInUah");
const cnyRateEl = $("cnyRate");
const clearBtn = $("clearBtn");
const copyBtn = $("copyBtn");
const chips = document.querySelectorAll(".chip");
const toast = $("toast");
const customsEl = $("customs");
const customsTitle = $("customsTitle");
const customsEur = $("customsEur");
const customsFill = $("customsFill");
const customsMsg = $("customsMsg");

let rates = {};
let lastUah = NaN;

/* ---------- Форматування ---------- */
const fmt = (n, digits = 2) =>
  n.toLocaleString("uk-UA", { minimumFractionDigits: digits, maximumFractionDigits: digits });

// Приймає і кому, і крапку, ігнорує пробіли
function parseNum(str) {
  const clean = String(str).replace(/\s/g, "").replace(",", ".");
  const n = parseFloat(clean);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Дозволяє вводити тільки цифри і один десятковий роздільник
function sanitizeInput(el) {
  const pos = el.selectionStart;
  const before = el.value;
  let v = before.replace(/[^\d.,]/g, "").replace(",", ".");
  const dot = v.indexOf(".");
  if (dot !== -1) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  if (v !== before) {
    el.value = v;
    const p = Math.max(0, pos - (before.length - v.length));
    el.setSelectionRange(p, p);
  }
}

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};

/* ---------- Завантаження курсів ---------- */
async function fetchRates() {
  if (refreshBtn.disabled) return;
  try {
    refreshBtn.disabled = true;

    const res = await fetch("https://api.monobank.ua/bank/currency");
    if (!res.ok) throw new Error(`Помилка API Monobank: ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error("Некоректна відповідь API Monobank");

    const map = {};
    data.forEach((item) => {
      if (item.currencyCodeB === 980 && currencyCodes[item.currencyCodeA]) {
        const code = currencyCodes[item.currencyCodeA];
        const rateBuy = item.rateBuy || item.rateCross;
        const rateSell = item.rateSell || item.rateCross;
        if (!(Number.isFinite(rateBuy) && rateBuy > 0 && Number.isFinite(rateSell) && rateSell > 0)) return;
        map[code] = { rateBuy, rateSell, rateCross: item.rateCross };
      }
    });
    if (Object.keys(map).length === 0) throw new Error("API не повернув доступних курсів");

    rates = map;
    renderRates();
    initConverterOptions();
    updateResult();
    updateCnyCalc();

    const now = new Date();
    lastUpdateEl.textContent = "Курс оновлено о " + now.toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" });
    liveDot.className = "dot ok";
    ratesStatusEl.textContent = "";
  } catch (e) {
    console.error(e);
    updateCnyCalc();
    liveDot.className = "dot err";
    if (Object.keys(rates).length) {
      ratesStatusEl.textContent = "Не вдалося оновити курс. Показано дані попереднього оновлення.";
    } else {
      lastUpdateEl.textContent = "Курс недоступний";
      cardsContainer.innerHTML = "";
      ratesStatusEl.textContent = "Не вдалося завантажити курси. Перевір інтернет і натисни «Оновити» (Monobank дозволяє оновлення раз на хвилину).";
    }
  } finally {
    refreshBtn.disabled = false;
  }
}

/* ---------- Список курсів ---------- */
function renderRates() {
  cardsContainer.innerHTML = "";
  const codes = ORDER.filter((c) => rates[c]);

  codes.forEach((code) => {
    const data = rates[code];
    const digits = code === "CNY" ? 4 : 2;
    const row = document.createElement("div");
    row.className = "rate" + (code === "CNY" ? " is-cny" : "");

    const hasSpread = data.rateBuy !== data.rateSell;
    const main = hasSpread
      ? `${fmt(data.rateBuy, digits)}<span>/</span>${fmt(data.rateSell, digits)}`
      : fmt(data.rateCross || data.rateSell, digits);
    const sub = hasSpread
      ? `спред ${fmt(data.rateSell - data.rateBuy, 2)} ₴`
      : "крос-курс";

    row.innerHTML = `
      <div class="rate-flag">${currencySymbols[code] || code[0]}</div>
      <div>
        <div class="rate-code">${code}</div>
        <div class="rate-name">${currencyNames[code] || code}</div>
      </div>
      <div class="rate-vals">
        <div class="rate-main">${main} ₴</div>
        <div class="rate-cross">${sub}</div>
      </div>`;
    cardsContainer.appendChild(row);
  });
}

/* ---------- Конвертер ---------- */
function initConverterOptions() {
  const currencies = ["UAH", ...ORDER.filter((c) => rates[c])];
  const previousFrom = fromCurrencySelect.value || store.get("from");
  const previousTo = toCurrencySelect.value || store.get("to");

  [fromCurrencySelect, toCurrencySelect].forEach((sel) => {
    sel.innerHTML = "";
    currencies.forEach((curr) => sel.add(new Option(curr, curr)));
  });

  fromCurrencySelect.value = currencies.includes(previousFrom) ? previousFrom : (rates.USD ? "USD" : "UAH");
  toCurrencySelect.value = currencies.includes(previousTo) ? previousTo : "UAH";
}

function convertAmount(amount, from, to) {
  if (from === to) return amount;
  if (!rates || Object.keys(rates).length === 0) return NaN;

  if (from === "UAH" && to !== "UAH") {
    if (!rates[to]) return NaN;
    return amount / rates[to].rateSell;
  } else if (from !== "UAH" && to === "UAH") {
    if (!rates[from]) return NaN;
    return amount * rates[from].rateBuy;
  } else if (from !== "UAH" && to !== "UAH") {
    if (!rates[from] || !rates[to]) return NaN;
    const uahAmount = amount * rates[from].rateBuy;
    return uahAmount / rates[to].rateSell;
  }
  return NaN;
}

function updateResult() {
  const value = convertAmount(parseNum(amountInput.value), fromCurrencySelect.value, toCurrencySelect.value);
  resultBox.textContent = Number.isFinite(value) ? fmt(value) : "—";
}

/* ---------- Калькулятор Poizon ---------- */
function updateCnyCalc() {
  const base = parseNum(cnyAmountInput.value);
  const withFee = Math.round((base * (1 + FEE) + Number.EPSILON) * 100) / 100;
  const fee = Math.round((withFee - base) * 100) / 100;

  cnyBaseEl.textContent = "¥" + fmt(base);
  cnyFeeEl.textContent = "+ ¥" + fmt(fee);
  cnyWithFeeEl.textContent = "¥" + fmt(withFee);
  clearBtn.hidden = cnyAmountInput.value === "";

  chips.forEach((c) => c.classList.toggle("active", Number(c.dataset.v) === base));

  const cnyRate = rates.CNY?.rateCross || rates.CNY?.rateSell;
  if (!Number.isFinite(cnyRate) || cnyRate <= 0) {
    lastUah = NaN;
    cnyInUahEl.textContent = "— ₴";
    cnyRateEl.textContent = "недоступний";
    copyBtn.disabled = true;
    updateCustoms(NaN);
    return;
  }

  const inUah = withFee * cnyRate;
  const text = fmt(inUah) + " ₴";
  if (cnyInUahEl.textContent !== text) {
    cnyInUahEl.textContent = text;
    cnyInUahEl.classList.remove("bump");
    void cnyInUahEl.offsetWidth; // перезапуск анімації
    cnyInUahEl.classList.add("bump");
  }
  lastUah = inUah;
  copyBtn.disabled = base === 0;
  cnyRateEl.textContent = `1 ¥ = ${fmt(cnyRate, 4)} ₴`;
  updateCustoms(inUah);
}

function eurRate() {
  const e = rates.EUR;
  if (!e) return NaN;
  return e.rateCross || (e.rateBuy + e.rateSell) / 2;
}

function updateCustoms(uah) {
  const eur = eurRate();
  if (!Number.isFinite(uah) || !Number.isFinite(eur) || eur <= 0) {
    customsEl.className = "customs";
    customsTitle.textContent = "Безмитний ліміт";
    customsEur.textContent = `€${DUTY_FREE_EUR}`;
    customsFill.style.width = "0";
    customsMsg.textContent = "";
    return;
  }

  const valueEur = uah / eur;
  const ratio = valueEur / DUTY_FREE_EUR;
  customsFill.style.width = Math.min(100, ratio * 100) + "%";
  customsEur.textContent = `≈ €${fmt(valueEur, 0)} з €${DUTY_FREE_EUR}`;

  if (ratio > 1) {
    const excessUah = (valueEur - DUTY_FREE_EUR) * eur;
    const duty = excessUah * DUTY;
    const vat = (excessUah + duty) * VAT;
    const tax = duty + vat;
    customsEl.className = "customs over";
    customsTitle.textContent = "⚠ Підлягає розмитненню";
    customsMsg.innerHTML = `
      Вартість перевищує безмитний ліміт €${DUTY_FREE_EUR}. З суми перевищення
      (≈ €${fmt(valueEur - DUTY_FREE_EUR, 0)}) доведеться сплатити 10% мита + 20% ПДВ.
      <div class="customs-sum"><span>Мито + ПДВ ≈</span><span>${fmt(tax)} ₴</span></div>
      <div class="customs-sum"><span>Разом з розмитненням ≈</span><span>${fmt(uah + tax)} ₴</span></div>`;
  } else if (ratio >= NEAR_LIMIT) {
    customsEl.className = "customs near";
    customsTitle.textContent = "Близько до ліміту";
    customsMsg.innerHTML = `Залишилось ≈ <b>€${fmt(DUTY_FREE_EUR - valueEur, 0)}</b>. Доставка або дорожчий розмір можуть вивести посилку за ліміт.`;
  } else {
    customsEl.className = "customs";
    customsTitle.textContent = "Безмитний ліміт";
    customsMsg.textContent = "";
  }
}

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(showToast.t);
  showToast.t = setTimeout(() => toast.classList.remove("show"), 1600);
}

/* ---------- Події ---------- */
refreshBtn.addEventListener("click", fetchRates);

cnyAmountInput.addEventListener("input", () => {
  sanitizeInput(cnyAmountInput);
  store.set("cny", cnyAmountInput.value);
  updateCnyCalc();
});

clearBtn.addEventListener("click", () => {
  cnyAmountInput.value = "";
  store.set("cny", "");
  updateCnyCalc();
  cnyAmountInput.focus();
});

chips.forEach((chip) =>
  chip.addEventListener("click", () => {
    cnyAmountInput.value = chip.dataset.v;
    store.set("cny", chip.dataset.v);
    updateCnyCalc();
  })
);

copyBtn.addEventListener("click", async () => {
  if (!Number.isFinite(lastUah)) return;
  const value = lastUah.toFixed(2);
  try {
    await navigator.clipboard.writeText(value);
    showToast("Скопійовано: " + fmt(lastUah) + " ₴");
  } catch {
    showToast(fmt(lastUah) + " ₴");
  }
});

amountInput.addEventListener("input", () => {
  sanitizeInput(amountInput);
  updateResult();
});
fromCurrencySelect.addEventListener("change", () => { store.set("from", fromCurrencySelect.value); updateResult(); });
toCurrencySelect.addEventListener("change", () => { store.set("to", toCurrencySelect.value); updateResult(); });
swapBtn.addEventListener("click", () => {
  const from = fromCurrencySelect.value;
  fromCurrencySelect.value = toCurrencySelect.value;
  toCurrencySelect.value = from;
  store.set("from", fromCurrencySelect.value);
  store.set("to", toCurrencySelect.value);
  updateResult();
});

/* ---------- Старт ---------- */
const saved = store.get("cny");
if (saved) cnyAmountInput.value = saved;
updateCnyCalc();

fetchRates();
setInterval(fetchRates, 300000);
