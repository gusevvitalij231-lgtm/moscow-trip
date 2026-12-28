"use strict";

function railOptions(index = state.day) {
  const date = routeDateKey(index);
  if (date === railway.sampleDate) {
    return { out: railway.morning.map(([number, start, end, kind]) => [start, end, number, kind]),
      back: railway.evening.map(([number, start, end, kind]) => [start, end, number, kind]) };
  }
  return publishedRail.dates[date] ?? {};
}

function renderRailPicker() {
  const options = railOptions();
  const key = routeDateKey();
  const date = dateFor(state.day);
  const saved = savedTrains[key] ?? {};
  const planner = commuteSummary();
  const live = officialLinks(timetableLink("back", key), "Свежие данные на Туту");
  const status = !date ? "Укажите дату начала поездки выше, чтобы увидеть рейсы для этого дня." :
    options.out || options.back ? "Прямые утренние и вечерние рейсы по данным «Туту» на " + dateFormatter.format(date) +
      ". Сверено " + (key === railway.sampleDate ? "27.12.2026" : publishedRail.checked.split("-").reverse().join(".")) + ". Перед поездкой проверьте изменения. " + live :
    "Для этой даты откройте актуальное расписание по ссылкам выше и добавьте два времени рейса. " + live;
  byId("rail-picker-status").innerHTML = status;
  for (const [direction, id] of [["out", "rail-pick-out"], ["back", "rail-pick-back"]]) {
    const select = byId(id);
    const rows = options[direction] ?? [];
    let selected = "";
    select.replaceChildren(new Option(rows.length ? "Выберите рейс" : "Рейсы на сайте расписания", ""));
    select.firstChild.disabled = true;
    for (const [index, [departure, arrival, number, kind]] of rows.entries()) {
      const good = direction === "out" ? planner.recommendedMorning === null || timeAsMinutes(arrival) <= planner.recommendedMorning :
        timeAsMinutes(departure) - railway.stationBuffer - planner.inbound >= (getDay().endMinutes ?? timeAsMinutes(getDay().hours.split("–")[1]) ?? 0);
      const item = new Option(departure + " → " + arrival + " · №" + number + " " + kind + (good ? "" : " · сократить день"), String(index));
      select.add(item);
      if (direction === "out" && saved.moscow === arrival && saved.outStart === departure ||
          direction === "back" && saved.departure === departure && saved.home === arrival) selected = item.value;
    }
    select.disabled = !rows.length;
    select.value = selected;
  }
}

function chooseTrain(direction, departure, arrival) {
  const key = routeDateKey();
  const start = timeAsMinutes(departure);
  const end = timeAsMinutes(arrival);
  if (start === null || end === null || end <= start) return "Введите отправление и прибытие в один день, например 21:07 → 22:30.";
  if (direction === "back" && end >= railway.cutoff) return "Выберите рейс с прибытием в Подсолнечную раньше 23:00.";
  const plan = savedTrains[key] ?? {};
  if (direction === "out") Object.assign(plan, { moscow: arrival, outStart: departure });
  else Object.assign(plan, { departure, home: arrival });
  savedTrains[key] = plan;
  saveLocal("moscow-commute", savedTrains);
  renderCommute();
  return "";
}

function setupRailPicker() {
  for (const [direction, id] of [["out", "rail-pick-out"], ["back", "rail-pick-back"]]) {
    byId(id).addEventListener("change", (event) => {
      const selection = railOptions()[direction]?.[Number(event.target.value)];
      if (!selection) return;
      const error = chooseTrain(direction, ...selection);
      byId("rail-paste-status").textContent = error || "Рейс сохранён для выбранного дня.";
    });
  }
  byId("rail-paste-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const times = byId("rail-paste-time").value.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g) ?? [];
    const error = times.length === 2 ?
      chooseTrain(byId("rail-paste-direction").value, ...times.map((value) => value.padStart(5, "0"))) :
      "Вставьте только два времени с расписания: отправление и прибытие.";
    byId("rail-paste-status").textContent = error || "Рейс сохранён для выбранного дня.";
    if (!error) byId("rail-paste-time").value = "";
  });
}
