"use strict";

const railway = {
  cutoff: 23 * 60,
  defaultStationTarget: "20:30",
  stationBuffer: 20,
  sampleDate: "2026-12-27",
  normalFare: 295,
  timetable: "https://www.tutu.ru/rasp.php",
  morning: [
    ["6705", "07:17", "08:45", "пригородная"],
    ["7923", "07:49", "08:45", "экспресс"],
    ["6403", "08:55", "10:28", "Комфорт"]
  ],
  evening: [
    ["6416", "19:47", "21:16", "Комфорт"],
    ["6522", "20:57", "22:20", "Комфорт"],
    ["7948", "21:02", "21:50", "экспресс"],
    ["6616", "21:07", "22:30", "Комфорт"]
  ]
};

function readCommuteState() {
  try {
    const entries = JSON.parse(localStorage.getItem("moscow-commute") ?? "{}");
    return entries && typeof entries === "object" && !Array.isArray(entries) ? entries : {};
  } catch {
    return {};
  }
}
const savedTrains = readCommuteState();

function routeDateKey(routeIndex = state.day) {
  return dateFor(routeIndex)?.toISOString().slice(0, 10) ?? "day-" + (routeIndex + 1);
}

function timetableLink(direction, dateKey) {
  const fields = direction === "to" ? { st1: "81310", st2: "79310" } : { st1: "79310", st2: "81310" };
  if (/^\d{4}-\d\d-\d\d$/.test(dateKey)) fields.date = dateKey;
  return railway.timetable + "?" + new URLSearchParams(fields);
}

function timeAsMinutes(time) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time ?? "")) return null;
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatTime(mins) {
  return String(Math.floor(mins / 60)).padStart(2, "0") + ":" + String(mins % 60).padStart(2, "0");
}

function railDurations(day) {
  const original = commuteEstimates[day.id];
  if (!day.stops.length) return [0, 0];
  if (!day.edited) return original;
  const template = routeById.get(day.id).stops;
  const terminal = place("railTerminal");
  const first = day.stops[0][0];
  const last = day.stops.at(-1)[0];
  return [first === template[0][0] ? original[0] : travelEstimate(terminal, place(first)),
    last === template.at(-1)[0] ? original[1] : travelEstimate(place(last), terminal)];

}

function commuteSummary(index = state.day) {
  const day = getDay(index);
  const [outbound, inbound] = railDurations(day);
  const plan = savedTrains[routeDateKey(index)] ?? {};
  const cityArrival = timeAsMinutes(plan.moscow);
  const trainDeparture = timeAsMinutes(plan.departure);
  const homeArrival = timeAsMinutes(plan.home);
  const firstStop = timeAsMinutes(day.stops[0]?.[1]);
  const recommendedMorning = firstStop === null ? null : Math.max(0, firstStop - outbound);
  const plannedFinish = day.endMinutes ?? timeAsMinutes(day.hours.split("–")[1]);
  const stationTime = trainDeparture === null ?
    timeAsMinutes(railway.defaultStationTarget) : Math.max(0, trainDeparture - railway.stationBuffer);
  const latestLeave = Math.max(0, stationTime - inbound);
  const validReturn = trainDeparture !== null && homeArrival !== null && homeArrival > trainDeparture && homeArrival < railway.cutoff;
  const warnings = [];
  if (recommendedMorning !== null && cityArrival !== null && cityArrival > recommendedMorning) {
    warnings.push("С таким прибытием начните прогулку примерно в " + formatTime(Math.min(1439, cityArrival + outbound)) + " или пропустите первую остановку.");
  }
  if (homeArrival !== null && homeArrival >= railway.cutoff) {
    warnings.push("Этот поезд прибывает в " + plan.home + ". Для прибытия до 23:00 выберите более ранний рейс.");
  } else if (trainDeparture !== null && homeArrival !== null && homeArrival <= trainDeparture) {
    warnings.push("Проверьте время: прибытие должно быть позже отправления в тот же день.");
  }
  if (trainDeparture !== null && plannedFinish !== null && plannedFinish > latestLeave) {
    warnings.push("Сократите прогулку: от последней точки нужно выехать не позднее " + formatTime(latestLeave) + ".");
  }
  const deadline = plan.departure && validReturn ?
    "По введённому расписанию прибытие " + plan.home + ", запас до 23:00 — " + (railway.cutoff - homeArrival) + " мин." :
    "Проверьте обратный рейс на свою дату. Строгое условие — прибытие в Подсолнечную раньше 23:00.";
  return { plan, stationTime, outbound, inbound, recommendedMorning, latestLeave, warnings, deadline, validReturn };
}

function renderCommute() {
  const id = routeDateKey();
  const train = commuteSummary();
  const date = dateFor(state.day);
  byId("commute-day").textContent = "День " + (state.day + 1) + (date ? " · " + dateFormatter.format(date) : "");
  byId("train-to").href = timetableLink("to", id);
  byId("train-back").href = timetableLink("back", id);
  byId("train-latest").textContent = formatTime(train.latestLeave);
  byId("train-vokzal").textContent = formatTime(train.stationTime);
  byId("train-status").textContent = [...train.warnings, train.deadline].join(" ");
  byId("train-status").classList.toggle("rail-alert", Boolean(train.warnings.length));
  byId("train-status").classList.toggle("rail-ok", train.validReturn && !train.warnings.length);
  for (const input of byId("train-times").querySelectorAll("[data-train-time]")) {
    if (document.activeElement !== input) input.value = train.plan[input.dataset.trainTime] ?? "";
  }
  const terminal = place("railTerminal");
  const day = getDay();
  const first = day.stops.length ? place(day.stops[0][0]) : null;
  const last = day.stops.length ? place(day.stops.at(-1)[0]) : null;
  byId("rail-first").innerHTML = first ? '<strong>Старт · Ленинградский вокзал</strong><p>Планируйте прибытие в Москву к ' +
    formatTime(train.recommendedMorning) + ' или раньше. До первой точки заложите около ' + train.outbound +
    ' мин.</p>' + officialLinks(transitLink(terminal, first), "От вокзала к первой остановке") :
    '<strong>Старт · Ленинградский вокзал</strong><p>Добавьте остановку, чтобы увидеть время в пути.</p>';
  byId("rail-last").innerHTML = last ? '<strong>Финиш · возвращение на Ленинградский</strong><p>От последней точки до вокзала около ' +
    train.inbound + ' мин. Цель — быть на вокзале к ' + formatTime(train.stationTime) + '.</p>' +
    officialLinks(transitLink(last, terminal), "От последней остановки к вокзалу") :
    '<strong>Финиш · Ленинградский вокзал к ' + formatTime(train.stationTime) + '</strong>';
  renderRailPicker();
  renderWalk();
}

function transitLink(from, to) {
  return moto + new URLSearchParams({ rtext: coordinates(from).join(",") + "~" + coordinates(to).join(","), rtt: "mt" });
}

function railBudget() {
  const readFare = (id) => {
    const input = byId(id);
    return input.validity.valid && input.value !== "" ? Number(input.value) : railway.normalFare;
  };
  return (readFare("fare-out") + readFare("fare-back")) * state.length;
}

function setupCommute() {
  const scheduleExample = (entries, to) => entries.map(([number, start, end, type]) =>
    '<li><span><strong>' + start + ' → ' + end + '</strong> <small>№' + number + ' · ' + type +
    '</small></span>' + officialLinks(timetableLink(to ? "to" : "back", railway.sampleDate), "Расписание на эту дату") + '</li>'
  ).join("");
  byId("train-samples-out").innerHTML = scheduleExample(railway.morning, true);
  byId("train-samples-back").innerHTML = scheduleExample(railway.evening, false);
  byId("train-times").addEventListener("input", (event) => {
    const { trainTime: field } = event.target.dataset;
    if (!field) return;
    const key = routeDateKey();
    const value = event.target.value;
    const current = { ...savedTrains[key] };
    if (timeAsMinutes(value) === null) delete current[field];
    else current[field] = value;
    if (field === "moscow") delete current.outStart;
    savedTrains[key] = current;
    saveLocal("moscow-commute", savedTrains);
    renderCommute();
  });
  byId("train-times").addEventListener("submit", (event) => event.preventDefault());
  for (const id of ["fare-out", "fare-back"]) byId(id).addEventListener("input", renderBudget);
}

function printableRail(index) {
  const train = commuteSummary(index);
  const returnText = train.validReturn ? "Выбранный обратный поезд " + train.plan.departure + " → " + train.plan.home + " в Подсолнечную." :
    "Подберите обратную электричку с прибытием в Подсолнечную до 23:00.";
  const travel = train.recommendedMorning === null ? 'Обратно на вокзал к ' + formatTime(train.stationTime) + '. ' :
    'Прибытие в Москву к ' + formatTime(train.recommendedMorning) + ', выезд с последней точки не позже ' +
    formatTime(train.latestLeave) + '. ';
  return '<p><strong>Электричка.</strong> Ленинградский вокзал, Комсомольская площадь, 3. ' + travel + returnText + '</p>';
}
