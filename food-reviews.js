"use strict";

categories.brandt = { label: "Макс Брандт", singular: "Из обзоров Макса Брандта", symbol: "▶", color: "#a02b53" };

Object.assign(sources, {
  birhouse: "https://www.beerbar.ru/",
  birhouseMenu: "https://www.beerbar.ru/dishes",
  tochno: "https://pinskiy.co/projects/tochno-vkusno",
  tochnoPdf: "https://pinskiy.co/uploads/tochno-vkusno-menu.pdf",
  shaverma: "https://loocl.ru/maps/moskva/restorany/shaverma-po-moskovski",
  truba: "https://tomesto.ru/moskva/places/truba",
  reput: "https://www.reputation.rest/",
  reputLunch: "https://www.restoclub.ru/msk/place/reputacija/offer/biznes-lanch"
});

const birhouseHours = "Будни 12:00–16:00 по 300 ₽, после 16:00 и в выходные по 350 ₽. Часть напитков и комбо стоят отдельно.";
Object.assign(places, {
  birTver: ["«БирХаус» на Тверской", "brandt", 55.76392, 37.60906, "Тверская, 12, стр. 7; вход с Козицкого переулка", "Чеховская / Тверская", "300–350 ₽ стандартная позиция", birhouseHours, "birhouse", false],
  birVdn: ["«БирХаус» у ВДНХ", "brandt", 55.81970, 37.63875, "Проспект Мира, 124, корп. 4", "ВДНХ", "300–350 ₽ стандартная позиция", birhouseHours, "birhouse", false],
  tochnoR: ["«Точно вкусно» в Раменках", "brandt", 55.69409, 37.49601, "Улица Раменки, вл. 3", "Раменки", "Основное меню по 350 ₽; есть исключения", "Ежедневно 11:00–23:00 по информации ресторанной группы.", "tochno", false],
  shawPokr: ["«Шаверма по-московски»", "brandt", 55.75859, 37.64357, "Покровка, 14/2, стр. 1", "Чистые пруды / Курская", "350–440 ₽ по опубликованному меню", "Точка навынос; заведение указано круглосуточным.", "shaverma", false],
  trubaK: ["TRUBA в Хамовниках", "brandt", 55.73238, 37.58650, "Улица Льва Толстого, 23, корп. 7, стр. 3", "Парк культуры", "Бизнес-ланч от 390 ₽ по карточке заведения", "Ланч указан по будням 12:00–16:00. Цены отдельных блюд из видео обновите по меню на месте.", "truba", false],
  reputS: ["«Репутация» на Соколе", "brandt", 55.80654, 37.51414, "Ленинградский проспект, 80, корп. 16", "Сокол", "Бизнес-ланч от 350 ₽ по карточке заведения", "Бизнес-ланч по будням 12:00–16:00. Вечером формат заведения меняется.", "reput", false]
});

const birhouseReview = {
  video: "Q_5AJ18-beA", time: 787, chapter: "13:07", title: "Дешёвые рестораны Москвы и Петербурга",
  original: "250 ₽ за позицию в выпуске. Сейчас сеть указывает 300 ₽ в будни с 12:00 до 16:00 и 350 ₽ в остальное время.",
  menu: sources.birhouseMenu,
  label: "Что есть в опубликованном меню сети",
  dishes: [["Форшмак на бородинских тостах", "300 / 350 ₽"], ["Суп рамен с уткой", "300 / 350 ₽"], ["Баварские колбаски с сыром и беконом", "300 / 350 ₽"], ["Картофельная вафля с форелью", "300 / 350 ₽"]]
};

const foodReviews = {
  birTver: { ...birhouseReview, note: "Удобно совместить с Пушкинской площадью или обедом в день «По следам Сбера». Привязка ролика к конкретному филиалу не подтверждена." },
  birVdn: { ...birhouseReview, note: "Филиал той же сети возле ВДНХ. Подходит для обеда снаружи выставки." },
  tochnoR: {
    video: "W8VbcNxKuU4", time: 132, chapter: "02:12", title: "Точно вкусно против Funky Food",
    original: "350 ₽ за блюдо в выпуске. В апрельском меню 2026 большинство основных блюд по той же цене.",
    menu: sources.tochnoPdf, label: "Позиции из меню ресторанной группы",
    dishes: [["Том ям", "350 ₽"], ["Борщ с говяжьей грудинкой", "350 ₽"], ["Удон с курицей и древесными грибами", "350 ₽"], ["Пицца «Маргарита»", "350 ₽"], ["Наполеон", "450 ₽"]],
    note: "Том ям и пицца — 700 ₽ до напитков. Горячий обед можно совместить с прогулкой по парку 50-летия Октября."
  },
  shawPokr: {
    video: "B6rYciO0RLU", time: 169, chapter: "02:49", title: "В поисках шаурмы · Шаверма по-московски",
    original: "«Другая классика» в главе 02:49 стоила 240 ₽. В опубликованном меню филиала на Покровке она стоит 350 ₽.",
    menu: sources.shaverma, label: "По опубликованному меню этой точки",
    dishes: [["«Другая классика»", "240 ₽ в выпуске · 350 ₽ в меню", 169], ["Азиатская", "410 ₽"], ["Суперсырная", "430 ₽"]],
    note: "Это точка сети на Покровке. Заказ навынос удобнее взять перед прогулкой по бульвару."
  },
  trubaK: {
    video: "VmDRhC43dm8", time: 1099, chapter: "18:19", title: "Обзор TRUBA · сырный суп",
    original: "В выпуске 2023 года большинство позиций стоили по 299 ₽. Наличие этих блюд и цены на них сегодня не подтверждены.",
    menu: sources.truba, label: "Позиции из глав выпуска",
    dishes: [["Парфе из сыра с салями", "299 ₽ в выпуске", 812], ["Сырный суп с шашлычком из индейки", "299 ₽ в выпуске", 1099], ["Рёбра BBQ", "299 ₽ в выпуске", 1241], ["Бефстроганов", "299 ₽ в выпуске", 1419]],
    note: "Для недорогого обеда проверьте бизнес-ланч по будням. В опубликованной карточке он заявлен от 390 ₽."
  },
  reputS: {
    video: "xYXA5zxkrgg", time: 0, chapter: "с начала", title: "Обзор «Репутации» · японская и узбекская кухни",
    original: "В обзоре меню по 300 ₽. Для поездки ориентируйтесь на текущее меню и будничный ланч.",
    menu: sources.reputLunch, label: "Цены из опубликованных предложений",
    dishes: [["Пицца 30 см по спецпредложению", "350 ₽"], ["Бизнес-ланч, по будням", "от 350 ₽"]],
    note: "Уточните, действует ли акция на пиццу и что входит в комплекс. По пути к Речному вокзалу выходите на «Соколе»."
  }
};

const closedReview = {
  video: "https://www.youtube.com/watch?v=W8VbcNxKuU4&t=985s",
  source: "https://www.restoclub.ru/msk/place/funky-food-2"
};

for (const [id, review] of Object.entries(foodReviews)) biteNotes[id] = review.note;

allRoutes.find(({ id }) => id === "center").bites.push("birTver", "shawPokr");
allRoutes.find(({ id }) => id === "space").bites.push("birVdn");
allRoutes.find(({ id }) => id === "yards").bites.push("shawPokr");
allRoutes.find(({ id }) => id === "foodwalk").bites.push("birTver");
allRoutes.find(({ id }) => id === "novodevichy").bites.push("trubaK");

function foodPoint({ category, id }) {
  if (category === "personal") return ["hot", "snack", "store"].includes(storedWalk.points.get(id)?.kind);
  return category === "food" || category === "groceries" || category === "brandt";
}

function videoLink(review, seconds = review.time) {
  return "https://www.youtube.com/watch?v=" + review.video + (seconds ? "&t=" + seconds + "s" : "");
}

function reviewMarkup(id) {
  const entry = foodReviews[id];
  if (!entry) return "";
  const items = entry.dishes.map(([dish, price, seconds]) =>
    "<li><span>" + (Number.isInteger(seconds) ? officialLinks(videoLink(entry, seconds), dish) : dish) + "</span><strong>" + price + "</strong></li>"
  ).join("");
  return '<details class="review-detail"><summary>Блюда, цены и выпуск</summary><p>' + entry.original + '</p><h4>' +
    entry.label + '</h4><ul>' + items + '</ul><div class="stop-links">' +
    officialLinks(videoLink(entry), "Выпуск · " + entry.chapter) + officialLinks(entry.menu, "Меню или предложение") +
    '</div></details>';
}
