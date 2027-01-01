// node bia.js <chu.json>: vẽ thumbnail.jpg 1280x720 — tên truyện thật to, một người đối mặt mối đe doạ dưới trăng, một nhãn đỏ.
const { chromium } = require(process.env.PW || "C:/Users/admin/ma-ton-studio/node_modules/playwright-core");
const fs = require("fs");
const vocabulary = require("./kho/tu-vung.json");

const coverFile = fs.readFileSync(process.argv[2], "utf8");
const { bia: cover } = JSON.parse(coverFile);
const base64 = (file) => {
  const encoded = fs.readFileSync(file, "base64");

  return encoded;
};
const plain = (text) => {
  const spelled = text.replace(/&/g, "và");
  const stripped = spelled.replace(/[<>"'`\\]/g, "");
  const trimmed = stripped.replace(/\s+/g, " ").trim();
  const upper = trimmed.toUpperCase();

  return upper;
};
const font = base64("Anton-Regular.ttf");
const backdrop = base64(`bg-${vocabulary.nen[cover.nen].ma}.png`);
const page = `<style>@font-face{font-family:AN;src:url(data:font/ttf;base64,${font})}
body{margin:0;overflow:hidden;background:#0b1a30}img,svg{position:absolute;left:0;top:0;width:1920px;height:1080px}
.v{filter:drop-shadow(8px 0 0 #fff) drop-shadow(-8px 0 0 #fff) drop-shadow(0 -8px 0 #fff)}
.b{filter:brightness(0) drop-shadow(0 0 5px #9fd6e0)}
.d{filter:drop-shadow(8px 0 0 #fff) drop-shadow(-8px 0 0 #fff) drop-shadow(0 8px 0 #fff) drop-shadow(0 -8px 0 #fff)}</style>
<img src="data:image/png;base64,${backdrop}" style="filter:blur(5px) brightness(.5) saturate(.8)">
<svg id="s" viewBox="0 0 1920 1080"></svg><span style="font-family:AN;opacity:0">Ế</span>`;

/** Chạy trong trang: các hàm vẽ nhân vật và đồ vật đã nạp sẵn. */
function draw({ lead, accent, label, hero, threat }) {
  const CHAR = 0.46, TITLE_WIDTH = 1780, TITLE_MAX = 246, LABEL_SIZE = 82;
  const poses = { so: "om", buon: "om", nghi: "cam" };
  // Mũ thường che nét mặt ở cỡ điện thoại; mũ cảnh sát, tóc giả quan tòa thì giữ để nhận ra nghề.
  const SHADING_HATS = new Set(["phot", "qua_dua", "luoi_trai"]);
  const TEARS = [[162, 805], [-60, 815]];
  const EYES = [[1318, 1], [1482, -1]];
  const scene = `<defs><radialGradient id="m"><stop offset=".55" stop-color="#eaf6dc"/><stop offset=".6" stop-color="#cfeed0" stop-opacity=".5"/><stop offset="1" stop-color="#cfeed0" stop-opacity="0"/></radialGradient>
    <radialGradient id="x"><stop stop-color="#ff3b1f" stop-opacity=".9"/><stop offset="1" stop-color="#ff3b1f" stop-opacity="0"/></radialGradient>
    <linearGradient id="t" x2="0" y2="1"><stop stop-color="#040a14" stop-opacity=".95"/><stop offset=".3" stop-color="#040a14" stop-opacity=".5"/><stop offset=".42" stop-color="#040a14" stop-opacity="0"/></linearGradient></defs>
    <rect width="1920" height="1080" fill="#12355c" opacity=".55"/><circle cx="1400" cy="640" r="640" fill="url(#m)"/>`;
  const tear = ([offset, y]) => {
    const x = 475 + offset;

    return `<path d="M${x},${y} q-51,81 0,114 q51,-33 0,-114Z" fill="#6fc3ee" stroke="#112233" stroke-width="7"/>`;
  };
  const person = ({ ai, cam }) => {
    const pose = poses[cam] || "xuoi";
    const isShaded = SHADING_HATS.has(VAI[ai]?.mu);
    const hat = isShaded ? { mu: "" } : {};
    const figure = ch({ who: ai, x: 475, y: 1545, s: 2.85, t: 1, fx: 1, emo: cam, pose, k: 1, look: [3, 0], im: 1, ...hat });
    const tears = cam === "buon" ? TEARS.map(tear).join("") : "";

    return `<g class="v">${figure}</g>${tears}`;
  };
  const eye = ([x, side]) => {
    const glow = `<circle cx="${x}" cy="690" r="110" fill="url(#x)"/>`;
    const slit = `<path d="M${x - 46 * side},664 L${x + 44 * side},700 Q${x + 8 * side},728 ${x - 32 * side},708Z" fill="#ffe9a8"/>`;

    return glow + slit;
  };
  const shadow = (who) => {
    const figure = ch({ who, x: 1400, y: 1545, s: 2.85, t: 1, fx: -1, emo: "thuong", pose: "xuoi", k: 1, look: [0, 0], im: 1 });
    const eyes = EYES.map(eye).join("");

    return `<g class="b">${figure}</g>${eyes}`;
  };
  const thing = (art) => {
    const picture = DV[art]();

    return `<g class="d"><g id="v">${picture}</g></g>`;
  };
  /** Đồ vật trong kho to nhỏ khác nhau: thu phóng cho vừa vầng trăng, không tràn mép, không chạm người. */
  const fitThing = () => {
    const BOX = { x: 1400, y: 680, width: 800, height: 620 };
    const art = document.getElementById("v");
    const { x, y, width, height } = art.getBBox();
    const scale = Math.min(BOX.width / width, BOX.height / height);
    const left = BOX.x - (x + width / 2) * scale;
    const top = BOX.y - (y + height / 2) * scale;
    art.setAttribute("transform", `translate(${left} ${top}) scale(${scale})`);
  };
  const menace = threat.art ? thing(threat.art) : shadow(threat.who);
  const headline = `${lead}${accent}`;
  const fitted = TITLE_WIDTH / (headline.length * CHAR);
  const size = Math.min(TITLE_MAX, fitted);
  const titleY = 116 + size * 0.71;
  const titleShade = '<rect width="1920" height="1080" fill="url(#t)"/>';
  const banner = `<text x="960" y="${titleY}" font-family="AN" font-size="${size}" stroke="#05070b" stroke-width="40" stroke-linejoin="round" paint-order="stroke" text-anchor="middle" xml:space="preserve"><tspan fill="#fff">${lead}</tspan><tspan fill="#ffe21a">${accent}</tspan></text>`;
  const labelWidth = label.length * CHAR * LABEL_SIZE + 70;
  const labelMiddle = 56 + labelWidth / 2;
  const tag = `<rect x="56" y="932" width="${labelWidth}" height="126" fill="#d0181b" stroke="#fff" stroke-width="8"/>`
    + `<text x="${labelMiddle}" y="1033" font-family="AN" font-size="${LABEL_SIZE}" fill="#fff" text-anchor="middle">${label}</text>`;
  const figures = menace + titleShade + person(hero);
  document.getElementById("s").innerHTML = scene + figures + banner + tag;
  if (threat.art) {
    fitThing();
  }
}

(async () => {
  const executablePath = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({ executablePath });
  const tab = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 / 3 });
  let errors = 0;
  tab.on("pageerror", (error) => {
    errors += 1;
    console.log("LỖI", error.message);
  });
  await tab.setContent(page);
  await tab.addScriptTag({ content: "const ENV=[0]" });
  for (const file of ["nhanvat.js", "nen.js", "dovat.js", "nen2.js", "canh.js", "canh4.js", "canh5.js", "canh6.js"]) {
    const source = fs.readFileSync(file, "utf8");
    await tab.addScriptTag({ content: source });
  }
  await tab.evaluate(() => document.fonts.ready);
  const headline = plain(cover.chu);
  const accent = plain(cover.chuVang);
  const lead = headline.slice(0, headline.length - accent.length);
  const label = plain(cover.nhan);
  const { kieu, ma } = cover.deDoa;
  const threat = kieu === "do_vat" ? { art: vocabulary.doVat[ma].ma } : { who: ma };
  await tab.evaluate(draw, { lead, accent, label, hero: cover.nguoi, threat });
  await tab.screenshot({ path: "thumbnail.jpg", type: "jpeg", quality: 92 });
  await browser.close();
  const exitCode = errors ? 1 : 0;
  process.exit(exitCode);
})();
