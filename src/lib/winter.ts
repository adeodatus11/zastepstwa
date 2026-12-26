// One bit per window, from left to right. The six switches have 64 distinct outcomes.
function toggle(i: number) {
  return ((1 << i) | (2 << i) | ((1 << i) >> 1)) & 63;
}
function outcome(moves: number) {
  let lights = 0;
  for (let i = 0; i < 6; i++) if (moves & (1 << i)) lights ^= toggle(i);
  return lights;
}
const patterns = Array.from({ length: 64 }, (_, i) => outcome(i));
const weight = (n: number) => n.toString(2).split("1").length - 1;
export function winter(card: HTMLDialogElement) {
  const get = <T extends HTMLElement = HTMLElement>(s: string) =>
    card.querySelector<T>(s)!;
  const houses = Array.from(card.querySelectorAll<HTMLButtonElement>(".house"));
  const ice = get<HTMLButtonElement>(".ice"),
    label = get(".ice strong"),
    frost = get<HTMLCanvasElement>(".ice canvas"),
    ctx = frost.getContext("2d", { willReadFrequently: true })!;
  const sky = get(".sky"),
    task = get(".task"),
    rule = get(".rule"),
    hint = get(".hint"),
    again = get(".again");
  const canvas = get<HTMLCanvasElement>(".weather"),
    c = canvas.getContext("2d")!;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  let lights = 0,
    target = 0,
    steps = 0,
    revealed = false,
    won = false;
  const title = get("#wishes"),
    greeting = get("#greeting"),
    original = greeting.textContent;
  const windows = Array.from(ice.querySelectorAll("span"));
  const bits = houses.map((_, i) => 1 << i);
  const solutions = patterns
    .map((_, i) => i)
    .filter((i) => weight(i) === 3 || weight(i) === 4);
  const solution = () => patterns.indexOf(lights ^ target);
  function draw() {
    houses.forEach((h, i) => {
      h.setAttribute("aria-pressed", String(Boolean(bits[i] & lights)));
      h.classList.remove("mark");
      h.disabled = false;
    });
    card.style.setProperty("--angle", -20 * weight(solution()) + "deg");
  }
  function reset() {
    won = revealed = false;
    steps = 0;
    card.classList.remove("won");
    particles.length = 0;
    title.textContent = "Wesołych Świąt!";
    greeting.textContent = original;
    target = pick(
      patterns.filter((pattern) => weight(pattern) === 3 && pattern !== target),
    );
    lights = target ^ outcome(pick(solutions));
    windows.forEach((w, i) =>
      w.classList.toggle("on", Boolean(target & bits[i])),
    );
    draw();
    task.textContent = "Odtwórz układ świateł w domkach";
    rule.textContent = "Kliknięcie zmienia światło w domu i u jego sąsiadów.";
    hint.textContent = "Podpowiedź";
    again.textContent = "Od nowa";
    ice.disabled = false;
    ice.setAttribute("aria-label", "Odsłoń wzór świateł");
    label.hidden = false;
    label.textContent = "Przetrzyj szron, by odkryć wzór";
    frost.hidden = false;
    ctx.globalCompositeOperation = "source-over";
    const gradient = ctx.createLinearGradient(0, 0, 0, 160);
    gradient.addColorStop(0, "#eefcff");
    gradient.addColorStop(0.52, "#9ccbe9");
    gradient.addColorStop(1, "#e3f6ff");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 960, 160);
    for (let i = 0; i < 430; i++) {
      ctx.save();
      ctx.translate(Math.random() * 960, Math.random() * 160);
      ctx.rotate(Math.random() * 6);
      ctx.strokeStyle = "rgba(255,255,255,.44)";
      const r = Math.random() * 17;
      ctx.beginPath();
      for (let j = 0; j < 6; j++) {
        ctx.rotate(Math.PI / 3);
        ctx.moveTo(0, 0);
        ctx.lineTo(0, r);
        ctx.moveTo(-r * 0.25, r * 0.4);
        ctx.lineTo(0, r * 0.7);
        ctx.lineTo(r * 0.25, r * 0.4);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalCompositeOperation = "destination-out";
  }
  function reveal() {
    if (revealed) return;
    revealed = true;
    frost.hidden = label.hidden = true;
    const answer =
      "Światła w domach " +
      bits.flatMap((bit, i) => (target & bit ? [i + 1] : [])).join(", ");
    ice.setAttribute("aria-label", answer);
    task.textContent = answer;
  }
  let last: { x: number; y: number } | undefined;
  function wipe(e: PointerEvent) {
    if (revealed) return;
    label.hidden = true;
    const rect = frost.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * 960) / rect.width,
      y = ((e.clientY - rect.top) * 160) / rect.height;
    ctx.lineCap = "round";
    ctx.lineWidth = 185;
    ctx.beginPath();
    ctx.moveTo(last?.x ?? x, last?.y ?? y);
    ctx.lineTo(x + 0.1, y);
    ctx.strokeStyle = "black";
    ctx.stroke();
    last = { x, y };
    const data = ctx.getImageData(0, 80, 960, 1).data;
    let clear = 0;
    for (let i = 3; i < data.length; i += 40) if (data[i] < 60) clear++;
    if (clear > 72) reveal();
  }
  ice.onpointermove = ice.onpointerdown = wipe;
  ice.onpointerleave = ice.onpointerup = () => {
    last = undefined;
    if (!revealed) label.hidden = false;
  };
  ice.onclick = () => {
    if (!won) reveal();
  };
  hint.onclick = () => {
    reveal();
    const index = bits.findIndex((bit) => bit & solution());
    houses[index].classList.add("mark");
    task.textContent = "Spróbuj przełączyć dom nr " + (index + 1);
  };
  houses.forEach(
    (h, i) =>
      (h.onclick = () => {
        if (won) return;
        reveal();
        lights ^= toggle(i);
        steps++;
        draw();
        const matches = 6 - weight(lights ^ target);
        task.textContent = `Pasujące okna: ${matches} z 6 · Ruchy: ${steps}`;
        if (lights !== target) return;
        won = true;
        houses.forEach((h) => (h.disabled = true));
        card.classList.add("won");
        title.textContent = "Szczęśliwego 2027 roku!";
        greeting.textContent =
          "Niech dobry nastrój udziela się sąsiadom tak łatwo jak światło w tych oknach!";
        ice.disabled = true;
        label.hidden = false;
        label.textContent = "Wybiła północ!";
        task.textContent = `Miasteczko rozświetlone! Ruchy: ${steps}`;
        rule.textContent = motion.matches
          ? "Brawo!"
          : "Dotknij nieba, żeby odpalić fajerwerki.";
        again.textContent = "Nowa zagadka";
        for (let j = 0; j < 7; j++)
          burst(
            0.14 + Math.random() * 0.72,
            0.16 + Math.random() * 0.48,
            j * 350,
          );
        again.focus({ preventScroll: true });
      }),
  );
  again.onclick = () => {
    reset();
    ice.focus({ preventScroll: true });
  };
  // Coordinates of particles are in CSS pixels. Snow follows the pointer's wake.
  const particles: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    start: number;
    color: string;
  }[] = [];
  const snow = Array.from({ length: 95 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: Math.random() * 1.7 + 0.5,
  }));
  let width = 0,
    height = 0,
    frame = 0,
    px = -500,
    py = -500,
    prev = 0;
  function burst(x: number, y: number, delay = 0) {
    if (motion.matches || particles.length > 540) return;
    const color = pick(["#ffe185", "#90fff4", "#ff8c9d", "#fff2b0"]);
    for (let i = 0; i < 62; i++) {
      const a = (i / 31) * Math.PI,
        v = (0.035 + Math.random() * 0.115) * Math.min(1, width / 520);
      particles.push({
        x: x * width,
        y: y * height,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        start: performance.now() + delay,
        color: i % 5 ? color : "#fff",
      });
    }
  }
  const moon = get(".secret"),
    sleigh = get(".sleigh");
  function fly() {
    if (motion.matches) {
      sleigh.classList.toggle("peek");
      return;
    }
    if (sleigh.getAnimations().length) return;
    sleigh.animate(
      [
        { transform: "translate(-125%,90%) rotate(-12deg)" },
        { transform: "translate(10%,10%) rotate(-9deg)" },
        { transform: "translate(100%,26%) rotate(5deg)" },
        { transform: "translate(200%,-10%) rotate(-14deg)" },
        { transform: "translate(310%,-100%) rotate(-18deg)" },
      ],
      { duration: 4200 },
    );
  }
  moon.onclick = fly;
  moon.onpointerenter = (e) => {
    if (e.pointerType === "mouse" && !motion.matches) fly();
  };
  sky.onpointermove = (e) => {
    const rect = sky.getBoundingClientRect();
    px = e.clientX - rect.left;
    py = e.clientY - rect.top;
    sky.style.setProperty("--x", (px / rect.width - 0.5) * 16 + "px");
    if (!motion.matches && particles.length < 450)
      particles.push({
        x: px,
        y: py,
        vx: (Math.random() - 0.5) * 0.045,
        vy: -0.04,
        start: performance.now() - 360,
        color: "#ffe49c",
      });
  };
  sky.onpointerleave = () => {
    px = py = -500;
    sky.style.setProperty("--x", "0px");
  };
  sky.onclick = (e) => {
    if (!won || (e.target as Element).closest("button")) return;
    const r = sky.getBoundingClientRect();
    burst((e.clientX - r.left) / width, (e.clientY - r.top) / height);
  };
  function paint(t: number) {
    const dt = Math.min(40, t - prev);
    prev = t;
    c.clearRect(0, 0, width, height);
    if (motion.matches) return;
    if (!width || !height) {
      frame = requestAnimationFrame(paint);
      return;
    }
    c.fillStyle = "white";
    for (const f of snow) {
      let x = f.x * width,
        y = f.y * height;
      const distance = Math.hypot(x - px, y - py);
      const repel = Math.max(0, 1 - distance / 70) * dt * 0.006;
      x += (x - px) * repel + Math.sin(t / 900 + f.r * 20) * dt * 0.012;
      y += (y - py) * repel + f.r * dt * 0.024;
      f.x = ((x + width) % width) / width;
      f.y = ((y + height) % height) / height;
      c.globalAlpha = y < height * 0.38 ? 0.25 : 0.76;
      c.beginPath();
      c.arc(x, y, f.r, 0, Math.PI * 2);
      c.fill();
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i],
        age = t - p.start;
      if (age < 0) continue;
      if (age > 1100) {
        particles.splice(i, 1);
        continue;
      }
      c.strokeStyle = p.color;
      c.globalAlpha = 1 - age / 1100;
      c.lineWidth = 2;
      c.lineCap = "round";
      c.beginPath();
      for (const a of [Math.max(0, age - 58), age]) {
        const d = a * (1 - a / 2300);
        c.lineTo(p.x + p.vx * d, p.y + p.vy * d + 0.000044 * a * a);
      }
      c.stroke();
    }
    frame = requestAnimationFrame(paint);
  }
  function animate() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
  }
  const observer = new ResizeObserver(() => {
    width = sky.clientWidth;
    height = sky.clientHeight;
    const scale = Math.min(devicePixelRatio, 2);
    canvas.width = width * scale;
    canvas.height = height * scale;
    c.setTransform(scale, 0, 0, scale, 0, 0);
  });
  motion.addEventListener("change", animate);
  card.onclose = () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    motion.removeEventListener("change", animate);
  };
  reset();
  card.showModal();
  observer.observe(sky);
  animate();
}
