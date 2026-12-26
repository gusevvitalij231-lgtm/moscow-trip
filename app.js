"use strict";

const byId = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const tripLength = [3, 4, 5].includes(Number(query.get("days"))) ? Number(query.get("days")) : 3;
const initialDay = Number(query.get("day")) - 1;
const state = {
  length: tripLength,
  day: Number.isInteger(initialDay) && initialDay >= 0 && initialDay < tripLength ? initialDay : 0,
  selected: null,
  activeCategories: new Set(Object.keys(categories))
};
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
const publicTransitStops = new Set(["afimall", "manor"]);
const officialLinks = (url, label) => '<a href="' + url + '" target="_blank" rel="noopener">' + label + ' ↗</a>';

function dateFor(index) {
  if (!dateInput.value || !dateInput.validity.valid) return null;
  const date = new Date(dateInput.value + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + index);
  return date;
}

function routeWarning(index) {
  const date = dateFor(index);
  const weekday = date?.getUTCDay();
  if (index === 0 && weekday === 4) return "На выбранную дату приходится четверг: Соборная площадь закрыта.";
  if (index === 1 && weekday === 1) return "На выбранную дату приходится понедельник: Третьяковка закрыта.";
  if (index === 2 && weekday === 1) return "Музей космонавтики в этот понедельник требует проверки по календарю сеансов. ВДНХ можно посетить и без музея.";
  if (index === 4 && weekday === 1) return "На выбранную дату приходится понедельник: запланируйте осмотр усадеб снаружи.";
  return "";
}

function priceRange(low, high = low) {
  if (low === high) return currency.format(low) + " ₽";
  return currency.format(low) + "–" + currency.format(high) + " ₽";
}

function countStops(count) {
  if (count === 1) return "1 остановка";
  if (count >= 2 && count <= 4) return count + " остановки";
  return count + " остановок";
}

function announce(message) {
  const toast = byId("announcement");
  clearTimeout(announce.timer);
  toast.hidden = false;
  toast.textContent = message;
  announce.timer = setTimeout(() => { toast.hidden = true; }, 5400);
}

function stopsForDay() {
  return days[state.day].stops.map(([id], index) => ({ ...place(id), number: index + 1 }));
}

function directionsLink(current, previous) {
  const point = current.lat + "," + current.lng;
  if (!previous) return moto + new URLSearchParams({ pt: point + ",pm2rdm", z: "16" });
  const start = previous.lat + "," + previous.lng;
  const mode = publicTransitStops.has(current.id) ? "mt" : "pd";
  return moto + new URLSearchParams({ rtext: start + "~" + point, rtt: mode });
}

function updateControls() {
  lengthControls.querySelectorAll("button").forEach((button) => {
    button.setAttribute("aria-pressed", Number(button.dataset.length) === state.length);
  });
  dayControls.querySelectorAll("button").forEach((button) => {
    const index = Number(button.dataset.day);
    const date = dateFor(index);
    const name = "День " + (index + 1) + ", " + days[index].short;
    button.hidden = index >= state.length;
    button.setAttribute("aria-pressed", index === state.day);
    button.setAttribute("aria-label", date ? name + ", " + dateFormatter.format(date) : name);
  });
}

function renderRoute() {
  const day = days[state.day];
  const date = dateFor(state.day);
  const warning = routeWarning(state.day);
  route.style.setProperty("--day", day.color);
  const stops = day.stops.map(([id, time, duration, transport, description], index) => {
    const info = place(id);
    const previous = index > 0 ? place(day.stops[index - 1][0]) : null;
    const sourceLink = info.source ? officialLinks(sources[info.source], "Официальный сайт") : "";
    const mapLink = officialLinks(directionsLink(info, previous), previous ? "Путь от предыдущей точки" : "Открыть в Яндекс Картах");
    return [
      '<li><details class="stop" id="stop-' + id + '" data-stop="' + id + '">',
      '<summary><time datetime="' + time + '">' + time + '</time><span><span class="stop-title">' + info.name + '</span><small>' + duration + ' · ' + info.price + '</small></span><span class="toggle" aria-hidden="true">+</span></summary>',
      '<div class="stop-panel"><p class="travel">' + transport + '</p><p>' + description + '</p>',
      '<p class="spec">' + info.address + ' · метро / МЦК «' + info.metro + '»</p>',
      '<p class="spec">' + info.opening + '</p>',
      '<div class="stop-links">' + mapLink + sourceLink +
      (map ? '<button class="map-jump" type="button" data-point="' + id + '">На карте ↑</button>' : '') + '</div>',
      '</div></details></li>'
    ].join("");
  }).join("");

  route.innerHTML = [
    '<p class="route-meta">День ' + (state.day + 1) + (date ? ' · ' + dateFormatter.format(date) : '') + '</p>',
    '<h3>' + day.title + '</h3><p class="route-sub">' + day.subtitle + '</p>',
    '<ul class="route-facts"><li>' + day.hours + '</li><li>' + day.walk + '</li><li>' + day.rides.join("–") + ' поездки с дорогой до маршрута и обратно</li></ul>',
    '<p class="route-intro">' + day.intro + '</p>',
    '<p class="notice">' + (warning ? '<strong>' + warning + '</strong> ' : '') + day.tip + '</p>',
    '<ol class="route-list">' + stops + '</ol>'
  ].join("");
  const first = byId("stop-" + (state.selected ?? day.stops[0][0]));
  if (first) first.open = true;
}

function renderBudget() {
  let transitLow = 0;
  let transitHigh = 0;
  let tickets = 0;
  const fareChange = Date.parse("2027-01-02T00:00:00Z");
  for (const [index, day] of days.slice(0, state.length).entries()) {
    const date = dateFor(index);
    const fare = date && date.getTime() < fareChange ? 75 : 84;
    transitLow += day.rides[0] * fare;
    transitHigh += day.rides[1] * fare;
    const closed = (index === 0 || index === 1) && routeWarning(index);
    if (paidTickets.checked && !closed) tickets += day.ticket;
  }
  const meals = [900 * state.length, 1600 * state.length];
  const nights = state.length - 1;
  const bed = hostel.checked ? [1000 * nights, 1800 * nights] : [0, 0];
  const row = (label, amount) => '<div><dt>' + label + '</dt><dd>' + amount + '</dd></div>';
  byId("budget-label").textContent = state.length + (state.length === 5 ? " дней" : " дня") + " · на человека";
  byId("budget-total").textContent = priceRange(meals[0] + transitLow + tickets + bed[0], meals[1] + transitHigh + tickets + bed[1]);
  byId("budget-lines").innerHTML =
    row("Еда", priceRange(...meals)) +
    row("Городской транспорт", priceRange(transitLow, transitHigh)) +
    row("Выбранные музейные билеты", priceRange(tickets)) +
    (hostel.checked ? row(nights === 4 ? "Хостел, 4 ночи" : "Хостел, " + nights + " ночи", priceRange(...bed)) : "");
  byId("budget-note").textContent = hostel.checked ?
    "Жильё рассчитано на одну ночь меньше числа дней. Стоимость зависит от дат и наличия мест." :
    "Добавьте хостел, чтобы учесть проживание. При выключенных билетах в расписании остаются бесплатные альтернативы.";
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
  if (map) map.fitBounds(stopsForDay().map(coordinates), { padding: [41, 41], maxZoom: 16, animate: false });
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

function showStop(id) {
  state.selected = id;
  const detail = byId("stop-" + id);
  detail.open = true;
  const summary = detail.querySelector("summary");
  summary.focus({ preventScroll: true });
  detail.scrollIntoView({ block: "nearest", behavior: "auto" });
}

function updateMap(refit) {
  const points = stopsForDay();
  const visible = points.filter(({ category, free }) => state.activeCategories.has(category) && (!freeMap.checked || free));
  byId("map-count").textContent = countStops(visible.length) + " из " + points.length;
  if (!map) return;
  map.closePopup();
  mapLayer.clearLayers();
  markers.clear();
  if (refit) fitMap();
  const style = { interactive: false, lineCap: "round" };
  L.polyline(points.map(coordinates), { ...style, color: "#fffdf3", opacity: .9, weight: 6 }).addTo(mapLayer);
  L.polyline(points.map(coordinates), { ...style, color: days[state.day].color, weight: 3, dashArray: "5 7" }).addTo(mapLayer);
  for (const point of visible) {
    const icon = L.divIcon({ className: "map-pin", html: String(point.number), iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -15] });
    const marker = L.marker(coordinates(point), { icon, title: point.name }).addTo(mapLayer);
    marker.getElement().style.setProperty("--pin", categories[point.category].color);
    marker.getElement().setAttribute("aria-label", point.number + ". " + point.name);
    const popup = document.createElement("div");
    popup.innerHTML = "<strong>" + point.name + "</strong><p>" + point.price + "</p>";
    const action = document.createElement("button");
    action.type = "button";
    action.className = "popup-link";
    action.textContent = "Открыть в расписании";
    action.addEventListener("click", () => { map.closePopup(); showStop(point.id); });
    popup.append(action);
    marker.bindPopup(popup, { maxWidth: 225 });
    marker.on("popupopen", () => { state.selected = point.id; marker.getElement().classList.add("active"); });
    marker.on("popupclose", () => marker.getElement()?.classList.remove("active"));
    markers.set(point.id, { marker, point });
  }
  updateMarkerPositions();
}

function revealMarker(id) {
  const info = place(id);
  if (freeMap.checked && !info.free) freeMap.checked = false;
  state.activeCategories.add(info.category);
  filterControls.querySelector('[data-category="' + info.category + '"]').setAttribute("aria-pressed", "true");
  if (!markers.has(id)) updateMap(false);
  const marker = markers.get(id).marker;
  map.panTo(marker.getLatLng(), { animate: false });
  marker.openPopup();
  mapNode.scrollIntoView({ block: "nearest" });
  marker.getElement().focus({ preventScroll: true });
}

function changeDay(index) {
  state.day = index;
  state.selected = null;
  updateControls();
  renderRoute();
  updateMap(true);
}

lengthControls.innerHTML = [3, 4, 5].map((length) =>
  '<button type="button" data-length="' + length + '">' + length + (length === 5 ? ' дней' : ' дня') + '</button>'
).join("");
dayControls.innerHTML = days.map((day, index) =>
  '<button class="day-tab" type="button" data-day="' + index + '" style="--day:' + day.color + '"><span aria-hidden="true">' +
  (index + 1) + '</span><span>' + day.short + '</span></button>'
).join("");
filterControls.innerHTML = filterHTML;
if (!map) filterControls.parentElement.hidden = true;

lengthControls.addEventListener("click", (event) => {
  const button = event.target.closest("[data-length]");
  if (!button) return;
  state.length = Number(button.dataset.length);
  if (state.day >= state.length) changeDay(state.length - 1);
  updateControls();
  renderBudget();
});
dayControls.addEventListener("click", (event) => {
  const button = event.target.closest("[data-day]");
  if (button && Number(button.dataset.day) !== state.day) changeDay(Number(button.dataset.day));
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
dateInput.addEventListener("change", () => { updateControls(); renderRoute(); renderBudget(); });
freeMap.addEventListener("change", () => updateMap(false));
route.addEventListener("click", (event) => {
  const button = event.target.closest("[data-point]");
  if (button) revealMarker(button.dataset.point);
});
fitButton.addEventListener("click", fitMap);
paidTickets.addEventListener("change", renderBudget);
hostel.addEventListener("change", renderBudget);
if (map) map.on("zoomend", updateMarkerPositions);

byId("share").addEventListener("click", async () => {
  if (location.protocol === "file:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    announce("Опубликуйте сайт, чтобы получить ссылку для других людей.");
    return;
  }
  const url = new URL(location.href);
  url.search = new URLSearchParams({ days: state.length, day: state.day + 1 });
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

updateControls();
renderRoute();
updateMap(true);
renderBudget();