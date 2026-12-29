import "../styles/swieta.css";
// Świąteczna niespodzianka na pulpicie: bombka przy nagłówku otwiera scenę
// z choinką. Sześć bombek = sześć życzeń, potem gwiazda i fajerwerki, a do
// tego mała gra: 30 sekund łapania prezentów.
// Okres wyświetlania ustala bootstrap.ts; podgląd poza sezonem: /?swieta.
const WISHES: [string, number, number, string][] = [
  // treść, położenie na choince (% szerokości, % wysokości), kolor
  ["Kawy, którą da się wypić, zanim wystygnie.", 47, 30, "#f6bd4b"],
  ["Drukarki, która działa za pierwszym razem.", 61, 43, "#e4574c"],
  ["Okienek wtedy, kiedy naprawdę są potrzebne.", 36, 49, "#6cb6ee"],
  ["Pytań „a dlaczego?” zamiast „a to na ocenę?”.", 55, 61, "#f2e6cf"],
  ["Klasy, która śmieje się z Waszych żartów.", 27, 71, "#ee93b4"],
  ["Wieczorów bez sprawdzianów na stole.", 73, 74, "#f08a45"],
];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const bauble = (color: string) =>
  `<svg viewBox="0 0 40 48" aria-hidden="true"><path d="M16 4h8v7h-8z" fill="#d9b65c"/><circle cx="20" cy="28" r="17" fill="${color}"/><path d="M3.500 25q16.500 9 33 0v6q-16.500 9-33 0z" fill="#fff" opacity=".3"/><ellipse cx="13" cy="20" rx="4" ry="6" transform="rotate(30 13 20)" fill="#fff" opacity=".65"/></svg>`;
// Piętro choinki: trójkąt z falowanym dołem; prawa strona ciemniejsza.
function tier(top: number, bottom: number, half: number) {
  const n = 6,
    step = (half * 2) / n;
  let d = `M200 ${top}Q${200 + half * 0.4} ${(top + bottom) / 2 + 8} ${200 + half} ${bottom}`;
  for (let i = 0; i < n; i++) d += `q${-step / 2} 16 ${-step} 0`;
  d += `Q${200 - half * 0.4} ${(top + bottom) / 2 + 8} 200 ${top}Z`;
  return `<path d="${d}" fill="url(#sw-tree)"/>`;
}
const lights = [
  [150, 168, 262, 190],
  [128, 262, 292, 290],
  [98, 362, 322, 392],
]
  .flatMap(([x1, y1, x2, y2], row) =>
    Array.from({ length: 7 + row * 2 }, (_, i) => {
      const t = i / (6 + row * 2);
      return `<circle style="--i:${(i * 5 + row * 3) % 7}" cx="${(x1 + (x2 - x1) * t).toFixed()}" cy="${(y1 + (y2 - y1) * t + 26 * Math.sin(Math.PI * t)).toFixed()}" r="4"/>`;
    }),
  )
  .join("");
const TREE = `<svg class="sw-tree" viewBox="0 0 400 520" aria-hidden="true"><defs><linearGradient id="sw-tree"><stop offset=".1" stop-color="#2b7d5b"/><stop offset=".55" stop-color="#1b5f45"/><stop offset="1" stop-color="#0f4030"/></linearGradient></defs><ellipse cx="200" cy="506" rx="130" ry="12" fill="#8fb0b8" opacity=".6"/><path d="M182 440h36v66h-36z" fill="#5a3a28"/>${tier(290, 455, 178)}${tier(205, 352, 142)}${tier(128, 254, 106)}${tier(58, 164, 70)}<g class="sw-lights">${lights}</g></svg>`;
// Panorama Wrocławia: katedra, ratusz, Sky Tower, Hala Stulecia, most Grunwaldzki.
const CITY = `<svg class="sw-city" viewBox="0 0 1200 230" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g fill="#16413f"><path d="M0 230v-62h50v-22h44v30h46v-16l24-20 24 20v26h52v44z"/><path d="M262 230V112l3-6V92l15-64 15 64v14l3 6v36l22-22 22 22v-36l3-6V92l15-64 15 64v14l3 6v118z"/><path d="M400 230v-60h36v-20l22-22 22 22v20h30v60z"/><path d="M520 230v-74l9-9 9 9 9-16 9-14 9 14 9 16V86h4V72l12-14V30l3-12 3 12v28l12 14v14h4v144z"/><path d="M640 230v-54h44v-24h38v36h34v42z"/><path d="M778 230V30q26-14 50-8v208z"/><path d="M846 230v-44h22v-14h12q6-34 50-42v-10h12v10q44 8 50 42h12v14h22v44z"/><path d="M1046 230V120h14v32h42v-32h14v110h-14v-52h-42v52z"/></g><path d="M1000 188Q1036 176 1053 124Q1081 190 1109 124Q1130 180 1200 190M1000 200h200" fill="none" stroke="#16413f" stroke-width="4"/><g fill="#f6c667" opacity=".75"><path d="M22 184h7v9h-7zM66 162h7v9h-7zM110 192h7v9h-7zM276 150h7v14h-7zM357 150h7v14h-7zM317 168h7v16h-7zM452 160h7v10h-7zM592 100h9v9h-9zM556 172h7v12h-7zM698 172h7v9h-7zM660 196h7v9h-7zM790 60h6v8h-6zM808 92h6v8h-6zM790 130h6v8h-6zM808 164h6v8h-6zM900 196h6v10h-6zM930 196h6v10h-6zM960 196h6v10h-6z"/></g></svg>`;
type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  fade: number;
  color: string;
  size: number;
  // Cząstki napisu „2027” najpierw dolatują na swoje miejsce.
  tx?: number;
  ty?: number;
  hold?: number;
};
const COLORS = [
  "#ffd166",
  "#ff7b6b",
  "#8fd3ff",
  "#ffe9c7",
  "#ff9fc4",
  "#9be7b4",
];
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
function createSky(back: HTMLCanvasElement, front: HTMLCanvasElement) {
  const b = back.getContext("2d")!,
    f = front.getContext("2d")!;
  let w = 0,
    h = 0,
    frame = 0,
    last = 0;
  let flakes: {
    x: number;
    y: number;
    r: number;
    v: number;
    p: number;
    dx: number;
    dy: number;
  }[] = [];
  let sparks: Spark[] = [];
  let rockets: {
    x: number;
    y: number;
    ty: number;
    v: number;
    color: string;
  }[] = [];
  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    w = back.clientWidth;
    h = back.clientHeight;
    for (const [c, ctx] of [
      [back, b],
      [front, f],
    ] as const) {
      c.width = w * ratio;
      c.height = h * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineCap = "round";
    }
    flakes = Array.from(
      { length: Math.min(190, Math.round((w * h) / 4500)) },
      () => {
        const r = 0.8 + Math.random() ** 2 * 3;
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          r,
          v: 14 + r * 15,
          p: Math.random() * 7,
          dx: 0,
          dy: 0,
        };
      },
    );
    snow(0, 0);
  }
  function snow(dt: number, t: number) {
    f.clearRect(0, 0, w, h);
    f.fillStyle = "#fff";
    for (const s of flakes) {
      s.x += (Math.sin(t / 1400 + s.p) * 12 + s.dx) * dt;
      s.y += (s.v + s.dy) * dt;
      s.dx *= 1 - 1.6 * dt;
      s.dy *= 1 - 1.6 * dt;
      if (s.y > h + 5) ((s.y = -5), (s.x = Math.random() * w));
      if (s.y < -40) s.y = -5;
      s.x = (s.x + w) % w;
      f.globalAlpha = 0.35 + s.r * 0.14;
      f.beginPath();
      f.arc(s.x, s.y, s.r, 0, 7);
      f.fill();
    }
  }
  function fire(dt: number) {
    b.clearRect(0, 0, w, h);
    b.globalCompositeOperation = "lighter";
    rockets = rockets.filter((r) => {
      r.y -= r.v * dt;
      b.globalAlpha = 0.9;
      b.strokeStyle = r.color;
      b.lineWidth = 2.5;
      b.beginPath();
      b.moveTo(r.x, r.y);
      b.lineTo(r.x, r.y + 22);
      b.stroke();
      if (r.y > r.ty) return true;
      burst(r.x, r.ty, r.color);
      return false;
    });
    sparks = sparks.filter((s) => {
      if (s.hold && s.hold > 0) {
        s.hold -= dt;
        s.x += (s.tx! - s.x) * Math.min(1, 6 * dt);
        s.y += (s.ty! - s.y) * Math.min(1, 6 * dt);
        b.globalAlpha = 0.65 + Math.random() * 0.35;
      } else {
        const drag = 1 - 1.5 * dt;
        s.vx *= drag;
        s.vy = s.vy * drag + 70 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= s.fade * dt;
        b.globalAlpha = Math.max(0, s.life);
      }
      b.strokeStyle = s.color;
      b.lineWidth = s.size;
      b.beginPath();
      b.moveTo(s.x, s.y);
      b.lineTo(s.x - s.vx * 0.05 - 0.1, s.y - s.vy * 0.05);
      b.stroke();
      return s.life > 0;
    });
    b.globalCompositeOperation = "source-over";
  }
  function burst(x: number, y: number, color = pick(COLORS), power = 1) {
    if (sparks.length > 1400) return;
    const count = Math.round(80 * power),
      second = pick(COLORS),
      reach = Math.min(300, 130 + w * 0.17) * power;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 6.283 + Math.random() * 0.15,
        v = reach * (i % 3 ? 0.85 + Math.random() * 0.25 : 0.5);
      // Ograniczony ruch: iskry stoją w miejscu i gasną.
      const still = reduced.matches ? 0.35 : 0;
      sparks.push({
        x: x + Math.cos(a) * v * still,
        y: y + Math.sin(a) * v * still,
        vx: still ? 0 : Math.cos(a) * v,
        vy: still ? 0 : Math.sin(a) * v,
        life: 1,
        fade: 0.55 + Math.random() * 0.3,
        color: i % 3 ? color : second,
        size: 2.4,
      });
    }
  }
  // Gra: czapka na dole łapie prezenty (+1) i gwiazdki (+3); sprawdziany −2.
  type Item = {
    x: number;
    y: number;
    v: number;
    kind: number;
    a: number;
    spin: number;
    color: string;
  };
  let game:
    | {
        x: number;
        to: number;
        left: number;
        score: number;
        next: number;
        items: Item[];
        keys: number;
        tick(score: number, left: number): void;
        end(score: number): void;
      }
    | undefined;
  function drawItem(i: Item, u: number) {
    f.save();
    f.translate(i.x, i.y);
    f.rotate(i.a);
    if (i.kind === 1) {
      f.fillStyle = "#ffd166";
      f.beginPath();
      for (let k = 0; k < 10; k++) {
        const q = k % 2 ? u * 0.28 : u * 0.62,
          a = (k * Math.PI) / 5 - Math.PI / 2;
        f.lineTo(Math.cos(a) * q, Math.sin(a) * q);
      }
      f.fill();
    } else if (i.kind === 2) {
      f.fillStyle = "#fff";
      f.fillRect(-u * 0.4, -u * 0.52, u * 0.8, u * 1.04);
      f.fillStyle = "#9fb0b8";
      for (let k = 0; k < 4; k++)
        f.fillRect(-u * 0.28, -u * 0.06 + k * u * 0.14, u * 0.56, u * 0.05);
      f.fillStyle = "#d8322a";
      f.font = `700 ${u * 0.48}px "Source Sans 3", sans-serif`;
      f.textAlign = "center";
      f.fillText("1", u * 0.14, -u * 0.13);
    } else {
      f.fillStyle = i.color;
      f.fillRect(-u / 2, -u * 0.38, u, u * 0.84);
      f.fillStyle = "#fff6df";
      f.fillRect(-u * 0.08, -u * 0.38, u * 0.16, u * 0.84);
      f.fillRect(-u / 2, -u * 0.02, u, u * 0.15);
      f.strokeStyle = "#fff6df";
      f.lineWidth = u * 0.08;
      f.beginPath();
      f.ellipse(-u * 0.15, -u * 0.48, u * 0.15, u * 0.09, 0.5, 0, 7);
      f.ellipse(u * 0.15, -u * 0.48, u * 0.15, u * 0.09, -0.5, 0, 7);
      f.stroke();
    }
    f.restore();
  }
  function play(dt: number) {
    const g = game!,
      u = Math.max(34, Math.min(54, w * 0.1)),
      half = u * 1.15,
      floor = h - u * 1.75;
    f.globalAlpha = 1;
    g.left -= dt;
    g.to = Math.max(half, Math.min(w - half, g.to + g.keys * w * 0.9 * dt));
    g.x += (g.to - g.x) * Math.min(1, 16 * dt);
    if ((g.next -= dt) < 0 && g.left > 1.5) {
      const hard = 1 - g.left / 30,
        roll = Math.random();
      g.next = 0.62 - hard * 0.3;
      g.items.push({
        x: half + Math.random() * (w - 2 * half),
        y: -u,
        v: h * (0.3 + hard * 0.25 + Math.random() * 0.1),
        kind: roll < 0.1 ? 1 : roll < 0.34 ? 2 : 0,
        a: 0,
        spin: Math.random() * 2 - 1,
        color: pick(["#e4574c", "#3f9fdc", "#8a63c9", "#2fa36f"]),
      });
    }
    g.items = g.items.filter((i) => {
      i.y += i.v * dt;
      i.a += i.spin * dt;
      if (Math.abs(i.y - floor) < u * 0.45 && Math.abs(i.x - g.x) < half) {
        g.score = Math.max(0, g.score + [1, 3, -2][i.kind]);
        burst(
          i.x,
          floor,
          ["#8fe3a8", "#ffd166", "#ff6257"][i.kind],
          i.kind ? 0.5 : 0.25,
        );
        return false;
      }
      drawItem(i, u);
      return i.y < h + u;
    });
    // Czapka do góry dnem: futrzany brzeg, czerwony stożek, pompon.
    const x = g.x;
    f.fillStyle = "#c9302a";
    f.beginPath();
    f.moveTo(x - half * 0.9, floor);
    f.quadraticCurveTo(
      x - half * 0.5,
      floor + u * 1.2,
      x + half * 0.35,
      floor + u * 1.25,
    );
    f.quadraticCurveTo(x + half * 0.8, floor + u * 0.8, x + half * 0.9, floor);
    f.fill();
    f.fillStyle = "#fff";
    f.beginPath();
    f.arc(x + half * 0.38, floor + u * 1.25, u * 0.24, 0, 7);
    f.roundRect(x - half, floor - u * 0.2, half * 2, u * 0.42, u * 0.2);
    f.fill();
    g.tick(g.score, Math.max(0, Math.ceil(g.left)));
    if (g.left <= 0) {
      game = undefined;
      snow(0, last);
      g.end(g.score);
    }
  }
  function loop(t: number) {
    const dt = Math.min(0.04, (t - last) / 1000 || 0);
    last = t;
    if (game) {
      snow(reduced.matches ? 0 : dt, t);
      play(dt);
    } else if (!reduced.matches) snow(dt, t);
    fire(dt);
    frame = requestAnimationFrame(loop);
  }
  return {
    resize,
    start() {
      resize();
      last = 0;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(loop);
    },
    stop() {
      cancelAnimationFrame(frame);
      sparks = [];
      rockets = [];
      game = undefined;
    },
    startGame(
      tick: (score: number, left: number) => void,
      end: (score: number) => void,
    ) {
      sparks = [];
      game = {
        x: w / 2,
        to: w / 2,
        left: 30,
        score: 0,
        next: 0.4,
        items: [],
        keys: 0,
        tick,
        end,
      };
    },
    steer(x: number) {
      if (game) game.to = x;
    },
    keys(direction: number) {
      if (game) game.keys = direction;
    },
    burst,
    launch(
      x = w * (0.1 + Math.random() * 0.8),
      y = h * (0.1 + Math.random() * 0.35),
    ) {
      if (reduced.matches) burst(x, y);
      else if (rockets.length < 14)
        rockets.push({ x, y: h * 0.9, ty: y, v: h * 1.1, color: pick(COLORS) });
    },
    // Ruch palca lub myszy rozwiewa śnieg.
    wind(x: number, y: number, vx: number, vy: number, reach = 130) {
      for (const s of flakes) {
        const near = 1 - Math.hypot(s.x - x, s.y - y) / reach;
        if (near > 0) ((s.dx += vx * near), (s.dy += vy * near));
      }
    },
    puff(x: number, y: number) {
      for (const s of flakes) {
        const d = Math.hypot(s.x - x, s.y - y) || 1;
        if (d < 200)
          ((s.dx += ((s.x - x) / d) * 260), (s.dy += ((s.y - y) / d) * 260));
      }
    },
    year(area: DOMRect) {
      const c = document.createElement("canvas"),
        size = Math.min(area.width / 2.3, area.height * 0.9, 260);
      c.width = Math.ceil(size * 2.4);
      c.height = Math.ceil(size);
      const ctx = c.getContext("2d")!;
      ctx.font = `700 ${size}px "Source Sans 3", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("2027", c.width / 2, c.height / 2);
      const data = ctx.getImageData(0, 0, c.width, c.height).data,
        gap = Math.max(4, Math.round(size / 24)),
        cx = area.x + area.width / 2,
        cy = area.y + area.height / 2;
      for (let y = 0; y < c.height; y += gap)
        for (let x = 0; x < c.width; x += gap)
          if (data[(y * c.width + x) * 4 + 3] > 128) {
            const a = Math.random() * 7,
              v = Math.random() * 90;
            sparks.push({
              x: cx,
              y: cy,
              vx: Math.cos(a) * v,
              vy: Math.sin(a) * v,
              life: 1,
              fade: 0.8,
              color: x < c.width / 2 ? "#ffd166" : "#ffe9c7",
              size: gap * 0.62,
              tx: cx + x - c.width / 2,
              ty: cy + y - c.height / 2,
              hold: 2.6 + Math.random() * 0.5,
            });
          }
    },
  };
}
let dialog: { show(): void } | undefined;
// `day` — dzisiejsza data (RRRR-MM-DD): po świętach same życzenia noworoczne.
export function init(day: string) {
  const header = document.querySelector(".site-header");
  if (!header || document.querySelector(".sw-open")) return;
  document.body.classList.add("sw-season");
  const open = document.createElement("button");
  open.type = "button";
  open.className = "sw-open";
  open.setAttribute("aria-label", "Świąteczna niespodzianka");
  open.innerHTML = `<span>${bauble("#c9372f")}</span>`;
  header.append(open);
  // Kartka z Holiday.astro otwiera się sama, więc ta scena — tylko z bombki.
  open.onclick = () => (dialog ??= build(day)).show();
}
function build(day: string) {
  const el = document.createElement("dialog");
  el.className = "sw";
  el.setAttribute("aria-label", "Życzenia świąteczno-noworoczne");
  el.innerHTML = `<canvas></canvas>${CITY}<div class="sw-ground"></div><div class="sw-stage"><div class="sw-text" aria-live="polite"></div><div class="sw-treebox">${TREE}<button type="button" class="sw-star" disabled aria-label="Gwiazda na czubku"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 2l6.500 14.500L46 18 34.500 28.500 38 44 24 36 10 44l3.500-15.500L2 18l15.500-1.500z"/></svg></button>${WISHES.map(([, x, y, color], i) => `<button type="button" class="sw-ball" style="left:${x}%;top:${y}%;--c:${color};--i:${i}" aria-label="Bombka ${i + 1} z ${WISHES.length}">${bauble(color)}</button>`).join("")}</div></div><canvas class="sw-snow"></canvas><div class="sw-hud" hidden></div><button type="button" class="sw-close" aria-label="Zamknij życzenia">×</button>`;
  document.body.append(el);
  const [back, front] = el.querySelectorAll("canvas");
  const sky = createSky(back, front),
    text = el.querySelector<HTMLElement>(".sw-text")!,
    star = el.querySelector<HTMLButtonElement>(".sw-star")!,
    balls = [...el.querySelectorAll<HTMLButtonElement>(".sw-ball")];
  let finale = false,
    timers: ReturnType<typeof setTimeout>[] = [];
  const later = (fn: () => void, ms: number) => timers.push(setTimeout(fn, ms));
  const say = (title: string, note: string) => {
    text.innerHTML = `<div class="sw-in"><h2>${title}</h2><p>${note}</p></div>`;
  };
  const buttons = (...list: [string, () => void][]) => {
    const box = document.createElement("div");
    box.className = "sw-buttons";
    for (const [label, action] of list) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.onclick = action;
      box.append(b);
    }
    text.firstElementChild!.append(box);
  };
  const hud = el.querySelector<HTMLElement>(".sw-hud")!;
  const leaveGame = () => {
    el.classList.remove("play");
    hud.hidden = true;
  };
  function startGame() {
    timers.forEach(clearTimeout);
    timers = [];
    text.innerHTML = "";
    el.classList.add("play");
    hud.hidden = false;
    let shown = "";
    sky.startGame(
      (score, left) => {
        const next = `<b>${score}</b> pkt <span>${left} s</span>`;
        if (next !== shown) hud.innerHTML = shown = next;
      },
      (score) => {
        leaveGame();
        let best = 0;
        try {
          best = Number(localStorage.getItem("swieta-rekord")) || 0;
          if (score > best)
            localStorage.setItem("swieta-rekord", String(score));
        } catch {}
        say(
          `Wynik: ${score} pkt`,
          score > best && best
            ? `Nowy rekord! Poprzedni: ${best} pkt.`
            : score > best
              ? "To Twój pierwszy rekord."
              : `Twój rekord: ${best} pkt.`,
        );
        buttons(["Jeszcze raz", startGame], ["Wróć do choinki", home]);
        text.querySelector("button")!.focus({ preventScroll: true });
      },
    );
  }
  const centre = (node: Element) => {
    const r = node.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2] as const;
  };
  const wishes = () => {
    const title =
      day >= "2026-12-27"
        ? "Dobrego 2027 roku!"
        : "Wesołych Świąt i dobrego 2027 roku!";
    say(title, "Zdrowia, spokoju i ludzi, z którymi chce się pracować.");
    buttons(["Odpal fajerwerk", () => sky.launch()], ["Zagraj", startGame]);
  };
  const home = () => {
    if (finale) return wishes();
    say(
      "Ktoś zgasił choinkę",
      "Dotykaj bombek, żeby ją zapalić. W każdej jest życzenie na nowy rok.",
    );
    buttons(["Wolę zagrać", startGame]);
  };
  function reset() {
    timers.forEach(clearTimeout);
    timers = [];
    finale = false;
    el.classList.remove("done");
    el.style.setProperty("--lit", "0");
    star.disabled = true;
    for (const ball of balls) ball.classList.remove("lit");
    leaveGame();
    home();
  }
  balls.forEach((ball, i) => {
    ball.onclick = () => {
      if (!finale || !timers.length) {
        ball.classList.add("lit");
        const lit = balls.filter((b) => b.classList.contains("lit")).length,
          left = balls.length - lit;
        el.style.setProperty("--lit", String(lit / balls.length));
        star.disabled = left > 0;
        say(
          WISHES[i][0],
          finale || !left
            ? "Wszystkie bombki świecą. Teraz gwiazda na czubku."
            : `Zapalone bombki: ${lit} z ${balls.length}`,
        );
        sky.burst(...centre(ball), WISHES[i][3], 0.45);
      }
    };
  });
  star.onclick = () => {
    if (timers.length) return;
    if (finale) return wishes();
    finale = true;
    el.classList.add("done");
    sky.burst(...centre(star), "#ffd166", 0.8);
    if (reduced.matches) return wishes();
    text.innerHTML = "";
    later(() => sky.year(text.getBoundingClientRect()), 350);
    for (let i = 0; i < 9; i++) later(() => sky.launch(), 3300 + i * 420);
    later(wishes, 3500);
    later(() => (timers = []), 7200);
  };
  let px = 0,
    py = 0;
  el.addEventListener("pointermove", (e) => {
    const vx = e.clientX - px,
      vy = e.clientY - py;
    ((px = e.clientX), (py = e.clientY));
    sky.steer(px);
    if (Math.abs(vx) + Math.abs(vy) < 200) sky.wind(px, py, vx * 7, vy * 7);
  });
  el.addEventListener("pointerdown", (e) => {
    ((px = e.clientX), (py = e.clientY));
    if ((e.target as Element).closest("button")) return;
    if (el.classList.contains("play")) sky.steer(px);
    else if (finale) sky.launch(px, Math.min(py, innerHeight * 0.75));
    else sky.puff(px, py);
  });
  const held = new Set<string>();
  for (const type of ["keydown", "keyup"] as const)
    el.addEventListener(type, (e) => {
      if (!e.key.startsWith("Arrow")) return;
      if (type === "keydown") held.add(e.key);
      else held.delete(e.key);
      sky.keys(+held.has("ArrowRight") - +held.has("ArrowLeft"));
    });
  el.querySelector<HTMLButtonElement>(".sw-close")!.onclick = () => el.close();
  el.addEventListener("close", () => {
    document.documentElement.classList.remove("sw-lock");
    removeEventListener("resize", sky.resize);
    timers.forEach(clearTimeout);
    sky.stop();
  });
  return {
    show() {
      reset();
      document.documentElement.classList.add("sw-lock");
      el.showModal();
      addEventListener("resize", sky.resize);
      sky.start();
    },
  };
}
