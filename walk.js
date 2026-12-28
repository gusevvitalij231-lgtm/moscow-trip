"use strict";

const storedWalk = { edits: new Map(), points: new Map(), position: null, focus: null, picking: false, editing: null };
const moscowClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short"
});
const moscowDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" });

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function storeUserPoint(point) {
  storedWalk.points.set(point.id, point);
  const rawPrice = point.price;
  const address = escapeText(point.address || point.lat.toFixed(5) + ", " + point.lng.toFixed(5));
  places[point.id] = [escapeText(point.title), "personal", point.lat, point.lng, address, "",
    rawPrice === null ? "Цена не указана" : priceRange(rawPrice),
    escapeText(point.note || "Личная остановка"), null, rawPrice === 0];
}

function setupWalkData() {
  for (const [key, ids] of readLocal("moscow-day-edits", [])) {
    if (typeof key === "string" && Array.isArray(ids)) storedWalk.edits.set(key, ids);
  }
  for (const point of readLocal("moscow-personal-places", [])) {
    if (point && /^own-[a-z0-9-]+$/.test(point.id) && typeof point.title === "string" &&
        Number.isFinite(point.lat) && Math.abs(point.lat) <= 90 && Number.isFinite(point.lng) && Math.abs(point.lng) <= 180) {
      storeUserPoint(point);
    }
  }
}

function routeEditKey(index) {
  return (index + 1) + ":" + state.schedule[index];
}

function exportTime(mins) {
  return mins >= 1440 ? formatTime(mins % 1440) + " (+" + Math.floor(mins / 1440) + " д.)" : formatTime(Math.max(0, mins));
}

function airDistance(from, to) {
  const radians = Math.PI / 180;
  const latitude = (to.lat - from.lat) * radians;
  const longitude = (to.lng - from.lng) * radians;
  const chord = Math.sin(latitude / 2) ** 2 + Math.cos(from.lat * radians) * Math.cos(to.lat * radians) * Math.sin(longitude / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, chord)));
}

function footMinutes(from, to) {
  return Math.max(2, Math.ceil(airDistance(from, to) * 19));
}

function travelEstimate(from, to) {
  const km = airDistance(from, to);
  return km < 1.7 ? footMinutes(from, to) : Math.ceil(18 + 4.5 * km);
}

function stopLength(label) {
  const numbers = [...label.matchAll(/\d+(?:[,.]\d+)?/g)].map(([value]) => Number(value.replace(",", ".")));
  if (!numbers.length) return 30;
  if (/ч/.test(label) && /мин/.test(label)) return numbers[0] * 60 + (numbers[1] ?? 0);
  return Math.round(numbers.at(-1) * (/час|ч(?=$|\s)/.test(label) ? 60 : 1));
}

function plannedDay(base, index) {
  const ids = storedWalk.edits.get(routeEditKey(index));
  if (!ids) return base;
  const originals = new Map(base.stops.map((stop, position) => [stop[0], { stop, position }]));
  const stops = [];
  let time = timeAsMinutes(base.stops[0][1]);
  let previous;
  for (const id of new Set(ids.filter((id) => Object.hasOwn(places, id)))) {
    const original = originals.get(id);
    const user = storedWalk.points.get(id);
    const duration = original ? stopLength(original.stop[2]) : user?.minutes ?? (foodPoint(place(id)) ? 35 : 25);
    const consecutive = original && previous?.original && original.position === previous.original.position + 1;
    const leg = previous ? travelEstimate(place(previous.id), place(id)) : 0;
    const transport = original && !previous && original.position === 0 ? original.stop[3] :
      consecutive ? original.stop[3] : previous ? "Около " + leg + " мин в пути. Уточните переход в навигаторе." : "Путь от Ленинградского вокзала — в блоке выше.";
    if (previous) {
      time = consecutive ? previous.start + Math.max(previous.duration, timeAsMinutes(original.stop[1]) - timeAsMinutes(previous.original.stop[1])) :
        time + leg;
    }
    stops.push([id, exportTime(time), original?.stop[2] ?? duration + " мин", transport,
      original?.stop[4] ?? place(id).opening]);
    previous = { id, start: time, original, duration };
    time += duration;
  }
  const low = base.hours.split("–")[0];
  return { ...base, stops, hours: stops.length ? low + "–" + exportTime(time) : "Свободный день",
    edited: true, endMinutes: stops.length ? time : null };
}

function changeStops(ids) {
  const base = routeById.get(state.schedule[state.day]);
  const original = base.stops.map(([id]) => id);
  const key = routeEditKey(state.day);
  if (original.join(",") === ids.join(",")) storedWalk.edits.delete(key);
  else storedWalk.edits.set(key, ids);
  saveLocal("moscow-day-edits", [...storedWalk.edits]);
  renderRoute();
  renderCommute();
  renderFood();
  updateMap(true);
}

function editStop(id, action) {
  const ids = getDay().stops.map(([placeId]) => placeId);
  const index = ids.indexOf(id);
  if (action === "add" && index === -1) ids.push(id);
  else if (action === "skip" && index >= 0) ids.splice(index, 1);
  else if (action === "up" && index > 0) [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
  else if (action === "down" && index >= 0 && index < ids.length - 1) [ids[index + 1], ids[index]] = [ids[index], ids[index + 1]];
  else return;
  state.selected = action === "skip" ? ids[Math.min(index, ids.length - 1)] ?? null : id;
  if (action === "add" && state.mapMode !== "day") setMapMode("day");
  changeStops(ids);
  announce(action === "add" ? "Место добавлено в день." : "Расписание пересчитано.");
}

function stopEditor(day, id, index) {
  return '<div class="stop-edit walk-actions">' +
    (index > 0 ? '<button type="button" data-stop-action="up" data-stop-id="' + id + '">↑ Раньше</button>' : "") +
    (index < day.stops.length - 1 ? '<button type="button" data-stop-action="down" data-stop-id="' + id + '">↓ Позже</button>' : "") +
    '<button type="button" data-stop-action="skip" data-stop-id="' + id + '">Пропустить</button>' + personalEditor(id) + '</div>';
}

function personalEditor(id) {
  return storedWalk.points.has(id) ? '<button type="button" data-edit-place="' + id + '">Изменить место</button>' : "";
}

function routeEditPanel(day) {
  const used = new Set(day.stops.map(([id]) => id));
  const original = routeById.get(day.id).stops.map(([id]) => id);
  const options = [...new Set([...original, ...day.bites, ...storedWalk.points.keys()])].filter((id) => !used.has(id));
  return '<div class="route-editor">' +
    '<div class="walk-actions"><button type="button" class="outline" data-new-place>＋ Новое место</button>' +
    (day.edited ? '<button class="outline" id="restore-route" type="button">Восстановить маршрут</button>' : "") + '</div>' +
    (options.length ? '<form id="add-known-place"><label>Добавить место в этот день <select name="place">' +
      options.map((id) => '<option value="' + id + '">' + place(id).name + '</option>').join("") +
      '</select></label><button class="outline" type="submit">Добавить</button></form>' : "") +
    (day.edited ? '<p>Время после изменений расчётное. Шаги маршрута и время готовности к вокзалу обновляются при правке.</p>' : "") +
    '</div>';
}

function moscowNow() {
  const parts = Object.fromEntries(moscowClock.formatToParts().map(({ type, value }) => [type, value]));
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday),
    mins: Number(parts.hour) * 60 + Number(parts.minute), date: moscowDate.format() };
}

function nextStop() {
  return getDay().stops.find(([id]) => !state.visited.has(id));
}

function foodOrigin() {
  const stop = nextStop();
  return storedWalk.position ?? place(stop?.[0] ?? "railTerminal");
}

function locateUser(onSuccess, status) {
  if (!navigator.geolocation) {
    status.textContent = "Геопозиция недоступна в этом браузере.";
    return;
  }
  status.textContent = "Определяем местоположение…";
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    onSuccess({ lat: coords.latitude, lng: coords.longitude });
  }, () => {
    status.textContent = "Не удалось определить геопозицию. Можно выбрать точку на карте.";
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
}

function renderWalk() {
  const next = nextStop();
  const train = commuteSummary();
  const nextPoint = next ? place(next[0]) : null;
  const origin = foodOrigin();
  const now = moscowNow();
  const day = getDay();
  const active = !dateFor(state.day) || routeDateKey() === now.date;
  const terminal = place("railTerminal");
  const last = day.stops.length ? place(day.stops.at(-1)[0]) : terminal;
  const currentTravel = storedWalk.position ? travelEstimate(origin, terminal) : null;
  const leaveNowLocation = currentTravel === null ? null : Math.max(0, train.stationTime - currentTravel);
  const nextEta = next ? (storedWalk.position ? now.mins + travelEstimate(origin, nextPoint) : (timeAsMinutes(next[1]) ?? 1440)) : null;
  const nextDone = next ? Math.max(now.mins, nextEta) + stopLength(next[2]) + travelEstimate(nextPoint, terminal) : null;
  const risk = active && (nextDone !== null && nextDone > train.stationTime || leaveNowLocation !== null && now.mins >= leaveNowLocation);
  const plannedStops = day.stops.filter(([id]) => !state.visited.has(id));
  const estimatedEnd = (day.endMinutes ?? timeAsMinutes(day.hours.split("–")[1]) ?? (day.stops.length ? 1440 : 0));
  const originalNextTime = next ? timeAsMinutes(next[1]) ?? 1440 : 0;
  const delay = next && active ? Math.max(0, (storedWalk.position ? nextEta : now.mins) - originalNextTime) : 0;
  const projectedEnd = estimatedEnd + delay;
  const over = plannedStops.length > 0 && projectedEnd > train.latestLeave;
  byId("walk-day").textContent = "День " + (state.day + 1) + " · Время московское";
  byId("walk-next").innerHTML = next ? '<p class="walk-label">Дальше по маршруту</p><h4>' + nextPoint.name +
    '</h4><p>' + next[1] + ' по плану · ' + nextPoint.address + '</p>' +
    (active && storedWalk.position ? '<p>В пути примерно ' + travelEstimate(origin, nextPoint) + ' мин.</p>' : "") +
    '<div class="walk-actions">' +
    officialLinks(storedWalk.position ? directionsLink(nextPoint, origin) : pointLink(nextPoint), "В навигатор") +
    '<button type="button" data-walk-done="' + next[0] + '">Посетили</button>' +
    '<button type="button" data-stop-action="skip" data-stop-id="' + next[0] + '">Пропустить</button></div>' :
    '<p class="walk-label">Маршрут</p><h4>Остановок больше нет</h4><p>Можно добавить ещё одно место или ехать на вокзал.</p>';
  const status = risk ? "Проверьте время: на эту остановку и дорогу до вокзала может не хватить запаса." :
    over ? "С оставшимися остановками выезд может сдвинуться. Пропустите одну или проверьте другой рейс." :
    train.validReturn ? "Выбранный рейс " + train.plan.departure + " → " + train.plan.home + " в Подсолнечную." :
    "Укажите обратную электричку, чтобы сверить время прибытия в Подсолнечную.";
  byId("walk-rail").innerHTML = '<p class="walk-label">Обратная дорога</p><h4>На вокзал к ' + formatTime(train.stationTime) +
    '</h4><p>С последней точки выезд к ' + formatTime(train.latestLeave) +
    (active && leaveNowLocation !== null ? '. От вашего места — к ' + formatTime(leaveNowLocation) : "") +
    '.</p><p class="' + (risk || over ? "walk-warning" : "") + '">' + status + '</p><div class="walk-actions">' +
    officialLinks(transitLink(storedWalk.position ?? last, terminal), "Путь к вокзалу") + '<a href="#rail">Электрички ↓</a></div>';
}

function foodInfo(entry) {
  const user = storedWalk.points.get(entry.id);
  if (user) {
    const items = user.price === null ? [] : [["Моя цена за позицию", user.price]];
    return { type: [user.kind], items };
  }
  const info = foodDetails[entry.id] ?? {};
  const cost = entry.price.match(/\d+(?:\s\d{3})?/);
  const items = info.items ?? (cost ? [["Ориентир от", Number(cost[0].replace(/\s/g, ""))]] : []);
  return { ...info, type: info.type ?? (entry.category === "groceries" ? ["store", "snack"] : ["hot"]), items };
}

function placeIsOpen(info, now) {
  const windows = info.exceptions?.[now.date] ?? info.hours;
  return windows?.some(([weekdays, from, until]) => {
    const start = timeAsMinutes(from);
    const end = until === "24:00" ? 1440 : timeAsMinutes(until);
    if (end < start && now.mins < end) return weekdays.includes((now.day + 6) % 7);
    return weekdays.includes(now.day) && now.mins >= start && (end < start || now.mins < end);
  }) ?? false;
}

function filterFood(entries) {
  const cap = Number(byId("food-cap").value) || Infinity;
  const kind = byId("food-style").value;
  const walk = Number(byId("food-walk").value) || Infinity;
  const open = byId("food-open").checked;
  const origin = foodOrigin();
  const now = moscowNow();
  byId("food-origin").innerHTML = 'Время пешком ориентировочное. Отсчёт от ' + (storedWalk.position ? 'вашей геопозиции.' :
    'точки «' + origin.name + '».') + (open ? ' Показаны точки с известным графиком по Москве, возможны изменения.' : '');
  const matches = entries.filter((entry) => {
    const info = foodInfo(entry);
    return (!kind || info.type.includes(kind)) && (walk === Infinity || footMinutes(origin, entry) <= walk) &&
      (cap === Infinity || info.items.some(([, cost]) => cost <= cap)) && (!open || placeIsOpen(info, now));
  });
  return walk !== Infinity || storedWalk.position ? matches.sort((a, b) => airDistance(origin, a) - airDistance(origin, b)) : matches;
}

function foodExtras(entry) {
  const info = foodInfo(entry);
  const cap = Number(byId("food-cap").value) || Infinity;
  const items = info.items.filter(([, cost]) => cost <= cap);
  const timing = '<p class="food-walking">≈ ' + footMinutes(foodOrigin(), entry) + ' мин пешком от ориентира</p>';
  const list = items.length ? '<ul class="meal-items">' + items.map(([label, cost]) =>
    '<li>' + label + ' · ' + priceRange(cost) + '</li>').join("") + '</ul>' : "";
  const meal = info.meal ? '<p class="meal-set"><strong>' + info.meal[0] + ' · ' + priceRange(info.meal[1]) +
    '</strong><br>' + info.meal[2] + '</p>' : "";
  return timing + list + meal;
}

function toggleWalkVisited(id) {
  state.visited.add(id);
  saveLocal("moscow-visited", [...state.visited]);
  const details = byId("stop-" + id);
  if (details) {
    details.querySelector("[data-visited]").checked = true;
    details.classList.add("visited");
  }
  renderProgress();
  renderFood();
  renderWalk();
  byId("walk-title").setAttribute("tabindex", "-1");
  byId("walk-title").focus({ preventScroll: true });
}

function openPlaceDialog(id = null) {
  const dialog = byId("place-dialog");
  const form = byId("place-form");
  storedWalk.editing = id;
  form.reset();
  byId("place-status").textContent = "";
  const point = storedWalk.points.get(id);
  byId("place-dialog-title").textContent = point ? "Изменить место" : "Новое место";
  form.elements.include.checked = !point || getDay().stops.some(([stop]) => stop === id);
  if (point) {
    for (const key of ["title", "address", "kind", "lat", "lng", "minutes", "price", "note"]) {
      form.elements[key].value = point[key] ?? "";
    }
  }
  dialog.showModal();
}

function pickMapPoint() {
  if (!map) return;
  byId("place-dialog").close();
  byId("map-pick").hidden = false;
  storedWalk.picking = true;
  mapNode.classList.add("choosing-point");
  if (state.mapMode !== "day") setMapMode("day");
  if (storedWalk.position) map.setView(coordinates(storedWalk.position), Math.max(map.getZoom(), 15));
  byId("map-pick").scrollIntoView({ block: "center" });
  mapNode.focus({ preventScroll: true });
}

function finishMapPick(point = null) {
  if (!storedWalk.picking) return;
  storedWalk.picking = false;
  mapNode.classList.remove("choosing-point");
  byId("map-pick").hidden = true;
  const form = byId("place-form");
  if (point) {
    form.elements.lat.value = point.lat.toFixed(6);
    form.elements.lng.value = point.lng.toFixed(6);
    byId("place-status").textContent = "Точка на карте выбрана.";
  }
  byId("place-dialog").showModal();
}

function savePlace(event) {
  event.preventDefault();
  const fields = new FormData(event.currentTarget);
  const title = fields.get("title").trim();
  if (!title) {
    byId("place-status").textContent = "Введите название.";
    return;
  }
  const id = storedWalk.editing ?? "own-" + (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + "-" + Math.random().toString(36).slice(2));
  const point = { id, title, address: fields.get("address").trim(), kind: fields.get("kind"),
    lat: Number(fields.get("lat")), lng: Number(fields.get("lng")), minutes: Number(fields.get("minutes")),
    price: fields.get("price") ? Number(fields.get("price")) : null, note: fields.get("note").trim() };
  storeUserPoint(point);
  saveLocal("moscow-personal-places", [...storedWalk.points.values()]);
  const ids = getDay().stops.map(([placeId]) => placeId);
  const included = ids.includes(id);
  const include = fields.has("include");
  byId("place-dialog").close();
  state.selected = include ? id : null;
  if (include && !included) ids.push(id);
  if (!include && included) ids.splice(ids.indexOf(id), 1);
  if (!include) setMapMode("personal");
  else if (state.mapMode !== "day") setMapMode("day");
  changeStops(ids);
  announce(include ? "Своё место сохранено и добавлено в день." : "Место сохранено на слое «Мои места».");
}

function addStopButton(id) {
  if (getDay().stops.some(([stop]) => stop === id)) return "";
  return '<button type="button" data-stop-action="add" data-stop-id="' + id + '">＋ В этот день</button>';
}

function setupWalk() {
  const date = readLocal("moscow-trip-date", [])[0];
  if (typeof date === "string") dateInput.value = date;
  dateInput.addEventListener("change", () => saveLocal("moscow-trip-date", [dateInput.value]));
  byId("place-form").addEventListener("submit", savePlace);
  byId("place-close").addEventListener("click", () => byId("place-dialog").close());
  byId("place-map").disabled = !map;
  byId("place-map").addEventListener("click", pickMapPoint);
  byId("map-pick-cancel").addEventListener("click", () => finishMapPick());
  if (map) map.on("click", ({ latlng }) => finishMapPick(latlng));
  byId("place-gps").addEventListener("click", () => {
    locateUser(({ lat, lng }) => {
      const form = byId("place-form");
      form.elements.lat.value = lat.toFixed(6);
      form.elements.lng.value = lng.toFixed(6);
      byId("place-status").textContent = "Координаты добавлены.";
    }, byId("place-status"));
  });
  for (const [button, status] of [["walk-locate", "walk-location"], ["food-location", "food-origin"]]) {
    byId(button).addEventListener("click", () => locateUser((position) => {
      storedWalk.position = position;
      byId("walk-location").textContent = "Геопозиция включена для этого экрана.";
      renderWalk();
      renderFood();
    }, byId(status)));
  }
  byId("walk-food").addEventListener("click", () => {
    state.foodScope = "all";
    state.foodKind = "all";
    for (const button of document.querySelectorAll("[data-food-scope], [data-food-kind]")) {
      button.setAttribute("aria-pressed", (button.dataset.foodScope ?? button.dataset.foodKind) === "all");
    }
    byId("food-walk").value = "20";
    renderFood();
  });
  byId("walk-help").addEventListener("click", () => setMapMode("services"));
  for (const id of ["food-cap", "food-style", "food-walk", "food-open"]) byId(id).addEventListener("change", renderFood);
  byId("walk-download").addEventListener("click", downloadDay);
  document.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-new-place")) openPlaceDialog();
    if (button.dataset.editPlace) openPlaceDialog(button.dataset.editPlace);
    if (button.dataset.stopAction) editStop(button.dataset.stopId, button.dataset.stopAction);
    if (button.dataset.walkDone) toggleWalkVisited(button.dataset.walkDone);
    if (button.id === "restore-route") {
      state.selected = null;
      changeStops(routeById.get(getDay().id).stops.map(([id]) => id));
      announce("Исходный маршрут восстановлен.");
    }
  });
  route.addEventListener("submit", (event) => {
    if (event.target.id !== "add-known-place") return;
    event.preventDefault();
    editStop(new FormData(event.target).get("place"), "add");
  });
  setInterval(() => {
    if (!byId("on-foot").contains(document.activeElement)) renderWalk();
    if (byId("food-open").checked && !byId("eats-grid").contains(document.activeElement)) renderFood();
  }, 60000);
}

function ticketAsLink(file) {
  const type = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" }[file.name.split(".").at(-1).toLowerCase()];
  if (!type || (file.type && file.type !== type) || file.size > 6 * 1024 * 1024) {
    return Promise.reject(Error("Приложите PDF, PNG или JPG размером до 6 МБ каждый."));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const url = reader.result;
      resolve('<li><a href="' + url + '" download="' + escapeText(file.name) + '">' + escapeText(file.name) + '</a>' +
        (type.startsWith("image/") ? '<br><img src="' + url + '" alt="' + escapeText(file.name) + '">' : "") + '</li>');
    });
    reader.addEventListener("error", () => reject(Error("Не удалось прочитать билет.")));
    reader.readAsDataURL(new Blob([file], { type }));
  });
}

async function downloadDay() {
  const button = byId("walk-download");
  const status = byId("walk-download-status");
  const index = state.day;
  const day = getDay(index);
  const train = commuteSummary(index);
  const files = [...byId("walk-tickets").files];
  if (files.length > 4) {
    status.textContent = "Можно вложить до четырёх файлов билетов.";
    return;
  }
  button.disabled = true;
  status.textContent = "Собираем файл…";
  try {
    const tickets = await Promise.all(files.map(ticketAsLink));
    const list = day.stops.map(([id, time, duration, how, note]) => {
      const stop = place(id);
      return '<li><strong>' + time + ' · ' + stop.name + '</strong> · ' + duration + '<br>' +
        stop.address + (stop.metro ? ' · метро «' + stop.metro + '»' : "") + '<br>' + how + '<br>' + note + '</li>';
    }).join("");
    const useful = serviceIds(day).map((id) => {
      const stop = place(id);
      return '<li><strong>' + stop.name + '</strong> · ' + stop.address + '<br>' + stop.opening + '</li>';
    }).join("");
    const morning = train.plan.moscow ? '<p>Прибытие на Ленинградский вокзал в ' + train.plan.moscow +
      (train.plan.outStart ? ' · отправление из Подсолнечной в ' + train.plan.outStart : "") + '.</p>' : "";
    const date = dateFor(index);
    const html = '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>Москва пешком · День ' + (index + 1) + '</title><style>body{font:16px/1.55 system-ui,sans-serif;max-width:760px;padding:18px;margin:auto;color:#21253d;background:#fffdf5}li{margin:.6rem 0}a{color:#2740a5}img{max-width:100%;max-height:75vh;object-fit:contain}p,li{overflow-wrap:anywhere}</style><main>' +
      '<h1>' + day.title + '</h1><p>День ' + (index + 1) + (date ? ' · ' + dateFormatter.format(date) : "") + ' · время московское</p>' +
      printableRail(index) + morning + '<p>На цокольном этаже вокзала есть переход к «Комсомольской». К пригородным поездам следуйте по указателям.</p>' +
      (tickets.length ? '<h2>Ваши билеты</h2><ul>' + tickets.join("") + '</ul>' : "") +
      '<h2>Остановки</h2>' + (list ? '<ol>' + list + '</ol>' : '<p>Свободный день.</p>') +
      '<h2>Полезные точки и входы</h2><ul>' + useful + '</ul></main></html>';
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "moscow-day-" + (index + 1) + (date ? "-" + date.toISOString().slice(0, 10) : "") + ".html";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    status.textContent = "Откройте сохранённый файл из загрузок, чтобы проверить план и билеты.";
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
