(() => {
  const SITE = window.SITE || { brand: "BrandName" };
  const VALUES = window.VALUES || {};
  const RARITIES = ["legendary", "ultra_rare", "rare", "uncommon", "common"];
  const RARITY_NAME = { legendary: "Legendary", ultra_rare: "Ultra-Rare", rare: "Rare", uncommon: "Uncommon", common: "Common" };
  const PLACEHOLDER = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="3" fill="#ffffff18"/></svg>');

  const pets = (window.PETS || []).map((p) => ({ ...p, v: VALUES[p.id] || {} }));
  const byId = Object.fromEntries(pets.map((p) => [p.id, p]));
  const rank = (r) => { const i = RARITIES.indexOf(r); return i < 0 ? 99 : i; };
  pets.sort((a, b) => rank(a.rarity) - rank(b.rarity) || (b.v.value ?? -1) - (a.v.value ?? -1) || a.name.localeCompare(b.name));

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (n) => (n == null || n === "" ? "—" : typeof n === "number" ? n.toLocaleString("en-US") : esc(n));
  const date = (d) => {
    if (!d) return "—";
    const t = new Date(d + "T00:00:00");
    return isNaN(t) ? esc(d) : t.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };
  const color = (r) => `var(--${RARITIES.includes(r) ? r : "common"})`;
  // Pet pictures: the same source as the game's ItemIconFetcher (AMVGG through the images.weserv.nl proxy),
  // then the exported Roblox image, then Adopt Me's own CDN. A broken picture moves on to the next one.
  const PROXY = (src) => `https://images.weserv.nl/?url=${src}&w=300&output=webp`;
  const amvgg = (name) => PROXY("ssl:amvgg.com/items/" + encodeURIComponent(String(name).replace(/['’]/g, "")) + ".webp");
  const playadopt = (id) => PROXY("ssl:sharedmedia.playadopt.me/items/" + encodeURIComponent(id) + ".png");
  const NEXT_IMG = new Map();
  const srcFor = (p) => {
    if (p._src) return p._src;
    const list = [amvgg(p.name), p.image, playadopt(p.id), PLACEHOLDER].filter(Boolean);
    for (let i = 0; i < list.length - 1; i++) if (!NEXT_IMG.has(list[i])) NEXT_IMG.set(list[i], list[i + 1]);
    return (p._src = list[0]);
  };
  document.addEventListener("error", (e) => {
    const t = e.target;
    if (t.tagName !== "IMG") return;
    const next = NEXT_IMG.get(t.getAttribute("src"));
    if (next) t.src = next;
  }, true);
  const img = (p) => esc(srcFor(p));

  // The 12 versions of a pet. VALUES[kind].variants holds a value for each; "value" is the Fly Ride one.
  const VARIANTS = [
    ["np", "No Potion"], ["f", "Fly"], ["r", "Ride"], ["fr", "Fly Ride"],
    ["n", "Neon"], ["nf", "Neon Fly"], ["nr", "Neon Ride"], ["nfr", "Neon Fly Ride"],
    ["m", "Mega"], ["mf", "Mega Fly"], ["mr", "Mega Ride"], ["mfr", "Mega Fly Ride"],
  ];
  const VARIANT_NAME = Object.fromEntries(VARIANTS);
  const variantName = (k) => VARIANT_NAME[k] || k;
  const variantShort = (k) => (k === "np" ? "NP" : k.toUpperCase());
  const round2 = (n) => Math.round(n * 100) / 100;
  function variantValue(p, k) {
    const v = p.v || {}, list = v.variants || {};
    if (typeof list[k] === "number") return list[k];
    if (k === "fr" || / egg$/i.test(p.name)) return typeof v.value === "number" ? v.value : null;
    return null;
  }

  document.title = SITE.brand + " Values";
  $("#brand").textContent = SITE.brand;
  $("#foot").textContent = `© ${new Date().getFullYear()} ${SITE.brand}. Not affiliated with Roblox.`;

  const view = $("#view");
  const state = { q: "", rarity: "all", existQ: "", trade: { you: [], them: [] } };

  // ---------- live exist counts (Cloudflare Worker, every 10 s) ----------
  const EXIST_API = new URLSearchParams(location.search).get("api") || SITE.existApi;
  // The Worker sends "<kind>|<grade><ride><fly>" counts (grade n / N neon / M mega neon), e.g. "bat_dragon|M11".
  const GRADES = [["n", "Normal"], ["N", "Neon"], ["M", "Mega Neon"]];
  const POTIONS = [["00", "No Potion"], ["10", "Ride"], ["01", "Fly"], ["11", "Fly Ride"]];
  const live = { v: 0, counts: null, kinds: {} };
  // "*" = everything, "kind" = all of a pet, "kind@N" = one grade, "kind|N11" = one exact type
  function existKey(key) {
    if (!live.counts) return null;
    if (key === "*") return Object.values(live.kinds).reduce((a, k) => a + k.total, 0);
    if (key.includes("|")) return live.counts[key] || 0;
    const [kind, grade] = key.split("@"), k = live.kinds[kind];
    return !k ? 0 : grade ? k[grade] || 0 : k.total;
  }
  const existOf = (p) => existKey(p.id);
  async function pollExist() {
    if (!EXIST_API || document.hidden) return;
    try {
      const r = await fetch(`${EXIST_API.replace(/\/$/, "")}/exist?v=${live.v}`, { cache: "no-store" });
      const d = await r.json();
      if (!d.counts || d.v === live.v) return;
      live.v = d.v;
      live.counts = d.counts;
      live.kinds = {};
      for (const [key, n] of Object.entries(d.counts)) {
        const [kind, type = ""] = key.split("|"), k = (live.kinds[kind] ??= { total: 0 });
        k.total += n;
        if (type) k[type[0]] = (k[type[0]] || 0) + n;
      }
      document.querySelectorAll("[data-exist]").forEach((el) => setCount(el, existKey(el.dataset.exist)));
      document.querySelectorAll("[data-grades]").forEach((el) => (el.innerHTML = gradeLine(el.dataset.grades)));
      if (location.hash.startsWith("#/exist")) sortExist();
    } catch {}
  }
  const totalExist = () => existKey("*");
  const gradeLine = (id) => (live.counts ? `Neon ${num(existKey(id + "@N"))} · Mega ${num(existKey(id + "@M"))}` : "");
  const isEgg = (p) => / egg$/i.test(p.name);
  // number that rolls up (green) when it grows and down (red) when it shrinks
  function setCount(el, n) {
    const old = el.dataset.n === undefined || el.dataset.n === "" ? null : Number(el.dataset.n);
    el.dataset.n = n;
    if (old === null || old === n || isNaN(old)) return (el.textContent = num(n));
    const up = n > old;
    el.classList.remove("roll-up", "roll-down");
    el.innerHTML = `<span class="roll"><span class="from">${num(old)}</span><span class="to">${num(n)}</span></span>`;
    void el.offsetWidth;
    el.classList.add(up ? "roll-up" : "roll-down");
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.textContent = num(n); el.classList.remove("roll-up", "roll-down"); }, 1400);
  }
  const existSpan = (p, key = p.id) => { const n = existKey(key); return `<span data-exist="${esc(key)}" data-n="${n ?? ""}">${num(n)}</span>`; };
  pollExist();
  setInterval(pollExist, 10_000);
  document.addEventListener("visibilitychange", pollExist);

  // ---------- router with fade transition ----------
  function route() {
    const [, page = "", arg] = location.hash.split("/");
    const key = page === "pet" ? "values" : page || "home";
    document.querySelectorAll(".links a").forEach((a) => a.classList.toggle("active", a.dataset.route === key));
    movePill();
    view.classList.add("leaving");
    setTimeout(() => {
      ({ values: renderValues, pet: () => renderPet(decodeURIComponent(arg || "")), changes: renderChanges, trade: renderTrade, about: renderAbout, admin: renderAdmin, exist: renderExist }[page] || renderHome)();
      window.scrollTo({ top: 0 });
      requestAnimationFrame(() => view.classList.remove("leaving"));
    }, view.innerHTML ? 260 : 0);
  }
  function movePill() {
    const pill = $(".pill"), a = $(".links a.active");
    if (!a) return (pill.style.opacity = 0);
    pill.style.opacity = 1;
    pill.style.left = a.offsetLeft + "px";
    pill.style.width = a.offsetWidth + "px";
  }
  window.addEventListener("hashchange", route);
  window.addEventListener("resize", movePill);

  // ---------- home ----------
  function renderHome() {
    const valued = pets.filter((p) => p.v.value != null).length;
    view.innerHTML = `
      <section class="hero">
        <div class="eyebrow rise">Pet Value List</div>
        <h1 class="rise" style="animation-delay:.08s">Welcome to <span>${esc(SITE.brand)}</span></h1>
        <p class="rise" style="animation-delay:.16s">${esc(SITE.tagline || "")}</p>
        <div class="actions rise" style="animation-delay:.24s">
          <a class="btn primary" href="#/values">Browse values</a>
          <a class="btn" href="#/trade">Trade calculator</a>
        </div>
        <div class="stats">
          ${[[pets.length, "Pets tracked"], [valued, "Values set"], [RARITIES.length, "Rarities"]]
            .map(([n, l], i) => `<div class="glass rise" style="animation-delay:${0.32 + i * 0.07}s"><b>${num(n)}</b><span>${l}</span></div>`).join("")}
        </div>
      </section>`;
  }

  // ---------- value list ----------
  function card(p, i, extra = "") {
    return `<div class="card glass rise" style="--c:${color(p.rarity)};animation-delay:${Math.min(i, 24) * 0.03}s" data-id="${esc(p.id)}" ${extra}>
      <img src="${img(p)}" alt="" loading="lazy">
      <h3>${esc(p.name)}</h3>
      <div class="meta"><span class="tag">${RARITY_NAME[p.rarity] || esc(p.rarity)}</span><span class="val">${num(p.v.value)}</span></div>
    </div>`;
  }
  function filtered(q, rarity) {
    q = q.trim().toLowerCase();
    return pets.filter((p) => (rarity === "all" || p.rarity === rarity) && (!q || p.name.toLowerCase().includes(q)));
  }
  function renderValues() {
    view.innerHTML = `
      <div class="list-head">
        <div><div class="eyebrow rise">${pets.length} pets</div><h1 class="title rise" style="animation-delay:.05s">Value List</h1></div>
        <label class="search rise" style="animation-delay:.1s">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" opacity=".6"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input id="q" placeholder="Search pets…" value="${esc(state.q)}" autocomplete="off">
        </label>
      </div>
      <div class="chips rise" style="animation-delay:.14s">
        ${["all", ...RARITIES].map((r) => `<button class="chip ${state.rarity === r ? "on" : ""}" data-r="${r}">${r === "all" ? "All" : RARITY_NAME[r]}</button>`).join("")}
      </div>
      <div id="results"></div>`;
    const draw = () => {
      const list = filtered(state.q, state.rarity);
      if (!list.length) return ($("#results").innerHTML = `<p class="empty">No pets match “${esc(state.q)}”.</p>`);
      let i = 0;
      $("#results").innerHTML = RARITIES.concat("other").map((r) => {
        const group = list.filter((p) => (r === "other" ? !RARITIES.includes(p.rarity) : p.rarity === r));
        if (!group.length) return "";
        return `<div class="group-title rise" style="--c:${color(r)}"><i></i>${RARITY_NAME[r] || "Other"} <small>${group.length}</small></div>
          <div class="grid">${group.map((p) => card(p, i++)).join("")}</div>`;
      }).join("");
    };
    draw();
    $("#q").addEventListener("input", (e) => { state.q = e.target.value; draw(); });
    view.querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => {
      state.rarity = b.dataset.r;
      view.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c === b));
      draw();
    }));
    $("#results").addEventListener("click", (e) => {
      const c = e.target.closest(".card");
      if (c) location.hash = "#/pet/" + encodeURIComponent(c.dataset.id);
    });
  }

  // ---------- pet page ----------
  function renderPet(id) {
    const p = byId[id];
    if (!p) return (view.innerHTML = `<a class="back" href="#/values">← Back to values</a><p class="empty">Pet not found.</p>`);
    const v = p.v, h = (v.history || []).filter((x) => typeof x.value === "number" && x.date).sort((a, b) => (a.date < b.date ? -1 : 1));
    let delta = "";
    if (h.length > 1) {
      const a = h[h.length - 2].value, b = h[h.length - 1].value, pct = a ? ((b - a) / a) * 100 : 0;
      delta = `<span class="delta ${b >= a ? "up" : "down"}">${b >= a ? "▲" : "▼"} ${Math.abs(pct).toFixed(1)}%</span>`;
    }
    const d = (i) => `style="animation-delay:${i * 0.06}s"`;
    view.innerHTML = `
      <a class="back rise" href="#/values">← Back to values</a>
      <div class="pet-top" style="--c:${color(p.rarity)}">
        <div class="pet-img glass rise"><img src="${img(p)}" alt="${esc(p.name)}"></div>
        <div class="pet-info">
          <span class="badge rise" ${d(1)}>${RARITY_NAME[p.rarity] || esc(p.rarity)}${p.origin ? " · " + esc(p.origin) : ""}</span>
          <h1 class="rise" ${d(2)}>${esc(p.name)}</h1>
          <div class="dates rise" ${d(3)}>
            <div class="glass"><span>Released on</span><b>${date(v.released)}</b></div>
            <div class="glass"><span>Last seen</span><b>${v.released && !v.lastSeen ? "Still available" : date(v.lastSeen)}</b></div>
          </div>
        </div>
      </div>
      <div class="stat-row">
        ${[["Value", num(v.value)], ["Exist Count", existSpan(p)],["Demand", v.demand ? esc(v.demand) : "—"], ["Updated", date(v.updated)]]
          .map(([l, val], i) => `<div class="stat glass rise" ${d(4 + i)}><span>${l}</span><b>${val}</b></div>`).join("")}
      </div>
      ${isEgg(p) ? "" : `<h2 class="section-title rise" ${d(7)}>Value by Version</h2>
      <div class="types vtypes glass rise" ${d(7)}>
        <div></div>${["No Potion", "Fly", "Ride", "Fly Ride"].map((l) => `<div class="th">${l}</div>`).join("")}
        ${[["Normal", ["np", "f", "r", "fr"]], ["Neon", ["n", "nf", "nr", "nfr"]], ["Mega Neon", ["m", "mf", "mr", "mfr"]]]
          .map(([gl, keys]) => `<div class="th row">${gl}</div>${keys.map((k) => `<div class="cell ${k === "fr" ? "main" : ""}">${num(variantValue(p, k))}</div>`).join("")}`).join("")}
      </div>`}
      ${isEgg(p) ? "" : `<h2 class="section-title rise" ${d(8)}>Exist Count by Type <span class="eyebrow"><span class="live-dot"></span>Live</span></h2>
      <div class="types glass rise" ${d(8)}>
        <div></div>${POTIONS.map(([, l]) => `<div class="th">${l}</div>`).join("")}
        ${GRADES.map(([g, gl]) => `<div class="th row">${gl}</div>${POTIONS.map(([c]) => `<div class="cell">${existSpan(p, `${p.id}|${g}${c}`)}</div>`).join("")}`).join("")}
      </div>`}
      <h2 class="section-title rise" ${d(8)}>Value Changes ${delta}</h2>
      <div class="chart glass rise" ${d(9)}>${h.length > 1 ? "" : `<p class="empty">No value history yet.</p>`}</div>
      ${(v.notes || []).length ? `<h2 class="section-title rise" ${d(10)}>Staff Notes</h2>
        <div class="notes">${v.notes.map((n, i) => `<div class="note glass rise" ${d(11 + i)}><h4>${esc(n.title)}</h4><p>${esc(n.text)}</p></div>`).join("")}</div>` : ""}`;
    if (h.length > 1) setTimeout(() => drawChart($(".chart"), h), 450);
  }

  let chartResize;
  function drawChart(box, h, still) {
    clearTimeout(chartResize);
    window.onresize = () => {
      clearTimeout(chartResize);
      chartResize = setTimeout(() => document.body.contains(box) && drawChart(box, h, true), 120);
    };
    box.classList.toggle("still", !!still);
    const W = Math.max(box.clientWidth - 40, 300), H = 280, L = 44, R = 16, T = 16, B = 28;
    const vals = h.map((x) => x.value), lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.15 || hi * 0.1 || 1;
    const min = Math.max(0, lo - pad), max = hi + pad;
    const X = (i) => L + (i * (W - L - R)) / (h.length - 1);
    const Y = (val) => T + (1 - (val - min) / (max - min)) * (H - T - B);
    const pts = h.map((x, i) => [X(i), Y(x.value)]);
    const ticks = [0, 1, 2, 3].map((i) => min + ((max - min) * i) / 3);
    const step = Math.ceil(h.length / 6);
    const segDur = 0.5;
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      ${ticks.map((t) => `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text class="axis" x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${Math.round(t).toLocaleString("en-US")}</text>`).join("")}
      ${h.map((x, i) => (i % step === 0 || i === h.length - 1 ? `<text class="axis" x="${X(i)}" y="${H - 6}" text-anchor="middle">${new Date(x.date + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}</text>` : "")).join("")}
      <path d="M${pts.map((p) => p.join(",")).join("L")}L${X(h.length - 1)},${H - B}L${L},${H - B}Z" fill="url(#fill)"/>`;
    for (let i = 1; i < pts.length; i++) {
      const [x1, y1] = pts[i - 1], [x2, y2] = pts[i], len = Math.hypot(x2 - x1, y2 - y1);
      const c = h[i].value >= h[i - 1].value ? "var(--up)" : "var(--down)";
      svg += `<line class="seg" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" style="--len:${len};animation-delay:${(i - 1) * segDur * 0.6}s;animation-duration:${segDur}s"/>`;
    }
    svg += pts.map(([x, y], i) => `<circle class="dot" cx="${x}" cy="${y}" r="4.5" fill="${i && h[i].value < h[i - 1].value ? "var(--down)" : "var(--up)"}" style="animation-delay:${Math.max(0, i - 1) * segDur * 0.6 + 0.2}s"/>`).join("");
    box.innerHTML = svg + `</svg><div class="tip"></div>`;
    const s = box.querySelector("svg"), tip = box.querySelector(".tip");
    s.addEventListener("mousemove", (e) => {
      const r = s.getBoundingClientRect(), mx = ((e.clientX - r.left) / r.width) * W;
      let i = 0;
      pts.forEach((p, j) => { if (Math.abs(p[0] - mx) < Math.abs(pts[i][0] - mx)) i = j; });
      tip.style.opacity = 1;
      tip.style.left = 20 + (pts[i][0] / W) * r.width + "px";
      tip.style.top = 20 + (pts[i][1] / H) * r.height + "px";
      tip.innerHTML = `<b>${h[i].value.toLocaleString("en-US")}</b>${date(h[i].date)}`;
    });
    s.addEventListener("mouseleave", () => (tip.style.opacity = 0));
  }

  // ---------- exist count ----------
  function renderExist() {
    view.innerHTML = `
      <div class="list-head">
        <div><div class="eyebrow rise"><span class="live-dot"></span>Live · updates every 10 seconds</div>
          <h1 class="title rise" style="animation-delay:.05s">Exist Count</h1></div>
        <div class="tools rise" style="animation-delay:.1s">
          <label class="sort">Sort by
            <select id="esort">${[["most", "Most exist"], ["least", "Fewest exist"], ["az", "A to Z"], ["za", "Z to A"]]
              .map(([v, l]) => `<option value="${v}" ${state.existSort === v ? "selected" : ""}>${l}</option>`).join("")}</select>
          </label>
          <label class="search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" opacity=".6"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input id="eq" placeholder="Search pets…" value="${esc(state.existQ)}" autocomplete="off">
          </label>
        </div>
      </div>
      <div class="glass total rise" style="animation-delay:.14s"><span>Pets in the game</span>
        <b data-exist="*" data-n="${live.counts ? totalExist() : ""}">${live.counts ? num(totalExist()) : "—"}</b></div>
      <div class="exist-list glass rise" style="animation-delay:.18s" id="elist"></div>`;
    sortExist(true);
    $("#eq").addEventListener("input", (e) => { state.existQ = e.target.value; sortExist(true); });
    $("#esort").addEventListener("change", (e) => { state.existSort = e.target.value; sortExist(true); });
    $("#elist").addEventListener("click", (e) => {
      const r = e.target.closest(".erow");
      if (r) location.hash = "#/pet/" + encodeURIComponent(r.dataset.id);
    });
  }
  // rebuilds the rows when searching; when only counts change it just reorders the existing rows
  function sortExist(rebuild) {
    const box = $("#elist");
    if (!box) return;
    const by = state.existSort || "most";
    const n = (p) => existOf(p) || 0;
    const list = filtered(state.existQ, "all").slice().sort((a, b) =>
      by === "az" ? a.name.localeCompare(b.name) :
      by === "za" ? b.name.localeCompare(a.name) :
      (by === "least" ? n(a) - n(b) : n(b) - n(a)) || rank(a.rarity) - rank(b.rarity) || a.name.localeCompare(b.name));
    if (rebuild) {
      box.innerHTML = list.length ? list.map((p, i) => `<div class="erow" data-id="${esc(p.id)}" style="--c:${color(p.rarity)}">
        <span class="rank">${i + 1}</span><img src="${img(p)}" alt="" loading="lazy">
        <span class="ename">${esc(p.name)}<small>${RARITY_NAME[p.rarity] || esc(p.rarity)}</small></span>
        <span class="ecount"><b>${existSpan(p)}</b>${isEgg(p) ? "" : `<small data-grades="${esc(p.id)}">${gradeLine(p.id)}</small>`}</span></div>`).join("") : `<p class="empty">No pets match “${esc(state.existQ)}”.</p>`;
      return;
    }
    const rows = Object.fromEntries([...box.querySelectorAll(".erow")].map((r) => [r.dataset.id, r]));
    list.forEach((p, i) => { const r = rows[p.id]; if (r) { r.querySelector(".rank").textContent = i + 1; box.appendChild(r); } });
  }

  // ---------- value changes ----------
  // Every value change (from each pet's graph points) and demand change (demandHistory), newest first.
  const DEMANDS = ["Terrible", "Low", "Medium", "High", "Very High", "Insane"];
  const ARROW = {
    up: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>`,
    down: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>`,
  };
  function allChanges() {
    const list = [];
    for (const p of pets) {
      const h = (p.v.history || []).filter((x) => typeof x.value === "number" && x.date).sort((a, b) => (a.date < b.date ? -1 : 1));
      for (let i = 1; i < h.length; i++) {
        const a = h[i - 1].value, b = h[i].value;
        if (a === b || a <= 0) continue; // a first value (from 0) isn't a change
        list.push({ p, kind: "value", date: h[i].date, from: a, to: b, up: b > a, pct: ((b - a) / a) * 100 });
      }
      const d = (p.v.demandHistory || []).filter((x) => x.date && x.demand).sort((a, b) => (a.date < b.date ? -1 : 1));
      for (let i = 1; i < d.length; i++) {
        const a = DEMANDS.indexOf(d[i - 1].demand), b = DEMANDS.indexOf(d[i].demand);
        if (d[i].demand === d[i - 1].demand) continue;
        list.push({ p, kind: "demand", date: d[i].date, from: d[i - 1].demand, to: d[i].demand, up: b > a });
      }
    }
    return list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : Math.abs(b.pct || 0) - Math.abs(a.pct || 0)));
  }
  function renderChanges() {
    const all = allChanges();
    const ups = all.filter((c) => c.up).length;
    view.innerHTML = `
      <div class="list-head">
        <div><div class="eyebrow rise">${num(all.length)} changes</div><h1 class="title rise" style="animation-delay:.05s">Value Changes</h1></div>
        <label class="search rise" style="animation-delay:.1s">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" opacity=".6"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input id="cq" placeholder="Search pets…" value="${esc(state.changeQ || "")}" autocomplete="off">
        </label>
      </div>
      <div class="csummary">
        <div class="glass rise" style="animation-delay:.12s"><span class="arrow up">${ARROW.up}</span><div><b>${num(ups)}</b><span>Went up</span></div></div>
        <div class="glass rise" style="animation-delay:.16s"><span class="arrow down">${ARROW.down}</span><div><b>${num(all.length - ups)}</b><span>Went down</span></div></div>
        <div class="glass rise" style="animation-delay:.2s"><span class="arrow up demand">${ARROW.up}</span><div><b>${num(all.filter((c) => c.kind === "demand").length)}</b><span>Demand changes</span></div></div>
      </div>
      <div class="chips rise" style="animation-delay:.22s">
        ${[["all", "All"], ["value", "Value"], ["demand", "Demand"], ["up", "Went up"], ["down", "Went down"]]
          .map(([k, l]) => `<button class="chip ${(state.changeF || "all") === k ? "on" : ""}" data-f="${k}">${l}</button>`).join("")}
      </div>
      <div class="changes glass rise" style="animation-delay:.26s" id="clist"></div>`;
    const draw = () => {
      const q = (state.changeQ || "").trim().toLowerCase(), f = state.changeF || "all";
      const list = all.filter((c) => (!q || c.p.name.toLowerCase().includes(q)) &&
        (f === "all" || f === c.kind || (f === "up" && c.up) || (f === "down" && !c.up)));
      $("#clist").innerHTML = list.length ? list.slice(0, 400).map((c) => `
        <div class="crow" data-id="${esc(c.p.id)}" style="--c:${color(c.p.rarity)}">
          <span class="arrow ${c.up ? "up" : "down"} ${c.kind === "demand" ? "demand" : ""}">${ARROW[c.up ? "up" : "down"]}</span>
          <img src="${img(c.p)}" alt="" loading="lazy">
          <span class="cname">${esc(c.p.name)}<small><span class="kind-tag">${c.kind === "value" ? "Value" : "Demand"}</span>${
            c.kind === "value" ? `${num(c.from)} → <b>${num(c.to)}</b>` : `${esc(c.from)} → <b>${esc(c.to)}</b>`}</small></span>
          <span class="cdate">${date(c.date)}</span>
          <span class="cmove ${c.up ? "up" : "down"}">${c.kind === "value"
            ? `<span>${c.up ? "+" : "−"}${num(Math.abs(Math.round((c.to - c.from) * 100) / 100))}</span><span class="pct">${c.up ? "▲" : "▼"} ${Math.abs(c.pct).toFixed(1)}%</span>`
            : `<span>${esc(c.to)}</span><span class="pct">${c.up ? "▲ Demand up" : "▼ Demand down"}</span>`}</span>
        </div>`).join("") : `<p class="empty">No changes${q ? ` for “${esc(q)}”` : ""} yet.</p>`;
    };
    draw();
    $("#cq").addEventListener("input", (e) => { state.changeQ = e.target.value; draw(); });
    view.querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => {
      state.changeF = b.dataset.f;
      view.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c === b));
      draw();
    }));
    $("#clist").addEventListener("click", (e) => {
      const r = e.target.closest(".crow");
      if (r) location.hash = "#/pet/" + encodeURIComponent(r.dataset.id);
    });
  }

  // ---------- trade calculator ----------
  // A side shows 9 slots, and 18 once the first 9 are full. Each slot is a pet + one of its 12 versions.
  const MAX_SLOTS = 18;
  function renderTrade() {
    const total = (side) => state.trade[side].reduce((s, it) => s + (variantValue(byId[it.id], it.vr) || 0), 0);
    const side = (key, label, i) => {
      const list = state.trade[key], slots = list.length >= 9 ? MAX_SLOTS : 9;
      return `
      <div class="side glass rise" style="animation-delay:${i * 0.08}s">
        <div class="side-head"><span class="eyebrow">${label} · ${list.length}/${slots}</span><b>${num(round2(total(key)))}</b></div>
        <div class="slots ${slots > 9 ? "big" : ""}">${Array.from({ length: slots }, (_, n) => {
          const it = list[n], p = it && byId[it.id];
          return p ? `<div class="slot filled" data-side="${key}" data-n="${n}" title="Remove ${esc(p.name)} (${esc(variantName(it.vr))})"><img src="${img(p)}" alt=""><span class="vtag ${it.vr[0] === "m" ? "mega" : it.vr[0] === "n" && it.vr !== "np" ? "neon" : ""}">${esc(variantShort(it.vr))}</span><small>${num(variantValue(p, it.vr))}</small></div>`
                   : `<div class="slot" data-side="${key}" data-n="${n}">+</div>`;
        }).join("")}</div>
      </div>`;
    };
    const a = total("you"), b = total("them");
    const verdict = !a && !b ? ["—", ""] : b > a * 1.05 ? ["WIN", "win"] : b < a * 0.95 ? ["LOSE", "lose"] : ["FAIR", ""];
    view.innerHTML = `
      <div class="eyebrow rise">Compare offers</div><h1 class="title rise" style="animation-delay:.05s">Trade Calculator</h1>
      <div class="trade">
        ${side("you", "You give", 1)}
        <div class="verdict glass rise ${verdict[1]}" style="animation-delay:.2s"><span class="eyebrow">Result</span><b>${verdict[0]}</b><span class="eyebrow">${a || b ? (b - a >= 0 ? "+" : "") + num(b - a) : ""}</span></div>
        ${side("them", "You get", 2)}
      </div>`;
    view.querySelectorAll(".slot").forEach((el) => el.addEventListener("click", () => {
      const list = state.trade[el.dataset.side];
      if (el.classList.contains("filled")) { list.splice(+el.dataset.n, 1); rerender(); }
      else if (list.length < MAX_SLOTS) openPicker((id, vr) => { list.push({ id, vr }); rerender(); });
    }));
    function rerender() { const y = scrollY; renderTrade(); view.querySelectorAll(".rise").forEach((e) => (e.style.animation = "none", e.style.opacity = 1, e.style.transform = "none")); scrollTo(0, y); }
  }
  // Pick a pet, then which version of it (No Potion ... Mega Fly Ride) with each version's value.
  function openPicker(onPick) {
    const wrap = document.createElement("div");
    wrap.className = "picker";
    wrap.innerHTML = `<div class="panel glass"><label class="search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" opacity=".6"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input placeholder="Search pets…" autocomplete="off"></label><div class="grid"></div></div>`;
    document.body.appendChild(wrap);
    const panel = $(".panel", wrap), input = $("input", wrap), grid = $(".grid", wrap);
    const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey); };
    const draw = () => (grid.innerHTML = filtered(input.value, "all").slice(0, 80).map((p, i) => card(p, i)).join(""));
    const choose = (p) => {
      const list = isEgg(p) ? [["np", "Egg"]] : VARIANTS;
      panel.innerHTML = `
        <div class="vhead"><button class="btn small" data-back>← Back</button>
          <img src="${img(p)}" alt=""><div><b>${esc(p.name)}</b><span class="eyebrow">Pick a version</span></div></div>
        <div class="vgrid">${list.map(([k, l]) => `<button class="vbtn ${k[0] === "m" ? "mega" : k[0] === "n" && k !== "np" ? "neon" : ""}" data-vr="${k}">
          <span>${esc(l)}</span><b>${num(variantValue(p, k))}</b></button>`).join("")}</div>`;
      panel.querySelector("[data-back]").addEventListener("click", (e) => { e.stopPropagation(); reset(); });
      panel.querySelectorAll(".vbtn").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); onPick(p.id, b.dataset.vr); close(); }));
    };
    const reset = () => {
      panel.innerHTML = `<label class="search"><input placeholder="Search pets…" autocomplete="off"></label><div class="grid"></div>`;
      const i2 = $("input", panel), g2 = $(".grid", panel);
      const d2 = () => (g2.innerHTML = filtered(i2.value, "all").slice(0, 80).map((p, i) => card(p, i)).join(""));
      d2(); i2.focus(); i2.addEventListener("input", d2);
    };
    draw();
    input.focus();
    input.addEventListener("input", draw);
    wrap.addEventListener("click", (e) => {
      const c = e.target.closest(".card");
      if (c) choose(byId[c.dataset.id]);
      else if (e.target === wrap) close();
    });
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
  }

  // ---------- about ----------
  function renderAbout() {
    view.innerHTML = `<div class="about">
      <div class="eyebrow rise">Who we are</div>
      <h1 class="title rise" style="animation-delay:.05s">About Us</h1>
      <div class="glass rise" style="animation-delay:.1s"><p>${esc(SITE.about || "")}</p></div>
      <div class="glass rise" style="animation-delay:.16s"><p>Values are a guide, not a rule: 1 Frost Dragon (Fly Ride) = 100. Always trade at your own risk.</p></div>
    </div>`;
  }

  // ---------- admin panel (#/admin) ----------
  const admin = { sel: null, auto: true, dirty: false };
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  window.addEventListener("beforeunload", (e) => { if (admin.dirty) e.preventDefault(); });

  function fileText() {
    const clean = {};
    Object.keys(VALUES).sort().forEach((k) => {
      const v = { ...VALUES[k] };
      if (v.history) v.history = v.history.filter((x) => x.date && typeof x.value === "number").sort((a, b) => (a.date < b.date ? -1 : 1));
      if (v.notes) v.notes = v.notes.filter((n) => (n.title || "").trim() || (n.text || "").trim());
      Object.keys(v).forEach((f) => { if (v[f] === "" || v[f] == null || (Array.isArray(v[f]) && !v[f].length)) delete v[f]; });
      if (Object.keys(v).length) clean[k] = v;
    });
    return "// STAFF FILE: written by the admin panel (open the site at #/admin). You can still edit it by hand.\n\n" +
      `window.SITE = ${JSON.stringify(SITE, null, 2)};\n\nwindow.VALUES = ${JSON.stringify(clean, null, 2)};\n`;
  }
  function setStatus(t) { const s = $("#status"); if (s) s.textContent = t; }
  function dirty() { admin.dirty = true; setStatus("Unsaved changes"); }
  async function saveAll() {
    const text = fileText();
    try {
      const r = await fetch("api/save", { method: "POST", headers: { "Content-Type": "text/plain" }, body: text });
      if (!r.ok) throw new Error();
      admin.dirty = false;
      setStatus("Saved ✓ " + new Date().toLocaleTimeString());
    } catch {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
      a.download = "values.js";
      a.click();
      admin.dirty = false;
      setStatus("Downloaded values.js: put it in the data folder");
    }
  }

  function renderAdmin() {
    view.innerHTML = `
      <div class="admin-head">
        <div><div class="eyebrow rise">Staff only</div><h1 class="title rise" style="animation-delay:.05s">Admin Panel</h1></div>
        <div class="admin-actions rise" style="animation-delay:.1s"><span id="status" class="eyebrow">${admin.dirty ? "Unsaved changes" : ""}</span><button class="btn primary" id="save">Save changes</button></div>
      </div>
      <div class="admin">
        <aside class="glass admin-list rise" style="animation-delay:.12s">
          <label class="search"><input id="aq" placeholder="Search pets…" autocomplete="off"></label>
          <div id="alist"></div>
        </aside>
        <section id="editor"></section>
      </div>`;
    const drawList = () => {
      $("#alist").innerHTML = `<div class="arow site publish ${admin.sel === "__publish" ? "on" : ""}" data-id="__publish">⬆ Publish / upload values</div>` +
        `<div class="arow site ${admin.sel === "__site" ? "on" : ""}" data-id="__site">⚙ Site settings</div>` +
        filtered($("#aq").value, "all").map((p) => `<div class="arow ${admin.sel === p.id ? "on" : ""}" data-id="${esc(p.id)}">
          <img src="${img(p)}" loading="lazy" alt=""><span>${esc(p.name)}</span><b>${num((VALUES[p.id] || {}).value)}</b></div>`).join("");
    };
    drawList();
    $("#aq").addEventListener("input", drawList);
    $("#alist").addEventListener("click", (e) => { const r = e.target.closest(".arow"); if (r) renderEditor(r.dataset.id); });
    $("#save").addEventListener("click", saveAll);
    renderEditor(admin.sel);
  }

  // ---------- publish to GitHub from the admin panel ----------
  // Writes data/values.js in the site's GitHub repo with the GitHub API, so values go live without
  // opening GitHub. Needs a fine-grained token with "Contents: Read and write" on that repo only.
  // The token stays in this browser (only if "Remember" is ticked) and is never put in the site's files.
  const GH = {
    get repo() { return localStorage.getItem("gh_repo") || "exacaca/values"; },
    get branch() { return localStorage.getItem("gh_branch") || "main"; },
    token: sessionStorage.getItem("gh_token") || localStorage.getItem("gh_token") || "",
  };
  const b64 = (text) => {
    const bytes = new TextEncoder().encode(text);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  // reads window.SITE / window.VALUES out of a values.js file without running it
  function parseValuesFile(text) {
    const grab = (name) => {
      const m = text.match(new RegExp("window\\." + name + "\\s*=\\s*"));
      if (!m) return null;
      const start = m.index + m[0].length;
      let depth = 0, inStr = false, esc2 = false;
      for (let i = start; i < text.length; i++) {
        const c = text[i];
        if (inStr) { if (esc2) esc2 = false; else if (c === "\\") esc2 = true; else if (c === '"') inStr = false; continue; }
        if (c === '"') inStr = true;
        else if (c === "{") depth++;
        else if (c === "}" && --depth === 0) return JSON.parse(text.slice(start, i + 1));
      }
      return null;
    };
    const values = grab("VALUES"), site = grab("SITE");
    if (!values || typeof values !== "object") throw new Error("This file has no window.VALUES.");
    return { values, site };
  }
  async function ghPublish(text, message) {
    if (!GH.token) throw new Error("Paste your GitHub token first.");
    const url = `https://api.github.com/repos/${GH.repo}/contents/data/values.js`;
    const headers = { Authorization: "Bearer " + GH.token, Accept: "application/vnd.github+json" };
    const cur = await fetch(`${url}?ref=${encodeURIComponent(GH.branch)}`, { headers, cache: "no-store" });
    if (cur.status === 401) throw new Error("GitHub refused the token (expired or wrong).");
    const sha = cur.ok ? (await cur.json()).sha : undefined;
    const r = await fetch(url, { method: "PUT", headers, body: JSON.stringify({ message, content: b64(text), sha, branch: GH.branch }) });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      throw new Error(`GitHub said ${r.status}: ${e.message || "error"}${r.status === 403 || r.status === 404 ? " (does the token have Contents: Read and write on " + GH.repo + "?)" : ""}`);
    }
    return (await r.json()).commit;
  }
  function applyValues(parsed) {
    for (const k of Object.keys(VALUES)) delete VALUES[k];
    Object.assign(VALUES, parsed.values);
    if (parsed.site) Object.assign(SITE, parsed.site);
    pets.forEach((p) => (p.v = VALUES[p.id] || {}));
  }
  function renderPublish(ed) {
    ed.innerHTML = `<div class="glass ed rise">
      <h2>Publish values</h2>
      <p class="hint">Puts <b>data/values.js</b> on the live website straight from here. It's live about a minute later.</p>
      <h3>1. GitHub access <small>one time</small></h3>
      <div class="fields">
        <label class="field"><span>Repository</span><input id="ghrepo" value="${esc(GH.repo)}"></label>
        <label class="field"><span>Branch</span><input id="ghbranch" value="${esc(GH.branch)}"></label>
        <label class="field wide"><span>Token</span><input id="ghtoken" type="password" placeholder="github_pat_…" value="${esc(GH.token)}" autocomplete="off"></label>
      </div>
      <label class="check"><input type="checkbox" id="ghremember" ${localStorage.getItem("gh_token") ? "checked" : ""}> Remember the token on this device</label>
      <p class="hint">Make it at GitHub → Settings → Developer settings → Fine-grained tokens: only this repository, permission <b>Contents: Read and write</b>. Never share it.</p>
      <h3>2. Upload a values file</h3>
      <p class="hint">Pick the values.js file you got (for example the daily update). It's checked, shown here, and published.</p>
      <div class="upload"><input type="file" id="ghfile" accept=".js,text/javascript"><button class="btn primary" id="ghup">Upload & publish</button></div>
      <h3>Or publish the changes made in this panel</h3>
      <button class="btn" id="ghpub">Publish my changes</button>
      <p id="ghstatus" class="ghstatus"></p>
    </div>`;
    const status = (t, kind = "") => { const s = $("#ghstatus"); s.textContent = t; s.className = "ghstatus " + kind; };
    const saveAccess = () => {
      localStorage.setItem("gh_repo", $("#ghrepo").value.trim() || "exacaca/values");
      localStorage.setItem("gh_branch", $("#ghbranch").value.trim() || "main");
      GH.token = $("#ghtoken").value.trim();
      sessionStorage.setItem("gh_token", GH.token);
      if ($("#ghremember").checked) localStorage.setItem("gh_token", GH.token); else localStorage.removeItem("gh_token");
    };
    ["#ghrepo", "#ghbranch", "#ghtoken", "#ghremember"].forEach((s) => $(s).addEventListener("change", saveAccess));
    $("#ghup").addEventListener("click", async () => {
      saveAccess();
      const file = $("#ghfile").files[0];
      if (!file) return status("Pick a values.js file first.", "bad");
      try {
        const text = await file.text();
        if (!text.startsWith("//")) throw new Error("That doesn't look like a values.js file.");
        const parsed = parseValuesFile(text);
        const n = Object.keys(parsed.values).length;
        status(`Publishing ${n} pet values…`);
        const commit = await ghPublish(text, `Update values (${n} pets) from the admin panel`);
        applyValues(parsed);
        admin.dirty = false;
        status(`Published ✓ ${n} pet values (commit ${commit.sha.slice(0, 7)}). The live site updates in about a minute.`, "good");
      } catch (e) { status(e.message, "bad"); }
    });
    $("#ghpub").addEventListener("click", async () => {
      saveAccess();
      try {
        status("Publishing…");
        const commit = await ghPublish(fileText(), "Update values from the admin panel");
        admin.dirty = false;
        status(`Published ✓ (commit ${commit.sha.slice(0, 7)}). The live site updates in about a minute.`, "good");
      } catch (e) { status(e.message, "bad"); }
    });
  }

  function renderEditor(id) {
    const ed = $("#editor");
    admin.sel = id;
    document.querySelectorAll(".arow").forEach((r) => r.classList.toggle("on", r.dataset.id === id));
    const row = (pid) => { const b = document.querySelector(`.arow[data-id="${CSS.escape(pid)}"] b`); if (b) b.innerHTML = num((VALUES[pid] || {}).value); };

    if (id === "__publish") return renderPublish(ed);
    if (id === "__site") {
      const labels = { brand: "Brand name", tagline: "Home page text", about: "About Us text" };
      ed.innerHTML = `<div class="glass ed rise"><h2>Site settings</h2>${Object.keys(labels).map((k) =>
        `<label class="field"><span>${labels[k]}</span><textarea data-s="${k}" rows="${k === "brand" ? 1 : 3}">${esc(SITE[k])}</textarea></label>`).join("")}</div>`;
      ed.querySelectorAll("[data-s]").forEach((t) => t.addEventListener("input", () => {
        SITE[t.dataset.s] = t.value;
        if (t.dataset.s === "brand") $("#brand").textContent = t.value;
        dirty();
      }));
      return;
    }
    const p = byId[id];
    if (!p) return (ed.innerHTML = `<div class="glass ed"><p class="empty">Pick a pet on the left to edit it.</p></div>`);

    const v = VALUES[id] || {};
    const cur = () => VALUES[id] || (p.v = VALUES[id] = {});
    const f = (label, k, type, extra = "") => `<label class="field"><span>${label}</span><input data-k="${k}" type="${type}" value="${esc(v[k] ?? "")}" ${extra}></label>`;
    ed.innerHTML = `<div class="glass ed rise" style="--c:${color(p.rarity)}">
      <div class="ed-top"><img src="${img(p)}" alt="">
        <div><span class="badge">${RARITY_NAME[p.rarity] || esc(p.rarity)}</span><h2>${esc(p.name)}</h2><a class="link" href="#/pet/${encodeURIComponent(id)}">View page →</a></div></div>
      <div class="fields">
        ${f("Value", "value", "number", 'min="0" step="any"')}${f("Demand", "demand", "text", 'list="demands" placeholder="e.g. High"')}
        ${f("Updated", "updated", "date")}${f("Released on", "released", "date")}${f("Last seen", "lastSeen", "date")}
      </div>
      ${isEgg(p) ? "" : `<h3>Value by version <small>Fly Ride is the main value shown on the list</small></h3>
      <div class="vfields">${VARIANTS.map(([k, l]) => `<label class="field"><span>${l}</span><input data-vk="${k}" type="number" min="0" step="any" value="${esc((v.variants || {})[k] ?? (k === "fr" ? v.value ?? "" : ""))}"></label>`).join("")}</div>`}
      <datalist id="demands">${["Terrible", "Low", "Medium", "High", "Very High", "Insane"].map((d) => `<option value="${d}">`).join("")}</datalist>
      <label class="check"><input type="checkbox" id="auto" ${admin.auto ? "checked" : ""}> When I change the value, add it to the graph and set Updated to today</label>
      <h3>Value history <small>each line is a point on the graph</small></h3><div id="hist"></div>
      <button class="btn small" id="addh">+ Add point</button>
      <h3>Staff notes</h3><div id="notes"></div>
      <button class="btn small" id="addn">+ Add note</button>
      <div class="ed-foot"><button class="btn small danger" id="clr">Clear this pet</button></div>
    </div>`;

    const drawHist = () => {
      const h = (VALUES[id] || {}).history || [];
      $("#hist").innerHTML = h.length ? h.map((x, i) => `<div class="hrow">
        <input type="date" data-i="${i}" data-f="date" value="${esc(x.date)}">
        <input type="number" step="any" data-i="${i}" data-f="value" value="${esc(x.value)}">
        <button class="x" data-i="${i}" title="Remove">×</button></div>`).join("") : `<p class="hint">No points yet.</p>`;
    };
    const drawNotes = () => {
      const n = (VALUES[id] || {}).notes || [];
      $("#notes").innerHTML = n.length ? n.map((x, i) => `<div class="nrow"><div>
        <input data-i="${i}" data-f="title" placeholder="Note title" value="${esc(x.title)}">
        <textarea data-i="${i}" data-f="text" rows="2" placeholder="Note description">${esc(x.text)}</textarea></div>
        <button class="x" data-i="${i}" title="Remove">×</button></div>`).join("") : `<p class="hint">No notes yet.</p>`;
    };
    drawHist();
    drawNotes();

    ed.querySelectorAll("[data-k]").forEach((inp) => inp.addEventListener("change", () => {
      const k = inp.dataset.k, o = cur();
      let val = inp.value.trim();
      if (inp.type === "number" && val !== "") val = Number(val);
      if (val === "") delete o[k]; else o[k] = val;
      // demand changes go in demandHistory so they show on the Value Changes page
      if (k === "demand" && val !== "") {
        const dh = (o.demandHistory = o.demandHistory || []), last = dh[dh.length - 1], t = today();
        if (last && last.date === t) last.demand = val;
        else if (!last || last.demand !== val) dh.push({ date: t, demand: val });
      }
      if (k === "value" && val !== "") {
        o.variants = o.variants || {};
        o.variants.fr = val;
        const fr = ed.querySelector('[data-vk="fr"]');
        if (fr) fr.value = val;
      }
      if (k === "value" && val !== "" && admin.auto) {
        const h = (o.history = o.history || []), last = h[h.length - 1], t = today();
        if (last && last.date === t) last.value = val;
        else if (!last || last.value !== val) h.push({ date: t, value: val });
        o.updated = t;
        ed.querySelector('[data-k="updated"]').value = t;
        drawHist();
      }
      row(id);
      dirty();
    }));
    // version values; Fly Ride also sets the main value (and its graph point)
    ed.querySelectorAll("[data-vk]").forEach((inp) => inp.addEventListener("change", () => {
      const o = cur(), k = inp.dataset.vk, val = inp.value.trim();
      o.variants = o.variants || {};
      if (val === "") delete o.variants[k]; else o.variants[k] = Number(val);
      if (!Object.keys(o.variants).length) delete o.variants;
      if (k === "fr" && val !== "") {
        const main = ed.querySelector('[data-k="value"]');
        main.value = val;
        main.dispatchEvent(new Event("change"));
      }
      dirty();
    }));
    $("#auto").addEventListener("change", (e) => (admin.auto = e.target.checked));

    const list = (key) => (e) => {
      const i = +e.target.dataset.i, arr = cur()[key];
      if (!arr || isNaN(i)) return;
      if (e.type === "click" && e.target.classList.contains("x")) {
        arr.splice(i, 1);
        key === "history" ? drawHist() : drawNotes();
        dirty();
      } else if (e.type !== "click" && e.target.dataset.f) {
        const fld = e.target.dataset.f;
        arr[i][fld] = fld === "value" ? Number(e.target.value) : e.target.value;
        dirty();
      }
    };
    ["click", "input"].forEach((t) => { $("#hist").addEventListener(t, list("history")); $("#notes").addEventListener(t, list("notes")); });
    $("#addh").addEventListener("click", () => {
      const o = cur();
      (o.history = o.history || []).push({ date: today(), value: typeof o.value === "number" ? o.value : 0 });
      drawHist();
      dirty();
    });
    $("#addn").addEventListener("click", () => {
      const o = cur();
      (o.notes = o.notes || []).push({ title: "", text: "" });
      drawNotes();
      $("#notes .nrow:last-child input").focus();
      dirty();
    });
    $("#clr").addEventListener("click", () => {
      if (!confirm(`Clear every value, graph point and note for ${p.name}?`)) return;
      delete VALUES[id];
      p.v = {};
      renderEditor(id);
      row(id);
      dirty();
    });
  }

  route();
})();
