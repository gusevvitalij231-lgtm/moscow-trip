"use strict";

const byId = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const routeById = new Map(allRoutes.map((entry) => [entry.id, entry]));
const tripPrefs = readLocal("moscow-trip-plan", [])[0] ?? {};
const requestedLength = Number(query.get("days") ?? tripPrefs.length);
const tripLength = [3, 4, 5].includes(requestedLength) ? requestedLength : 3;
const initialDay = Number(query.get("day") ?? tripPrefs.day) - 1;
const requestedTheme = query.get("theme") ?? tripPrefs.theme;
const theme = Object.hasOwn(themePlans, requestedTheme) ? requestedTheme : "classic";
const state = {
  length: tripLength,
  day: Number.isInteger(initialDay) && initialDay >= 0 && initialDay < tripLength ? initialDay : 0,
  theme,
  schedule: readSchedule(theme),
  selected: null,
  activeCategories: new Set(Object.keys(categories)),
  mapMode: "day",
  routeFilter: "all",
  foodScope: "day",
  foodKind: "all",
  visited: new Set(readLocal("moscow-visited", []))
};

function readSchedule(defaultTheme) {
  const keys = query.has("routes") ? query.get("routes").split(",") :
    !query.has("theme") && Array.isArray(tripPrefs.schedule) ? tripPrefs.schedule : [];
  const valid = [...new Set(keys.filter((id) => routeById.has(id)))];
  return [...new Set([...valid, ...themePlans[defaultTheme].routes])].slice(0, 5);
}

function readLocal(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function saveLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

const getDay = (index = state.day) => plannedDay(routeById.get(state.schedule[index]), index);
const getActiveDays = () => Array.from({ length: state.length }, (_, index) => getDay(index));

const dateInput = byId("start-date");
const freeMap = byId("free-map");
const paidTickets = byId("paid-tickets");
const hostel = byId("hostel");
const route = byId("route");
const dayControls = byId("days");
const lengthControls = byId("lengths");
const filterControls = byId("filters");
const mapNode = byId("map");
const fitButton = byId("fit-map");
const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  weekday: "short", day: "numeric", month: "long", timeZone: "UTC"
});
const currency = new Intl.NumberFormat("ru-RU");
const coordinates = ({ lat, lng }) => [lat, lng];
const moto = "https://yandex.ru/maps/?";
const publicTransitStops = new Set(["afimall", "manor", "belMetro", "novoMetro", "komMetro", ...publicTransitStopsForTrip]);
const officialLinks = (url, label) => '<a href="' + url + '" target="_blank" rel="noopener">' + label + ' ↗</a>';

function dateFor(index) {
  if (!dateInput.value || !dateInput.validity.valid) return null;
  const date = new Date(dateInput.value + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + index);
  return date;
}

function routeWarning(index) {
  const date = dateFor(index);
  const day = getDay(index);
  if (!date) return "";
  const weekday = date.getUTCDay();
  if (day.closedDay === weekday) return "На выбранную дату основная экспозиция обычно закрыта. Используйте запасной вариант или замените день.";
  if (day.id === "space" && weekday === 1) return "Для музея космонавтики проверьте сеансы на понедельник. Территория ВДНХ остаётся вариантом для прогулки.";
  if (day.id === "estates" && weekday === 1) return "В понедельник запланируйте осмотр усадеб снаружи.";
  if (day.id === "yards" && weekday === 1) return "У части галерей Винзавода выходной по понедельникам. Сверьте отдельные выставки.";
  const dayOfMonth = date.getUTCDate();
  const month = date.getUTCMonth();
  if (day.id === "kuskovo" && weekday === 2 && dayOfMonth + 7 > new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate()) {
    return "В последний вторник месяца у усадьбы санитарный день. Проверьте режим и при необходимости выберите прогулку по лесопарку.";
  }
  if (day.id === "sber" && (weekday === 0 || weekday === 6)) {
    return "На выходных перед поездкой уточните часы туристического центра и доступ в офисы. Уличный маршрут доступен отдельно.";
  }
  if ((month === 11 && dayOfMonth === 31) || (month === 0 && dayOfMonth <= 8)) {
    if (day.id === "indoors" && (month === 11 || dayOfMonth === 1)) return "ГЭС-2 закрыт 31 декабря и 1 января. Выберите другой маршрут.";
    return "На новогодних каникулах у площадок бывает особый график. Проверьте билеты и входы.";
  }
  return "";
}

function priceRange(low, high = low) {
  if (low === high) return currency.format(low) + " ₽";
  return currency.format(low) + "–" + currency.format(high) + " ₽";
}

function announce(message) {
  const toast = byId("announcement");
  clearTimeout(announce.timer);
  toast.hidden = false;
  toast.textContent = message;
  announce.timer = setTimeout(() => { toast.hidden = true; }, 5400);
}

function stopsForDay(day = getDay()) {
  const timed = day.stops.map(([id], index) => ({ ...place(id), number: index + 1 }));
  const mainIds = new Set(timed.map(({ id }) => id));
  const nearby = day.bites.filter((id) => !mainIds.has(id)).map((id) => ({ ...place(id), number: null }));
  return [...timed, ...nearby, { ...place("railTerminal"), number: null }];
}

function pointLink({ id, lat, lng, address }) {
  const text = storedWalk.points.has(id) ? lat + "," + lng : "Москва, " + address;
  return moto + new URLSearchParams({ text, ll: lng + "," + lat, z: "16" });
}

function directionsLink(current, previous) {
  if (!previous) return pointLink(current);
  const point = current.lat + "," + current.lng;
  const start = previous.lat + "," + previous.lng;
  const mode = publicTransitStops.has(current.id) || getDay().edited && airDistance(current, previous) >= 1.7 ? "mt" : "pd";
  return moto + new URLSearchParams({ rtext: start + "~" + point, rtt: mode });
}

function updateControls() {
  lengthControls.querySelectorAll("button").forEach((button) => {
    button.setAttribute("aria-pressed", Number(button.dataset.length) === state.length);
  });
  const oldButtons = [...dayControls.querySelectorAll("button")];
  const focused = oldButtons.find((button) => button === document.activeElement)?.dataset.day;
  dayControls.innerHTML = getActiveDays().map((day, index) => {
    const date = dateFor(index);
    const label = "День " + (index + 1) + ", " + day.short + (date ? ", " + dateFormatter.format(date) : "");
    const subLabel = date ? dateFormatter.format(date) : "День " + (index + 1);
    return '<button class="day-tab" type="button" data-day="' + index + '" aria-pressed="' + (index === state.day) +
      '" aria-label="' + label + '" style="--day:' + day.color + '"><span aria-hidden="true">' + (index + 1) +
      '</span><span class="day-text"><small>' + subLabel + '</small><strong>' + day.short + '</strong></span></button>';
  }).join("");
  if (focused !== undefined) dayControls.querySelector('[data-day="' + focused + '"]')?.focus({ preventScroll: true });
  byId("themes").querySelectorAll("[data-theme]").forEach((button) => button.setAttribute("aria-pressed", button.dataset.theme === state.theme));
  byId("replace-day").textContent = "день " + (state.day + 1);
}

function renderCatalog() {
  const entries = allRoutes.filter((day) => state.routeFilter === "all" || day.tags.includes(state.routeFilter));
  byId("catalog").innerHTML = entries.map((day) => {
    const activeIndex = state.schedule.slice(0, state.length).indexOf(day.id);
    const chosen = activeIndex >= 0;
    const cover = day.image
      ? '<img src="assets/' + day.image + '.jpg" alt="" loading="lazy" decoding="async">'
      : '<span aria-hidden="true" class="catalog-shape">↗</span>';
    return '<article class="catalog-card" style="--route-color:' + day.color + '"><div class="catalog-cover">' + cover +
      '<span class="catalog-tag">' + routeTags[day.tags[0]] + '</span></div><div class="catalog-body"><h3>' + day.short +
      '</h3><p>' + day.subtitle + '</p><small>' + day.walk + ' · ' + day.stops.length + ' точек</small>' +
      '<button class="outline" type="button" data-route="' + day.id + '">' + (chosen ? "Смотреть день " + (activeIndex + 1) : "Выбрать для дня " + (state.day + 1)) + '<span aria-hidden="true"> ↗</span></button></div></article>';
  }).join("");
}

function renderFood() {
  const grid = byId("eats-grid");
  byId("review-archive").hidden = state.foodKind !== "brandt";
  const routePlaces = stopsForDay();
  const ids = state.foodScope === "day" ? [...new Set([...getDay().bites, ...routePlaces.map(({ id }) => id)])] : Object.keys(places);
  const entries = filterFood(ids.map(place).filter((entry) => foodPoint(entry) &&
    (state.foodKind === "all" || entry.category === state.foodKind || entry.category === "personal" &&
      (state.foodKind === "groceries" ? foodInfo(entry).type.includes("store") :
        state.foodKind === "food" && foodInfo(entry).type.some((kind) => kind === "hot" || kind === "snack")))));
  if (!entries.length) {
    grid.innerHTML = '<p class="notice">Под эти условия ничего не подошло. Увеличьте бюджет или время пешком, выберите «Все районы» либо ослабьте фильтр по часам.</p>';
    return;
  }
  grid.innerHTML = entries.map((entry) => {
    const category = categories[entry.category];
    const marker = map ?
      '<button class="map-jump" type="button" data-point="' + entry.id + '">На карте сайта ↑</button>' : "";
    const source = entry.source ? officialLinks(sources[entry.source], "Часы и детали") : "";
    return '<article class="eat-card"><div class="eat-label" style="--cat:' + category.color + '"><span aria-hidden="true">' + category.symbol +
      '</span>' + category.singular + '</div><h3>' + entry.name + '</h3><p class="eat-address">' + entry.address + ' · ' + entry.metro +
      '</p><p class="eat-price">' + entry.price + '</p><p>' + (biteNotes[entry.id] ?? entry.opening) +
      '</p>' + foodExtras(entry) + '<div class="stop-links">' + officialLinks(pointLink(entry), "Как дойти") + source + marker +
      addStopButton(entry.id) + '</div>' + reviewMarkup(entry.id) + '</article>';
  }).join("");
}

function renderProgress() {
  const stops = getDay().stops;
  const checked = stops.filter(([id]) => state.visited.has(id)).length;
  byId("route-progress").textContent = "Посещено " + checked + " из " + stops.length;
  byId("route-meter").value = checked;
}

function renderRoute() {
  const day = getDay();
  const date = dateFor(state.day);
  const warning = routeWarning(state.day);
  route.style.setProperty("--day", day.color);
  const stops = day.stops.map(([id, time, duration, transport, description], index) => {
    const info = place(id);
    const previous = index > 0 ? place(day.stops[index - 1][0]) : null;
    const sourceLink = info.source ? officialLinks(sources[info.source], "Часы и детали") : "";
    const mapLink = officialLinks(directionsLink(info, previous), previous ? "Путь от предыдущей точки" : "Открыть в Яндекс Картах");
    const isVisited = state.visited.has(id);
    return [
      '<li><details class="stop' + (isVisited ? " visited" : "") + '" id="stop-' + id + '" data-stop="' + id + '">',
      '<summary><time datetime="' + time + '">' + time + '</time><span><span class="stop-title">' + (index + 1) + '. ' + info.name + '</span><small>' +
      duration + ' · ' + info.price + '</small></span><span class="toggle" aria-hidden="true">+</span></summary>',
      '<div class="stop-panel"><p class="travel">' + transport + '</p><p>' + description + '</p>',
      '<p class="spec">' + info.address + (info.metro ? ' · метро / МЦК «' + info.metro + '»' : "") + '</p>',
      '<p class="spec">' + info.opening + '</p><div class="stop-links">' + mapLink + sourceLink +
      (map ? '<button class="map-jump" type="button" data-point="' + id + '">На карте ↑</button>' : '') + '</div>',
      reviewMarkup(id),
      stopEditor(day, id, index),
      '<label class="check visit-check"><input type="checkbox" data-visited="' + id + '"' + (isVisited ? " checked" : "") + '> Посетили</label>',
      '</div></details></li>'
    ].join("");
  }).join("");
  const [short, wet, practical] = day.guide;
  route.innerHTML = [
    '<div class="route-header"><p class="route-meta">День ' + (state.day + 1) + (date ? ' · ' + dateFormatter.format(date) : '') + '</p>',
    '<h3>' + day.title + '</h3><p class="route-sub">' + day.subtitle + '</p>',
    '<ul class="route-facts"><li>' + day.hours + '</li><li>' + day.walk + '</li><li>' + day.rides.join("–") + ' поездки</li></ul></div>',
    '<div class="rail-route" id="rail-first"></div>',
    '<p class="route-intro">' + day.intro + '</p>',
    routeEditPanel(day),
    '<p class="notice">' + (warning ? '<strong>' + warning + '</strong> ' : '') + day.tip + '</p>',
    '<details class="field-notes"><summary>Если мало времени или испортилась погода</summary><dl><div><dt>Короткий вариант</dt><dd>' + short +
    '</dd></div><div><dt>Плохая погода</dt><dd>' + wet + '</dd></div><div><dt>На месте</dt><dd>' + practical + '</dd></div></dl></details>',
    '<div class="progress-box"><span id="route-progress"></span><progress id="route-meter" aria-label="Посещённые остановки" max="' + Math.max(1, day.stops.length) +
    '" value="0"></progress><a href="#food-map">Еда и магазины ↓</a></div>',
    '<ol class="route-list">' + stops + '</ol>',
    '<div class="rail-route" id="rail-last"></div>'
  ].join("");
  const first = byId("stop-" + (state.selected ?? day.stops[0]?.[0]));
  if (first) first.open = true;
  renderProgress();
}

const foodEstimates = { thrifty: [650, 1100], standard: [900, 1600], relaxed: [1400, 2300] };

function renderBudget() {
  let transitLow = 0;
  let transitHigh = 0;
  let tickets = 0;
  const fareChange = Date.parse("2027-01-02T00:00:00Z");
  for (const [index, day] of getActiveDays().entries()) {
    const date = dateFor(index);
    const fare = date && date.getTime() < fareChange ? 75 : 84;
    transitLow += day.rides[0] * fare;
    transitHigh += day.rides[1] * fare;
    const closed = date && date.getUTCDay() === day.closedDay;
    if (paidTickets.checked && !closed) tickets += day.ticket;
  }
  const meals = foodEstimates[byId("meal-budget").value].map((rate) => state.length * rate);
  const nights = state.length - 1;
  const bed = hostel.checked ? [1000 * nights, 1800 * nights] : [0, 0];
  const row = (label, amount) => '<div><dt>' + label + '</dt><dd>' + amount + '</dd></div>';
  byId("budget-label").textContent = state.length + (state.length === 5 ? " дней" : " дня") + " · на человека";
  const trains = railBudget();
  byId("budget-total").textContent = priceRange(meals[0] + transitLow + trains + tickets + bed[0], meals[1] + transitHigh + trains + tickets + bed[1]);
  byId("budget-lines").innerHTML =
    row("Еда", priceRange(...meals)) +
    row("Городской транспорт", priceRange(transitLow, transitHigh)) +
    row("Электрички туда и обратно", priceRange(trains)) +
    row("Основные музейные билеты", priceRange(tickets)) +
    (hostel.checked ? row(nights === 4 ? "Хостел, 4 ночи" : "Хостел, " + nights + " ночи", priceRange(...bed)) : "");
  byId("budget-note").textContent = hostel.checked ?
    "Жильё рассчитано на одну ночь меньше числа дней. Стоимость зависит от дат и наличия мест." :
    "Расчёт обновляется при замене дней. Для музеев учтены основные билеты и плановые выходные.";
}

const filterHTML = Object.entries(categories).map(([key, category]) =>
  '<button class="filter" type="button" data-category="' + key + '" aria-pressed="true" style="--cat:' + category.color + '"><span aria-hidden="true">' +
  category.symbol + '</span>' + category.label + '</button>'
).join("");

const river = [
  [55.7507, 37.5084], [55.7490, 37.5230], [55.7458, 37.5364], [55.7403, 37.5423],
  [55.7333, 37.5455], [55.7270, 37.5522], [55.7220, 37.5561], [55.7165, 37.5593],
  [55.7115, 37.5662], [55.7125, 37.5767], [55.7181, 37.5844], [55.7246, 37.5877],
  [55.7307, 37.5887], [55.7354, 37.5968], [55.7410, 37.6026], [55.7447, 37.6100],
  [55.7468, 37.6175], [55.7477, 37.6237], [55.7477, 37.6306], [55.7460, 37.6360],
  [55.7415, 37.6429], [55.7366, 37.6481], [55.7247, 37.6526], [55.7157, 37.6620],
  [55.7091, 37.6640], [55.6975, 37.6679], [55.6850, 37.6788], [55.6737, 37.6798],
  [55.6675, 37.6821], [55.6582, 37.6863], [55.6471, 37.6920]
];

const map = window.L ? L.map(mapNode, {
  scrollWheelZoom: false,
  zoomControl: false,
  preferCanvas: true,
  minZoom: 10,
  maxZoom: 18
}) : null;
const markers = new Map();
let mapLayer;
let mapMessage;

if (map) {
  L.control.zoom({
    position: "topright", zoomInTitle: "Приблизить", zoomOutTitle: "Отдалить"
  }).addTo(map);
  map.attributionControl.setPrefix(false);
  map.createPane("sketch");
  map.getPane("sketch").style.zIndex = 190;
  L.polyline(river, { pane: "sketch", color: "#abbfcc", weight: 14, interactive: false }).addTo(map);
  mapLayer = L.layerGroup().addTo(map);
  mapMessage = document.createElement("p");
  mapMessage.className = "map-message";
  mapMessage.hidden = true;
  mapNode.append(mapMessage);
  if (location.protocol === "file:") {
    mapMessage.textContent = "Схема маршрута. Для карты улиц откройте сайт через HTTP.";
    mapMessage.hidden = false;
  } else {
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 18
    }).addTo(map);
    let loaded = 0;
    tiles.on("tileloadstart", () => {
      if (!loaded) {
        mapMessage.textContent = "Загружается карта улиц…";
        mapMessage.hidden = false;
      }
    });
    tiles.on("tileload", () => { loaded += 1; mapMessage.hidden = true; });
    tiles.on("tileerror", () => {
      if (!loaded) {
        mapMessage.textContent = "Подложка недоступна. Остановки и схема работают.";
        mapMessage.hidden = false;
      }
    });
  }
} else {
  mapNode.innerHTML = '<p class="map-unavailable">Карта не загрузилась. Все точки и ссылки на переходы доступны в расписании.</p>';
  fitButton.hidden = true;
}

function fitMap() {
  if (!map) return;
  const points = mapGroups().flatMap((group) => group.points).map(coordinates);
  if (points.length) map.fitBounds(points, { padding: [40, 40], maxZoom: 16, animate: false });
}

function updateMarkerPositions() {
  if (!map || !markers.size) return;
  const occupied = [];
  for (const { marker, point } of markers.values()) {
    const base = map.latLngToLayerPoint(coordinates(point));
    const display = base.clone();
    if (occupied.some((other) => display.distanceTo(other) < 33)) {
      for (let step = 0; step < 16; step += 1) {
        const angle = step * (Math.PI / 4) - Math.PI / 2;
        const radius = step < 8 ? 35 : 57;
        const target = base.add([Math.cos(angle) * radius, Math.sin(angle) * radius]);
        if (occupied.every((other) => target.distanceTo(other) >= 33)) {
          display.x = target.x;
          display.y = target.y;
          break;
        }
      }
    }
    occupied.push(display);
    marker.setLatLng(map.layerPointToLatLng(display));
  }
}

function mapGroups() {
  const day = getDay();
  const index = state.day;
  if (state.mapMode === "reviews" || state.mapMode === "services" || state.mapMode === "personal") {
    const ids = state.mapMode === "reviews" ? Object.keys(foodReviews) :
      state.mapMode === "services" ? Object.keys(services) : [...storedWalk.points.keys()];
    return [{ day, points: ids.map((id) => ({ ...place(id), number: null })), index }];
  }
  const entries = state.mapMode === "trip" ? getActiveDays() : [day];
  return entries.map((entry) => {
    const points = stopsForDay(entry);
    if (entry.id === day.id && storedWalk.focus && !points.some((point) => point.id === storedWalk.focus)) {
      points.push({ ...place(storedWalk.focus), number: null });
    }
    return { day: entry, points, index: state.schedule.indexOf(entry.id) };
  });
}

function showStop(id, index) {
  if (state.day !== index) changeDay(index);
  state.selected = id;
  const detail = byId("stop-" + id);
  detail.open = true;
  detail.querySelector("summary").focus({ preventScroll: true });
  detail.scrollIntoView({ block: "nearest", behavior: "auto" });
}

function updateMap(refit) {
  const groups = mapGroups();
  const seen = new Set();
  const candidates = groups.flatMap(({ points, index, day }) =>
    points.map((point) => ({ ...point, index, routeColor: day.color, dayName: day.short }))
  );
  // Prefer a numbered stop over an optional marker at the same address.
  candidates.sort((a, b) => Number(Boolean(b.number)) - Number(Boolean(a.number)));
  const points = candidates.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const visible = points.filter(({ category, free }) => state.activeCategories.has(category) && (!freeMap.checked || free));
  byId("map-count").textContent = visible.length + " из " + points.length + " точек";
  if (!map) return;
  map.closePopup();
  mapLayer.clearLayers();
  markers.clear();
  if (refit) fitMap();
  const style = { interactive: false, lineCap: "round" };
  for (const { day, points: all } of groups) {
    const path = all.filter(({ number }) => number).map(coordinates);
    if (!path.length) continue;
    if (state.activeCategories.has("rail")) {
      const terminal = coordinates(place("railTerminal"));
      L.polyline([[terminal, path[0]], [path.at(-1), terminal]], {
        ...style, color: categories.rail.color, opacity: .68, weight: 2, dashArray: "3 7"
      }).addTo(mapLayer);
    }
    L.polyline(path, { ...style, color: "#fffdf3", opacity: .9, weight: 6 }).addTo(mapLayer);
    L.polyline(path, { ...style, color: day.color, weight: 3, dashArray: "5 7" }).addTo(mapLayer);
  }
  for (const point of visible) {
    const category = categories[point.category];
    const numbered = Boolean(point.number);
    const size = numbered ? 34 : 24;
    const icon = L.divIcon({
      className: "map-pin" + (numbered ? "" : " optional-pin") + (numbered && point.category === "brandt" ? " brandt-pin" : ""),
      html: numbered ? String(state.mapMode === "trip" ? point.index + 1 : point.number) : category.symbol,
      iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2]
    });
    const marker = L.marker(coordinates(point), { icon, title: point.name, zIndexOffset: numbered ? 100 : 0 }).addTo(mapLayer);
    marker.getElement().style.setProperty("--pin", state.mapMode === "trip" && numbered ? point.routeColor : category.color);
    marker.getElement().setAttribute("aria-label", (storedWalk.points.get(point.id)?.title ?? point.name) + ", " + category.singular);
    const popup = document.createElement("div");
    popup.innerHTML = "<strong>" + point.name + "</strong><p>" + point.price + "</p><p>" + point.address + "</p>" +
      (state.mapMode === "trip" && numbered ? "<p>День " + (point.index + 1) + " · " + point.dayName + "</p>" : "") +
      officialLinks(pointLink(point), "В Яндекс Картах");
    popup.insertAdjacentHTML("beforeend", '<div class="walk-actions">' +
      (point.category === "service" ? '<p>' + point.opening + '</p>' + officialLinks(sources[point.source], "Схема и детали") : addStopButton(point.id)) +
      personalEditor(point.id) + '</div>');
    if (foodReviews[point.id]) {
      popup.insertAdjacentHTML("beforeend", '<p>' + officialLinks(videoLink(foodReviews[point.id]), "Фрагмент обзора") + '</p>');
    }
    if (numbered) {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "popup-link";
      action.textContent = "Открыть в расписании";
      action.addEventListener("click", () => { map.closePopup(); showStop(point.id, point.index); });
      popup.append(action);
    }
    marker.bindPopup(popup, { maxWidth: 240 });
    marker.on("popupopen", () => { if (numbered && point.index === state.day) state.selected = point.id; marker.getElement().classList.add("active"); });
    marker.on("popupclose", () => marker.getElement()?.classList.remove("active"));
    markers.set(point.id, { marker, point });
  }
  updateMarkerPositions();
}

function revealMarker(id) {
  const info = place(id);
  const inCurrentView = mapGroups().some(({ points }) => points.some((point) => point.id === id));
  if (!inCurrentView) {
    storedWalk.focus = id;
    setMapMode(info.category === "brandt" ? "reviews" : "day");
  }
  if (freeMap.checked && !info.free) freeMap.checked = false;
  state.activeCategories.add(info.category);
  filterControls.querySelector('[data-category="' + info.category + '"]').setAttribute("aria-pressed", "true");
  if (!markers.has(id)) updateMap(false);
  const marker = markers.get(id)?.marker;
  if (!marker) return;
  map.panTo(marker.getLatLng(), { animate: false });
  marker.openPopup();
  mapNode.scrollIntoView({ block: "nearest" });
  marker.getElement().focus({ preventScroll: true });
}

function changeDay(index) {
  state.day = index;
  byId("rail-paste-status").textContent = "";
  saveLocal("moscow-trip-plan", [{ length: state.length, day: index + 1, theme: state.theme, schedule: state.schedule }]);
  state.selected = null;
  storedWalk.focus = null;
  updateControls();
  renderRoute();
  renderCommute();
  renderCatalog();
  renderFood();
  updateMap(true);
}

function chooseRoute(id) {
  const existing = state.schedule.indexOf(id);
  if (existing >= 0 && existing < state.length) {
    changeDay(existing);
  } else {
    if (existing >= 0) state.schedule[existing] = state.schedule[state.day];
    state.schedule[state.day] = id;
    changeDay(state.day);
    renderBudget();
    announce("День " + (state.day + 1) + " · " + getDay().short);
  }
  dayControls.scrollIntoView({ block: "start" });
  dayControls.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
}

function printPlan() {
  const itinerary = getActiveDays().map((day, index) => {
    const date = dateFor(index);
    const warning = routeWarning(index);
    const list = day.stops.map(([id, time, duration, transport, description]) => {
      const point = place(id);
      return '<li><strong>' + time + ' · ' + point.name + '</strong> (' + duration + ', ' + point.price +
        ')<br>' + transport + '. ' + point.address + '<br>' + description + '</li>';
    }).join("");
    const nearby = [...new Set([...day.bites, ...day.stops.map(([id]) => id)])].map(place).filter(foodPoint);
    return '<article><h2>День ' + (index + 1) + ' · ' + day.title + (date ? ' · ' + dateFormatter.format(date) : '') +
      '</h2><p>' + (warning ? warning + " " : "") + day.tip + '</p>' + printableRail(index) + '<ol>' + list +
      '</ol><p><strong>Еда по пути.</strong> ' + nearby.map((point) => point.name + ' (' + point.address + ')').join("; ") + '.</p></article>';
  }).join("");
  byId("print-plan").innerHTML = '<h1>Москва пешком</h1><p>Бюджет на человека — ' + byId("budget-total").textContent + '.</p>' + itinerary;
  window.print();
}

lengthControls.innerHTML = [3, 4, 5].map((length) =>
  '<button type="button" data-length="' + length + '">' + length + (length === 5 ? ' дней' : ' дня') + '</button>'
).join("");
byId("themes").innerHTML = Object.entries(themePlans).map(([id, plan]) =>
  '<button type="button" class="theme-card" data-theme="' + id + '" style="--theme:' + plan.color + '"><span aria-hidden="true">' +
  plan.symbol + '</span><strong>' + plan.label + '</strong><small>' + plan.description + '</small></button>'
).join("");
byId("route-filters").innerHTML = [["all", "Все маршруты"], ...Object.entries(routeTags)].map(([id, label]) =>
  '<button type="button" class="filter" data-route-filter="' + id + '" aria-pressed="' + (id === "all") + '">' + label + '</button>'
).join("");
byId("route-count").textContent = allRoutes.length;
byId("place-count").textContent = Object.keys(places).length;
byId("photo-credits").innerHTML = Object.values(atlasPhotos).map((photo) => '<li>' + officialLinks(photo.work, photo.title) +
  ' · ' + photo.author + ' · ' + officialLinks(photo.url, photo.license) + '</li>').join("");
const packingItems = [
  ["tickets", "Сохранил билеты и адрес жилья для просмотра без интернета"],
  ["fare", "Проверил проезд от вокзала или аэропорта и обратно"],
  ["weather", "Посмотрел погоду и график на выбранные даты"],
  ["water", "Взял воду, запасной перекус и внешний аккумулятор"]
];
const packingChecked = new Set(readLocal("moscow-packing", []));
byId("packing-list").innerHTML = packingItems.map(([id, label]) => '<label class="check"><input type="checkbox" data-pack="' + id +
  '"' + (packingChecked.has(id) ? " checked" : "") + '> ' + label + '</label>').join("");
filterControls.innerHTML = filterHTML;
if (!map) {
  filterControls.parentElement.hidden = true;
  document.querySelector(".map-modes").hidden = true;
}

lengthControls.addEventListener("click", (event) => {
  const button = event.target.closest("[data-length]");
  if (!button) return;
  state.length = Number(button.dataset.length);
  changeDay(Math.min(state.day, state.length - 1));
  renderBudget();
});
byId("themes").addEventListener("click", (event) => {
  const button = event.target.closest("[data-theme]");
  if (!button) return;
  state.theme = button.dataset.theme;
  state.schedule = [...themePlans[state.theme].routes];
  changeDay(0);
  renderBudget();
});
dayControls.addEventListener("click", (event) => {
  const button = event.target.closest("[data-day]");
  if (button && Number(button.dataset.day) !== state.day) changeDay(Number(button.dataset.day));
});
byId("route-filters").addEventListener("click", (event) => {
  const button = event.target.closest("[data-route-filter]");
  if (!button) return;
  state.routeFilter = button.dataset.routeFilter;
  byId("route-filters").querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", item === button));
  renderCatalog();
});
byId("catalog").addEventListener("click", (event) => {
  const button = event.target.closest("[data-route]");
  if (button) chooseRoute(button.dataset.route);
});
filterControls.addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  const category = button.dataset.category;
  const enabled = state.activeCategories.delete(category) === false;
  if (enabled) state.activeCategories.add(category);
  button.setAttribute("aria-pressed", enabled);
  updateMap(false);
});
dateInput.addEventListener("change", () => {
  byId("rail-paste-status").textContent = "";
  updateControls();
  renderRoute();
  renderCommute();
  renderBudget();
});
freeMap.addEventListener("change", () => updateMap(false));
route.addEventListener("change", (event) => {
  const { visited: id } = event.target.dataset;
  if (!id) return;
  if (event.target.checked) state.visited.add(id);
  else state.visited.delete(id);
  event.target.closest(".stop").classList.toggle("visited", event.target.checked);
  saveLocal("moscow-visited", [...state.visited]);
  renderProgress();
  renderWalk();
  renderFood();
});
byId("packing-list").addEventListener("change", (event) => {
  const id = event.target.dataset.pack;
  if (!id) return;
  if (event.target.checked) packingChecked.add(id);
  else packingChecked.delete(id);
  saveLocal("moscow-packing", [...packingChecked]);
});
document.querySelector(".map-modes").addEventListener("click", (event) => {
  const button = event.target.closest("[data-map-mode]");
  if (!button) return;
  setMapMode(button.dataset.mapMode);
});

function setMapMode(mode) {
  state.mapMode = mode;
  const modeCategory = { reviews: "brandt", services: "service", personal: "personal" }[mode];
  if (modeCategory) {
    state.activeCategories.add(modeCategory);
    filterControls.querySelector('[data-category="' + modeCategory + '"]').setAttribute("aria-pressed", "true");
    freeMap.checked = false;
  }
  document.querySelectorAll("[data-map-mode]").forEach((item) => item.setAttribute("aria-pressed", item.dataset.mapMode === mode));
  const help = {
    reviews: "▶ — места из обзоров. Откройте точку, чтобы увидеть ссылку на выпуск.",
    services: "Туалеты, лифты, камеры хранения, переходы и места погреться. Для точного входа откройте схему в карточке.",
    personal: storedWalk.points.size ? "Ваши места. Откройте точку, чтобы изменить её или добавить в день." : "У вас пока нет своих мест. Добавьте первое в разделе «Я в Москве»."
  };
  byId("map-help").innerHTML = help[mode] ?? ('<span class="dash" aria-hidden="true"></span> ' +
    (mode === "trip" ? "Цвет и номер обозначают день поездки." : "Цифры показывают порядок остановок.") +
    " ↔ — вокзал. Синие линии схематично показывают дорогу до него.");
  updateMap(true);
}
for (const section of [route, byId("eats-grid")]) {
  section.addEventListener("click", (event) => {
    const button = event.target.closest("[data-point]");
    if (button) revealMarker(button.dataset.point);
  });
}
byId("food-scope").addEventListener("click", (event) => {
  const button = event.target.closest("[data-food-scope]");
  if (!button) return;
  state.foodScope = button.dataset.foodScope;
  button.parentElement.querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", item === button));
  renderFood();
});
byId("food-filters").addEventListener("click", (event) => {
  const button = event.target.closest("[data-food-kind]");
  if (!button) return;
  state.foodKind = button.dataset.foodKind;
  button.parentElement.querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", item === button));
  renderFood();
});
fitButton.addEventListener("click", fitMap);
for (const control of [paidTickets, hostel, byId("meal-budget")]) control.addEventListener("change", renderBudget);
byId("print-plan-button").addEventListener("click", printPlan);
if (map) map.on("zoomend", updateMarkerPositions);

byId("share").addEventListener("click", async () => {
  if (location.protocol === "file:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    announce("Опубликуйте сайт, чтобы получить ссылку для других людей.");
    return;
  }
  const url = new URL(location.href);
  url.search = new URLSearchParams({
    days: state.length, day: state.day + 1, theme: state.theme, routes: state.schedule.join(",")
  });
  url.hash = "plan";
  try {
    if (navigator.share) {
      await navigator.share({ title: "Москва пешком", url: url.href });
      return;
    }
  } catch (error) {
    if (error.name === "AbortError") return;
  }
  try {
    await navigator.clipboard.writeText(url.href);
    announce("Ссылка на маршрут скопирована.");
  } catch {
    window.prompt("Скопируйте ссылку на маршрут", url.href);
  }
});

byId("closed-review-links").innerHTML = officialLinks(closedReview.video, "Фрагмент обзора") + " · " + officialLinks(closedReview.source, "Статус заведения");
setupWalkData();
setupWalk();
setupRailPicker();
setupCommute();
changeDay(state.day);
renderBudget();