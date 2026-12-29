// Mẫu cảnh có sẵn: đếm ngược cho khán giả nghĩ, danh sách hiện dần, bảng so sánh, cảnh kết. Dùng hàm vẽ của canh.js.
const DEM_NGUOC = (seconds, x, y) => (t, u) => {
  const remaining = Math.ceil(seconds - u);
  const left = Math.max(0, remaining);
  const elapsed = u / seconds;
  const share = cl(1 - elapsed);
  const angle = share * 2 * Math.PI;
  const radius = 120;
  let pie = `<circle cx="${x}" cy="${y}" r="${radius}" fill="#c79a4a"/>`;

  if (share <= 0.999) {
    const top = y - radius;
    const largeArc = angle > Math.PI ? 1 : 0;
    const endX = x + radius * Math.sin(angle);
    const endY = y - radius * Math.cos(angle);
    pie = P(`M${x},${y} L${x},${top} A${radius},${radius} 0 ${largeArc} 1 ${endX},${endY}Z`, "#c79a4a", 0);
  }

  const rimRadius = radius + 22;
  const rim = ci(x, y, rimRadius, "#26232b", 8);
  const dial = `<circle cx="${x}" cy="${y}" r="${radius}" fill="#3a3540"/>`;
  const hub = ci(x, y, 78, "#fbf3dd", 6);
  const baseline = y + 34;
  const color = left < 4 ? "#b8372f" : "#3b241a";
  const figure = chu(left, x, baseline, 100, color);
  const clock = rim + dial + pie + hub + figure;

  return clock;
};

// Khoảng dừng: người dẫn hỏi, đồng hồ đếm lùi.
const HOI_KHAN_GIA = (start, seconds, question) => {
  const asked = K(question, 960, 140, 0.2, 84, 1);
  const host = N("nguoi_dan", 520, { y: 900, s: 1.42, emo: "nghi", pose: "xuoi", pose2: "cam" });
  const mark = (t, u) => {
    const bob = 8 * Math.sin(t * 2);
    const y = 520 + bob;
    const sign = DV.hoi();
    const placed = G(1000, y, 0.9, sign);

    return placed;
  };
  const clock = DEM_NGUOC(seconds, 1480, 520);

  return S(start, "giay", asked, host, mark, clock);
};

const CHU_VUA = (text, width, largest) => {
  const emWidth = text.length * 0.43;
  const fitted = Math.floor(width / emWidth);
  const size = Math.min(largest, fitted);

  return size;
};

// Danh sách trên tờ giấy: hàng nào được đọc tới thì viết ra. rows: [chữ, giây tuyệt đối]
const DANH_SACH = (start, title, rows, person) => {
  const spread = 640 / rows.length;
  const step = Math.min(118, spread);
  const left = person ? 640 : 460;
  const width = 1000;
  const sheetWidth = width + 10;
  const shadow = B(left - 6, 60, sheetWidth, 800, "#00000030", 0, 6);
  const page = B(left - 16, 48, sheetWidth, 800, "#fbf3dd", 7, 6);
  const paper = shadow + page;
  const headingSize = CHU_VUA(title, width - 80, 72);
  const centre = left + width / 2;
  const heading = chu(title, centre, 142, headingSize, "#b8372f");
  const row = ([text, at], index, t) => {
    if (t < at) {
      return "";
    }

    const y = 160 + (index + 0.72) * step;
    const tallest = Math.min(66, step * 0.66);
    const size = CHU_VUA(text, width - 130, tallest);
    const written = go(text, t, at, 30);
    const words = chu(written, left + 50, y, size, "#3c4a70", "start");
    const underline = y + step * 0.2;
    const from = left + 40;
    const to = left + width - 60;
    const rule = L(from, underline, to, underline, "#c9b790", 3);
    const line = words + rule;

    return line;
  };
  const sheet = (t) => {
    const lines = rows.map((item, index) => row(item, index, t));
    const body = lines.join("");
    const drawn = paper + heading + body;

    return drawn;
  };
  const hosts = person ? [N(person.who, 330, { y: 900, s: 1.35, ...person })] : [];
  S(start, "giay", sheet, ...hosts);
};

// Bảng so sánh: mỗi cột một người, hàng nào đọc tới thì hiện và tích đủ các cột. columns: [khoá nhân vật, tên]
const BANG = (start, title, columns, rows, person) => {
  const right = person ? 1560 : 1780;
  const first = 900;
  const gap = (right - first) / columns.length;
  const spread = 520 / rows.length;
  const step = Math.min(66, spread);
  const columnX = (index) => {
    const x = first + gap * (index + 0.5);

    return x;
  };
  const heading = ([who, name], index, t) => {
    const x = columnX(index);
    const figure = ch({ who, x: 0, y: 248, s: 0.5, t, fx: 1, emo: "thuong", bong: 0 });
    const portrait = G(x, 0, 1, figure);
    const size = CHU_VUA(name, gap - 16, 44);
    const label = chu(name, x, 292, size);
    const head = portrait + label;

    return head;
  };
  const faces = (t) => {
    const heads = columns.map((column, index) => heading(column, index, t));
    const strip = heads.join("");

    return strip;
  };
  const tick = (column, y, shown) => {
    const x = columnX(column);
    const due = 0.25 + column * 0.22;

    if (shown <= due) {
      return "";
    }

    const path = `M${x - 24},${y - 6} L${x - 6},${y + 14} L${x + 30},${y - 26}`;
    const mark = P(path, "none", 12, 'style="stroke:#b8372f"');

    return mark;
  };
  const row = ([text, at], index, t) => {
    const shown = t - at;

    if (shown < 0) {
      return "";
    }

    const y = 350 + index * step;
    const marks = columns.map((_, column) => tick(column, y, shown));
    const ticks = marks.join("");
    const stripe = index % 2 ? "#efdcb2" : "#f8ecd0";
    const band = B(130, y - 34, right - 130, step - 8, stripe, 3, 6);
    const size = CHU_VUA(text, first - 190, 48);
    const words = chu(text, 160, y + 12, size, "#3b241a", "start");
    const line = band + words + ticks;

    return line;
  };
  const table = (t) => {
    const titleSize = CHU_VUA(title, 700, 76);
    const caption = chu(title, 480, 170, titleSize, "#b8372f");
    const strip = faces(t);
    const lines = rows.map((item, index) => row(item, index, t));
    const body = lines.join("");
    const drawn = caption + strip + body;

    return drawn;
  };
  const hosts = person ? [N(person.who, 1750, { y: 900, s: 0.95, fx: -1, ...person })] : [];
  S(start, "giay", table, ...hosts);
};

// Cảnh kết phủ phần im lời ở cuối tập.
const KET = (start) => {
  const veil = (t, u) => {
    const fade = ez(u / 1.5);
    const opacity = 0.55 * fade;

    return `<rect width="1920" height="1080" fill="#0c0a16" opacity="${opacity}"/>`;
  };
  const host = N("nguoi_dan", 960, { y: 1010, s: 1.2, emo: "cuoi", pose: "xuoi", pose2: "mo" });
  const brand = K("Trinh Thám Nửa Đêm", 960, 150, 0.3, 96);
  const invitation = K("viết phán quyết của bạn ở phần bình luận", 960, 300, 0.8, 60);

  return S(start, "xw_pho", veil, host, brand, invitation);
};
