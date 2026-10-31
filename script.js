const currencyNames = {
  USD: "Долар США",
  EUR: "Євро",
  GBP: "Фунт стерлінгів",
  PLN: "Польський злотий",
  CHF: "Швейцарський франк",
  CNY: "Китайський юань",
};

const currencyCodes = {
  840: "USD",
  978: "EUR",
  826: "GBP",
  985: "PLN",
  756: "CHF",
  156: "CNY",
};

const refreshBtn = document.getElementById("refreshBtn");
const lastUpdateEl = document.getElementById("lastUpdate");
const ratesStatusEl = document.getElementById("ratesStatus");
const cardsContainer = document.getElementById("cardsContainer");
const amountInput = document.getElementById("amountInput");
const fromCurrencySelect = document.getElementById("fromCurrency");
const toCurrencySelect = document.getElementById("toCurrency");
const resultBox = document.getElementById("resultBox");
const swapBtn = document.getElementById("swapBtn");

// CNY calculator elements
const cnyAmountInput = document.getElementById("cnyAmount");
const cnyWithFeeEl = document.getElementById("cnyWithFee");
const cnyInUahEl = document.getElementById("cnyInUah");
const cnyRateEl = document.getElementById("cnyRate");

let rates = {};

async function fetchRates() {
  if (refreshBtn.disabled) return;
  try {
    refreshBtn.disabled = true;
    refreshBtn.textContent = "⟳ Оновлення...";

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
        map[code] = {
          rateBuy,
          rateSell,
          rateCross: item.rateCross,
        };
      }
    });
    if (Object.keys(map).length === 0) throw new Error("API не повернув доступних курсів");

    rates = map;
    renderCards();
    initConverterOptions();
    updateResult();
    updateCnyCalc();

    const now = new Date();
    lastUpdateEl.textContent = now.toLocaleTimeString("uk-UA");
    ratesStatusEl.textContent = "";
  } catch (e) {
    console.error(e);
    updateCnyCalc();
    ratesStatusEl.textContent = Object.keys(rates).length
      ? "Не вдалося оновити курси. Показано дані попереднього оновлення."
      : "Не вдалося завантажити курси. Перевірте інтернет і натисніть «Оновити».";
  } finally {
    refreshBtn.disabled = false;
    refreshBtn.textContent = "⟳ Оновити";
  }
}

function renderCards() {
  cardsContainer.innerHTML = "";

  Object.entries(rates).forEach(([code, data]) => {
    const card = document.createElement("article");
    card.className = "card";

    const name = currencyNames[code] || code;
    const digits = code === "CNY" ? 4 : 2;
    const spread = (data.rateSell - data.rateBuy).toFixed(2);
    const avg = data.rateCross
      ? data.rateCross.toFixed(digits)
      : ((data.rateBuy + data.rateSell) / 2).toFixed(digits);

    card.innerHTML = `
      <div class="card-header">
        <div class="card-left">
          <div class="card-code">${code}</div>
          <div class="card-texts">
            <h3>${code}</h3>
            <p>${name}</p>
          </div>
        </div>
        <div class="pill-rate">${avg} ₴</div>
      </div>
      <div class="card-row buy">
        <span class="label">Купівля</span>
        <span class="value">${data.rateBuy.toFixed(digits)} ₴</span>
      </div>
      <div class="card-row sell">
        <span class="label">Продаж</span>
        <span class="value">${data.rateSell.toFixed(digits)} ₴</span>
      </div>
      <div class="card-footer">
        <span>Спред: ${spread} ₴</span>
      </div>
    `;

    cardsContainer.appendChild(card);
  });
}

function initConverterOptions() {
  const currencies = ["UAH", ...Object.keys(rates)];
  const previousFrom = fromCurrencySelect.value;
  const previousTo = toCurrencySelect.value;

  fromCurrencySelect.innerHTML = "";
  toCurrencySelect.innerHTML = "";

  currencies.forEach((curr) => {
    const opt1 = document.createElement("option");
    opt1.value = curr;
    opt1.textContent = curr;
    fromCurrencySelect.appendChild(opt1);

    const opt2 = document.createElement("option");
    opt2.value = curr;
    opt2.textContent = curr;
    toCurrencySelect.appendChild(opt2);
  });

  fromCurrencySelect.value = currencies.includes(previousFrom)
    ? previousFrom : (rates.USD ? "USD" : "UAH");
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

function convert() {
  const input = Number(amountInput.value);
  const amount = Number.isFinite(input) ? Math.max(0, input) : 0;
  const from = fromCurrencySelect.value;
  const to = toCurrencySelect.value;

  return convertAmount(amount, from, to);
}

function updateResult() {
  const value = convert();
  resultBox.textContent = Number.isFinite(value) ? value.toFixed(2) : "—";
}

function updateCnyCalc() {
  if (!cnyAmountInput || !cnyWithFeeEl || !cnyInUahEl || !cnyRateEl) return;

  const amount = Number(cnyAmountInput.value);
  const base = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const withFee = Math.round((base * 1.03 + Number.EPSILON) * 100) / 100;
  cnyWithFeeEl.textContent = withFee.toFixed(2) + " CNY";

  const cnyRate = rates.CNY?.rateCross || rates.CNY?.rateSell;
  if (!Number.isFinite(cnyRate) || cnyRate <= 0) {
    cnyInUahEl.textContent = "—";
    cnyRateEl.textContent = "Курс CNY/UAH недоступний. Натисніть «Оновити».";
    return;
  }

  const inUah = withFee * cnyRate;

  cnyInUahEl.textContent = inUah.toFixed(2) + " UAH";
  cnyRateEl.textContent = `Курс Monobank: 1 CNY = ${cnyRate.toFixed(4)} UAH`;
}

refreshBtn.addEventListener("click", fetchRates);
amountInput.addEventListener("input", updateResult);
fromCurrencySelect.addEventListener("change", updateResult);
toCurrencySelect.addEventListener("change", updateResult);
swapBtn.addEventListener("click", () => {
  const from = fromCurrencySelect.value;
  fromCurrencySelect.value = toCurrencySelect.value;
  toCurrencySelect.value = from;
  updateResult();
});

if (cnyAmountInput) {
  cnyAmountInput.addEventListener("input", updateCnyCalc);
}

fetchRates();
setInterval(fetchRates, 300000);
