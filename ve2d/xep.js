// node xep.js: canh.json (cảnh AI chọn) + vai.json (dàn vai) + phu-de.ass + moc.json → canh6.js (nhân vật), canh9.js (cảnh).
// Mã tự xếp vị trí; AI chỉ chọn nội dung, không đụng tới toạ độ.
const fs = require("fs");
const vocabulary = require("./kho/tu-vung.json");

const read = (file) => {
  const source = fs.readFileSync(file, "utf8");

  return JSON.parse(source);
};
const cast = read("vai.json"), scenes = read("canh.json"), episode = read("moc.json");
const PAPER = "giay", CLOSING_SECONDS = 5.2, FIRST_SHOWN = 0.15, LAST_SHOWN_BEFORE_END = 1.3, QUESTION_CHARS = 38;
const DEFAULT_QUESTION = "Theo bạn thì sao?";
const DIMMED = new Set(["xw_giam"]);
const ALREADY_NIGHT = new Set(["xw_pho", "xw_hem", "xw_bot", "xw_tau", "xw_phonam", "xw_giam", "xw_gara", "xw_quan"]);
const BATHROOMS = new Set(["xw_tam", "xw_tamhop"]);
const RAISED_POSES = ["mo", "chi", "do", "cam"];
const WIDE_PROPS = { nha: 0.48, xelua: 0.72, ban_do: 0.95 };

const json = JSON.stringify;
const round = (value) => {
  const fixed = value.toFixed(2);
  const rounded = +fixed;

  return rounded;
};
// Chữ lên hình qua innerHTML: bỏ hẳn ký tự đánh dấu, vì chữ hiện dần từng ký tự sẽ cắt đôi thực thể &amp;.
const plain = (text) => {
  const spelled = text.replace(/&/g, "và");
  const stripped = spelled.replace(/[<>"'`\\]/g, "");
  const clean = stripped.trim();

  return clean;
};
const addPart = (total, part) => {
  const sum = total * 60 + +part;

  return sum;
};
const seconds = (stamp) => {
  const parts = stamp.split(":");
  const total = parts.reduce(addPart, 0);

  return total;
};
const readCaption = (line) => {
  const parts = line.split(",");
  const start = seconds(parts[1]);
  const end = seconds(parts[2]);
  const joined = parts.slice(9).join(",");
  const text = joined.trim();

  return { start, end, text };
};
const script = fs.readFileSync("phu-de.ass", "utf8");
const scriptLines = script.split(/\r?\n/);
const dialogue = scriptLines.filter((line) => /^Dialogue.*,C,/.test(line));
const captions = dialogue.map(readCaption);

const heightOf = (who) => {
  const height = cast[who].ve.s ?? 0;

  return height;
};
const nameOf = (who) => {
  const [first] = cast[who].ta.split(/[,:(]/);
  const name = plain(first);

  return name;
};

/** Phần chung của mọi nhân vật trong cảnh: ai, cảm xúc, có nói không, dáng tay. */
function personOptions(person, extra) {
  const height = heightOf(person.ai);
  const sizing = height ? { s: height } : {};
  const emo = person.cam || "thuong";
  const n = person.noi ? 1 : 0;
  const options = { who: person.ai, ...sizing, ...extra, emo, n };
  const pose = vocabulary.dang[person.dang];
  const hidesHands = person.ngoi && person.dang === "tay_sau_lung";
  const keepsDefault = !pose || hidesHands;

  if (keepsDefault) {
    return options;
  }

  const isRaised = RAISED_POSES.includes(pose);
  const posed = isRaised ? { ...options, pose: "xuoi", pose2: pose } : { ...options, pose };

  return posed;
}

/** Giữ mỗi người ở đúng một bên suốt thời gian còn ở một nơi, để hai người nói chuyện không đổi chỗ. */
const seating = { place: "", order: [] };
function seated(people, place) {
  const isNewPlace = place !== PAPER && place !== seating.place;

  if (isNewPlace) {
    Object.assign(seating, { place, order: [] });
  }

  if (people.length < 2) {
    return people;
  }

  const rank = ({ ai }) => {
    const isSeated = seating.order.includes(ai);
    const position = isSeated ? seating.order.indexOf(ai) : Infinity;

    return position;
  };
  const byRank = (left, right) => {
    const difference = rank(left) === rank(right) ? 0 : rank(left) - rank(right);

    return difference;
  };
  const ordered = [...people].sort(byRank);

  if (place !== PAPER) {
    const names = ordered.map(({ ai }) => ai);
    const newcomers = names.filter((ai) => !seating.order.includes(ai));
    seating.order.push(...newcomers);
  }

  return ordered;
}

function positions(count, { framed, hasProps, soloWithCards, place }) {
  const alone = place === "xw_tam" ? 420 : 960;

  if (framed) {
    const single = place === "xw_tam" ? 420 : 700;
    const spots = count === 1 ? [single] : [420, 1000];

    return spots;
  }

  if (hasProps) {
    const besideProps = [[], [430], [300, 650], [230, 520, 810]];

    return besideProps[count];
  }

  const soloSpot = soloWithCards ? 620 : alone;
  const open = [[], [soloSpot], [640, 1280], [380, 960, 1540]];

  return open[count];
}

function personCall(person, index, { xs, scale, onPaper, start, scene }) {
  const x = xs[index];
  const sum = xs.reduce((total, value) => total + value, 0);
  const middle = sum / xs.length;
  const isOnlyOne = xs.length === 1;
  const rightEdge = middle + 1;
  const lastIndex = xs.length - 1;
  const isOnLeft = x < rightEdge && index < lastIndex;
  const facesRight = isOnlyOne || isOnLeft;
  const facing = facesRight ? 1 : -1;
  const options = personOptions(person, { fx: facing });
  const height = heightOf(person.ai);
  const tall = height ? height / 1.35 : 1;
  const who = json(person.ai);
  const isSitting = person.ngoi && !person.di;

  if (isSitting) {
    const size = round(1.18 * tall);
    const body = json({ ...options, s: size });

    return `NG(${who},${x},${body})`;
  }

  const feet = onPaper ? 900 : 965;
  const size = scale * tall;
  const rounded = round(size);
  Object.assign(options, { y: feet, s: rounded });

  if (person.di === "vao") {
    const entry = x < 960 ? -160 : 2080;
    const body = json({ ...options, di: 1.1, toi: x });

    return `N(${who},${entry},${body})`;
  }

  if (person.di === "ra") {
    const leftward = x < 960;
    const spare = captions[scene.den].end - start - 1.5;
    const longest = Math.max(0.4, spare);
    const leaveAt = round(longest);
    const turned = leftward ? -1 : 1;
    const exit = leftward ? -200 : 2120;
    const body = json({ ...options, fx: turned, di: 1.3, d0: leaveAt, toi: exit });

    return `N(${who},${x},${body})`;
  }

  const delay = 0.05 + index * 0.15;
  const appearsAt = round(delay);
  const staged = onPaper ? { ...options, at: appearsAt } : options;
  const body = json(staged);

  return `N(${who},${x},${body})`;
}

/** Thẻ chữ xếp dọc, cỡ chữ tự nhỏ lại cho vừa bề ngang. */
function cardCalls(cards, { x, top, step, width, shownAt }) {
  const cardCall = (card, index) => {
    const text = plain(card.chu);
    const room = width - 56;
    const perPoint = text.length * 0.43;
    const fitted = Math.floor(room / perPoint);
    const size = Math.min(66, fitted);
    const label = json(text);
    const y = top + index * step;
    const at = shownAt(card.dong);
    const isRed = card.do ? 1 : 0;

    return `K(${label},${x},${y},${at},${size},${isRed})`;
  };
  const calls = cards.map(cardCall);

  return calls;
}

const labelArgument = (prop, prefix) => {
  if (!prop.ghi) {
    return "";
  }

  const label = plain(prop.ghi);
  const quoted = json(label);

  return `,${prefix}()=>${quoted}`;
};

function framedPropCall(prop, hasPeople, shownAt) {
  const frame = hasPeople ? [1560, 400, 190] : [960, 470, 260];
  const [x, y, radius] = frame;
  const art = json(vocabulary.doVat[prop.ten].ma);
  const at = shownAt(prop.dong);
  const label = labelArgument(prop, "");

  return `KHUNG(${art},${x},${y},${radius},${at}${label})`;
}

function paperPropCalls(props, people, shownAt) {
  const besidePeople = people === 1 ? 820 : 1000;
  const left = people === 0 ? 200 : besidePeople;
  const slot = (1800 - left) / props.length;
  const propCall = (prop, index) => {
    const fit = (slot * 0.86) / 400;
    const capped = Math.min(2, fit);
    const widening = WIDE_PROPS[prop.ten] || 1;
    const scale = round(capped * widening);
    const art = json(vocabulary.doVat[prop.ten].ma);
    const centre = left + slot * (index + 0.5);
    const x = Math.round(centre);
    const at = shownAt(prop.dong);
    const label = labelArgument(prop, "0,");

    return `D(${art},${x},600,${scale},${at}${label})`;
  };
  const calls = props.map(propCall);

  return calls;
}

function cardLayout({ onPaper, soloWithCards, framed, hasProps, people, cards }) {
  if (soloWithCards) {
    const soloTop = cards > 1 ? 440 : 510;

    return { x: 1300, top: soloTop, step: 160, width: 1000 };
  }

  const isStacked = onPaper && people && cards > 1;

  if (isStacked) {
    return { x: 960, top: 72, step: 96, width: 1100 };
  }

  const isFooter = framed && !people;

  if (isFooter) {
    return { x: 960, top: 860, step: 110, width: 1500 };
  }

  const isTextOnly = onPaper && !hasProps && !people;
  const top = isTextOnly ? 460 : 105;
  const step = isTextOnly ? 170 : 118;

  return { x: 960, top, step, width: 1500 };
}

function boardCall(scene, start) {
  const { tieuDe: title, cot: columns, hang: rows } = scene.bang;
  const timedRow = ({ chu, dong }) => {
    const label = plain(chu);
    const at = round(captions[dong].start);

    return [label, at];
  };
  const timedRows = rows.map(timedRow);
  const lead = scene.nv[0];
  const leadOptions = lead ? personOptions(lead, {}) : null;
  const person = json(leadOptions);
  const at = round(start);
  const cleanTitle = plain(title);
  const heading = json(cleanTitle);
  const body = json(timedRows);

  if (columns.length === 0) {
    return `DANH_SACH(${at},${heading},${body},${person});`;
  }

  const headOf = (who) => {
    const name = nameOf(who);

    return [who, name];
  };
  const heads = columns.map(headOf);
  const headList = json(heads);

  return `BANG(${at},${heading},${headList},${body},${person});`;
}

function closeUpCall(scene, { start, place, shownAt }) {
  const [person] = scene.nv;
  const side = scene.tu % 2 ? -1 : 1;
  const options = personOptions(person, { ben: side });
  delete options.s;
  const x = side < 0 ? 1360 : 560;
  const cards = cardCalls(scene.the, { x, top: 400, step: 150, width: 820, shownAt });
  const opening = round(start);
  const placeName = json(place);
  const who = json(person.ai);
  const look = json(options);
  const closeUpArguments = [opening, placeName, who, look, ...cards].join(",");

  return `CC(${closeUpArguments});`;
}

function sceneCall(scene) {
  const { start } = captions[scene.tu];
  const nextStart = captions[scene.den + 1]?.start;
  const until = nextStart ?? captions[scene.den].end;
  const length = until - start;

  if (scene.bang) {
    return boardCall(scene, start);
  }

  const place = vocabulary.nen[scene.nen].ma;
  const onPaper = place === PAPER;
  const shownAt = (line) => {
    const wanted = captions[line].start - start + FIRST_SHOWN;
    const latest = length - LAST_SHOWN_BEFORE_END;
    const capped = Math.min(wanted, latest);
    const bounded = Math.max(FIRST_SHOWN, capped);
    const moment = round(bounded);

    return moment;
  };

  if (scene.can) {
    return closeUpCall(scene, { start, place, shownAt });
  }

  // Nền phòng tắm đã vẽ sẵn bồn và vệt nước.
  const isBathroom = BATHROOMS.has(place);
  const props = isBathroom ? scene.do.filter(({ ten }) => !/^(bon_tam|vet_nuoc)/.test(ten)) : scene.do;
  const people = seated(scene.nv, place);
  const hasProps = props.length > 0;
  const framed = hasProps && !onPaper;
  const soloWithCards = onPaper && people.length === 1 && !hasProps && scene.the.length > 0;
  const xs = positions(people.length, { framed, hasProps, soloWithCards, place });
  const crowded = people.length > 1 && onPaper;
  const isCramped = crowded && hasProps;
  const isWordy = crowded && scene.the.length > 1;
  const openScale = people.length < 3 ? 1.42 : 1.25;
  const uncrampedScale = isWordy ? 1.2 : openScale;
  const scale = isCramped ? 1.05 : uncrampedScale;
  const layout = cardLayout({ onPaper, soloWithCards, framed, hasProps, people: people.length, cards: scene.the.length });
  const dimming = DIMMED.has(place) ? ["()=>toi(.12)"] : [];
  const personPart = (person, index) => {
    const call = personCall(person, index, { xs, scale, onPaper, start, scene });

    return call;
  };
  const personParts = people.map(personPart);
  const hasPeople = people.length > 0;
  const propParts = framed ? [framedPropCall(props[0], hasPeople, shownAt)] : paperPropCalls(props, people.length, shownAt);
  const cardParts = cardCalls(scene.the, { ...layout, shownAt });
  const parts = [...dimming, ...personParts, ...propParts, ...cardParts];
  const isNight = scene.dem && !onPaper && !ALREADY_NIGHT.has(place);
  const night = isNight ? "*" : "";
  const opening = round(start);
  const backdrop = json(place + night);
  const list = [opening, backdrop, ...parts].join(",");

  return `S(${list});`;
}

function pauseCall({ a: start, dung: length }) {
  const earlier = captions.filter((caption) => caption.start < start);
  const asked = earlier.at(-1)?.text ?? "";
  const isShortQuestion = asked.endsWith("?") && asked.length <= QUESTION_CHARS;
  const question = isShortQuestion ? plain(asked) : DEFAULT_QUESTION;
  const quoted = json(question);

  return `HOI_KHAN_GIA(${start},${length},${quoted});`;
}

const roles = Object.entries(cast);
const rolePairs = roles.map(([who, { ve }]) => [who, ve]);
const looks = Object.fromEntries(rolePairs);
const lookTable = json(looks);
fs.writeFileSync("canh6.js", `const VAI=${lookTable};for(const k in VAI)WHO[k]=o=>WHO.ng({...VAI[k],...o});\n`);
const sceneCalls = scenes.map(sceneCall);
const pauses = episode.moc.filter(({ dung }) => dung);
const pauseCalls = pauses.map(pauseCall);
const closingAt = round(episode.het - CLOSING_SECONDS);
const calls = [...sceneCalls, ...pauseCalls, `KET(${closingAt});`];
const body = calls.join("\n");
fs.writeFileSync("canh9.js", `HET=${episode.het};C.length=0;\n${body}\nC.sort((p,q)=>p[0]-q[0]);C[0][0]=0;\n`); // Lời vào sau vài khung hình: cảnh đầu phải có từ giây 0.
console.log(`${scenes.length} cảnh, ${captions.length} dòng phụ đề`);
