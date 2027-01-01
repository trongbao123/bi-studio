// node bia.js <chu.json>: vẽ thumbnail.jpg 1280x720 — hai người đối mặt, một dòng chữ lớn, mỗi bên một nhãn.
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
  const trimmed = stripped.trim();
  const upper = trimmed.toUpperCase();

  return upper;
};
const backdrop = ({ nen }) => {
  const image = base64(`bg-${vocabulary.nen[nen].ma}.png`);

  return `data:image/png;base64,${image}`;
};
const side = ({ ai, cam, nhan }) => {
  const label = plain(nhan);

  return { who: ai, emo: cam, label };
};
const font = base64("Anton-Regular.ttf");
const leftBackdrop = backdrop(cover.trai);
const rightBackdrop = backdrop(cover.phai);
const page = `<style>@font-face{font-family:AN;src:url(data:font/ttf;base64,${font})}
body{margin:0;overflow:hidden}img,svg{position:absolute;left:0;top:0;width:1920px;height:1080px}
.v{filter:drop-shadow(8px 0 0 #fff) drop-shadow(-8px 0 0 #fff) drop-shadow(0 -8px 0 #fff)}</style>
<img src="${leftBackdrop}" style="filter:blur(4px) brightness(.8) saturate(1.3);clip-path:polygon(0 0,1010px 0,910px 1080px,0 1080px)">
<img src="${rightBackdrop}" style="filter:blur(4px) brightness(.85) saturate(1.2);clip-path:polygon(1010px 0,1920px 0,1920px 1080px,910px 1080px)">
<svg id="s" viewBox="0 0 1920 1080"></svg><span style="font-family:AN;opacity:0">Ế</span>`;

/** Chạy trong trang: các hàm vẽ nhân vật đã nạp sẵn. */
function draw({ headline, left, right }) {
  const CHAR = 0.46, poses = { buon: "om", nghi: "cam" };
  const textUnits = headline.length * CHAR;
  const widest = 1740 / textUnits;
  const fitted = Math.floor(widest);
  const title = Math.min(256, fitted);
  // Mũ thường che nét mặt ở cỡ điện thoại; mũ cảnh sát, tóc giả quan tòa thì giữ để nhận ra nghề.
  const SHADING_HATS = new Set(["phot", "qua_dua", "luoi_trai"]);
  const TEARS = [[162, 805], [-60, 815]];
  const tear = (x, y, offset) => {
    const dropX = x + offset;

    return `<path d="M${dropX},${y} q-51,81 0,114 q51,-33 0,-114Z" fill="#6fc3ee" stroke="#112233" stroke-width="7"/>`;
  };
  const person = ({ who, emo }, x, facing) => {
    const pose = poses[emo] || "xuoi";
    const look = [facing * 2, 0];
    const isShaded = SHADING_HATS.has(VAI[who]?.mu);
    const hat = isShaded ? { mu: "" } : {};
    const figure = ch({ who, x, y: 1645, s: 3.1, t: 1, fx: facing, emo, pose, k: 1, look, im: 1, ...hat });
    const drops = TEARS.map(([offset, top]) => tear(x, top, offset * facing));
    const tearMarkup = emo === "buon" ? drops.join("") : "";

    return `<g class="v">${figure}</g>${tearMarkup}`;
  };
  const label = (text, start, color) => {
    const size = 92;
    const width = text.length * CHAR * size + 77;
    const middle = start + width / 2;
    const base = 1010;
    const top = base - size * 1.16;
    const height = size * 1.54;
    const baseline = base + size * 0.07;
    const markup = `<rect x="${start}" y="${top}" width="${width}" height="${height}" fill="${color}" stroke="#fff" stroke-width="7"/>`
      + `<text x="${middle}" y="${baseline}" font-family="AN" font-size="${size}" fill="#fff" text-anchor="middle">${text}</text>`;

    return markup;
  };
  const shade = '<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#0b0710" stop-opacity=".9"/><stop offset=".42" stop-color="#0b0710" stop-opacity=".12"/><stop offset="1" stop-color="#0b0710" stop-opacity=".5"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#g)"/>';
  const leftPerson = person(left, 455, 1);
  const rightPerson = person(right, 1440, -1);
  const divider = '<path d="M1010,300 L910,1080" stroke="#fff" stroke-width="14"/>';
  const titleY = 116 + title * 0.71;
  const banner = `<text x="960" y="${titleY}" font-family="AN" font-size="${title}" fill="#ffe21a" stroke="#120a0e" stroke-width="40" stroke-linejoin="round" paint-order="stroke" text-anchor="middle">${headline}</text>`;
  const leftLabel = label(left.label, 50, "#26232b");
  const rightLabel = label(right.label, 1035, "#d0181b");
  document.getElementById("s").innerHTML = shade + leftPerson + rightPerson + divider + banner + leftLabel + rightLabel;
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
  const left = side(cover.trai);
  const right = side(cover.phai);
  await tab.evaluate(draw, { headline, left, right });
  await tab.screenshot({ path: "thumbnail.jpg", type: "jpeg", quality: 92 });
  await browser.close();
  const exitCode = errors ? 1 : 0;
  process.exit(exitCode);
})();
