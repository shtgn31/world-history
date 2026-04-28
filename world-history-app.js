/* ============================================================
 * world-history-app.js
 * Horizontal timeline: regions = rows, time periods = columns.
 * Event boxes span across columns based on startYear and endYear.
 * ============================================================ */

(function () {
  const { REGIONS, THEMES, ROWS, EVENTS, LINKS } = window.WH_DATA;

  const state = {
    selectedId: "renaissance",
    hiddenRegions: new Set(),
    activeThemes: new Set(),
    showLinks: true,
    showDates: true,
    highlightCurrent: true,
    search: ""
  };

  const byId = (id) => document.getElementById(id);
  const eventById = (id) => EVENTS.find((e) => e.id === id);
  const regionById = (id) => REGIONS.find((r) => r.id === id);
  const themeById = (id) => THEMES.find((t) => t.id === id);

  const ZOOM_MIN = 0.35;
  const ZOOM_MAX = 2.5;
  const ZOOM_STEP = 0.1;
  const BASE_COL = 100;
  let zoomLevel = 1;

  function yearToRow(year) {
    if (year < -1000) return 0;
    if (year < 0) return 1;
    if (year >= 2000) return ROWS.length - 1;
    return 2 + Math.floor(year / 100);
  }

  function estimateEndYear(ev) {
    if (typeof ev.endYear === "number") return ev.endYear;

    const label = ev.dateLabel || "";

    const centuryRange = label.match(/(\d+)\s*〜\s*(\d+)\s*世紀/);
    if (centuryRange) return parseInt(centuryRange[2], 10) * 100;

    const centurySingle = label.match(/(\d+)\s*世紀/);
    if (centurySingle && label.includes("〜")) {
      return parseInt(centurySingle[1], 10) * 100;
    }

    const yearRange = label.match(/(\d{3,4})\s*年?\s*〜\s*(\d{3,4})/);
    if (yearRange) return parseInt(yearRange[2], 10);

    if (label.includes("〜")) return 2026;

    return ev.startYear;
  }

  function eventVisible(ev) {
    if (state.activeThemes.size > 0) {
      if (!ev.themes || !ev.themes.some((t) => state.activeThemes.has(t))) return false;
    }

    if (state.search) {
      const s = state.search;
      const hit =
        (ev.titleJa || "").toLowerCase().includes(s) ||
        (ev.titleEn || "").toLowerCase().includes(s) ||
        (ev.summaryJa || "").toLowerCase().includes(s) ||
        (ev.summaryEn || "").toLowerCase().includes(s);
      if (!hit) return false;
    }

    return true;
  }

  function assignLanes(events) {
    const sorted = [...events].sort((a, b) => a.startCol - b.startCol);
    const laneEnds = [];

    sorted.forEach((ev) => {
      let lane = 0;
      while (laneEnds[lane] !== undefined && ev.startCol <= laneEnds[lane]) {
        lane++;
      }
      ev.lane = lane;
      laneEnds[lane] = ev.endCol;
    });

    return {
      events: sorted,
      laneCount: Math.max(1, laneEnds.length)
    };
  }

  function renderHeader() {
    const input = byId("search-input");
    if (!input) return;

    input.addEventListener("input", (e) => {
      state.search = e.target.value.trim().toLowerCase();
      renderTimeline();
    });
  }

  function initToggles() {
    function wire(id, key, onChangeFn) {
      const el = byId(id);
      if (!el) return;

      el.classList.toggle("on", !!state[key]);

      el.addEventListener("click", () => {
        state[key] = !state[key];
        el.classList.toggle("on", state[key]);
        onChangeFn();
      });
    }

    wire("toggle-links", "showLinks", renderLinkLayer);
    wire("toggle-dates", "showDates", renderTimeline);
    wire("toggle-highlight", "highlightCurrent", renderTimeline);
  }

  function initThemeMenu() {
    const btn = byId("btn-theme-menu");
    const dropdown = byId("theme-dropdown");
    if (!btn || !dropdown) return;

    dropdown.innerHTML = THEMES.map((t) => `
      <div class="theme-menu-item" data-theme-id="${t.id}">
        <span>${t.icon} ${t.nameJa}</span>
        <div class="toggle-sw${state.activeThemes.has(t.id) ? " on" : ""}" data-sw="${t.id}"></div>
      </div>
    `).join("");

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      dropdown.hidden = !dropdown.hidden;
    });

    dropdown.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = e.target.closest("[data-theme-id]");
      if (!item) return;

      const id = item.dataset.themeId;
      if (state.activeThemes.has(id)) state.activeThemes.delete(id);
      else state.activeThemes.add(id);

      dropdown.querySelectorAll("[data-sw]").forEach((sw) => {
        sw.classList.toggle("on", state.activeThemes.has(sw.dataset.sw));
      });

      btn.classList.toggle("active", state.activeThemes.size > 0);
      renderTimeline();
    });

    document.addEventListener("click", () => {
      dropdown.hidden = true;
    });
  }

  function renderTimeline() {
    const grid = byId("timeline-grid");
    if (!grid) return;

    grid.innerHTML = "";

    const visibleRegions = REGIONS.filter((r) => !state.hiddenRegions.has(r.id));
    const colW = Math.round(BASE_COL * zoomLevel);

    const regionLayouts = visibleRegions.map((region) => {
      const regionEvents = EVENTS
        .filter((ev) => ev.region === region.id && eventVisible(ev))
        .map((ev) => {
          const startCol = yearToRow(ev.startYear);
          const endCol = Math.max(startCol, yearToRow(estimateEndYear(ev)));
          return { ...ev, startCol, endCol };
        });

      const layout = assignLanes(regionEvents);
      return { region, ...layout };
    });

    const rowHeights = regionLayouts.map((layout) => {
      return `${Math.max(86, 34 + layout.laneCount * 64)}px`;
    });

    grid.style.setProperty("--col-width", colW + "px");
    grid.style.gridTemplateColumns = `160px repeat(${ROWS.length}, minmax(var(--col-width), 1fr))`;
    grid.style.gridTemplateRows = `58px ${rowHeights.join(" ")}`;
    grid.style.minWidth = 160 + ROWS.length * colW + "px";

    const corner = document.createElement("div");
    corner.className = "col-header col-corner";
    corner.style.gridColumn = "1";
    corner.style.gridRow = "1";
    corner.innerHTML = `<div class="corner-text">地域 / 時代</div>`;
    grid.appendChild(corner);

    ROWS.forEach((row, colIdx) => {
      const head = document.createElement("div");
      const isCurrent = row.current && state.highlightCurrent;
      head.className = "col-header" + (isCurrent ? " is-current" : "");
      head.style.gridColumn = String(colIdx + 2);
      head.style.gridRow = "1";
      head.innerHTML = `
        <div class="time-label">${row.label.replace(/\n/g, "<br>")}</div>
        ${isCurrent ? '<div class="now-pill">現在</div>' : ""}
      `;
      grid.appendChild(head);
    });

    regionLayouts.forEach((layout, regionIdx) => {
      const region = layout.region;
      const gridRow = regionIdx + 2;

      const rowHead = document.createElement("div");
      rowHead.className = "row-header";
      rowHead.style.gridColumn = "1";
      rowHead.style.gridRow = String(gridRow);
      rowHead.style.setProperty("--region-color", region.color);
      rowHead.innerHTML = `
        <div class="rh-icon">${region.icon}</div>
        <div class="rh-text">
          <div class="rh-name-ja">${region.nameJa}</div>
          <div class="rh-name-en">${region.nameEn}</div>
        </div>
      `;
      grid.appendChild(rowHead);

      ROWS.forEach((row, colIdx) => {
        const cell = document.createElement("div");
        const isCurrent = row.current && state.highlightCurrent;
        cell.className = "cell" + (isCurrent ? " cell-current" : "");
        cell.style.gridColumn = String(colIdx + 2);
        cell.style.gridRow = String(gridRow);
        cell.style.setProperty("--region-color", region.color);
        cell.style.setProperty("--region-bg", `var(--c-${region.id}-bg)`);
        grid.appendChild(cell);
      });

      layout.events.forEach((ev) => {
        const card = buildCard(ev, region);
        card.style.gridColumn = `${ev.startCol + 2} / ${ev.endCol + 3}`;
        card.style.gridRow = String(gridRow);
        card.style.alignSelf = "start";
        card.style.marginTop = `${14 + ev.lane * 60}px`;
        card.style.zIndex = "5";
        grid.appendChild(card);
      });
    });

    requestAnimationFrame(renderLinkLayer);
  }

  function buildCard(ev, region) {
    const card = document.createElement("div");
    card.className = "event-card" + (ev.id === state.selectedId ? " is-active" : "");
    card.dataset.eventId = ev.id;

    card.style.setProperty("--region-color", region.color);
    card.style.setProperty("--region-bg", `var(--c-${region.id}-bg)`);

    card.innerHTML = `
      ${ev.hasMarker ? '<span class="marker"></span>' : ""}
      <div class="title-ja">${ev.titleJa}</div>
      <div class="title-en">${ev.titleEn}</div>
      ${state.showDates ? `<div class="date">${ev.dateLabel}</div>` : ""}
    `;

    card.addEventListener("click", () => selectEvent(ev.id));
    return card;
  }

  function renderLinkLayer() {
    const wrap = byId("timeline-wrap");
    const grid = byId("timeline-grid");
    if (!wrap || !grid) return;

    let svg = byId("link-layer");
    if (!svg) {
      svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.id = "link-layer";
      svg.classList.add("link-layer");
      wrap.appendChild(svg);
    }

    svg.innerHTML = "";
    if (!state.showLinks) return;

    const gridRect = grid.getBoundingClientRect();

    svg.setAttribute("width", grid.scrollWidth);
    svg.setAttribute("height", grid.scrollHeight);
    svg.style.width = grid.scrollWidth + "px";
    svg.style.height = grid.scrollHeight + "px";

    LINKS.forEach((link) => {
      const fromCard = grid.querySelector(`[data-event-id="${link.from}"]`);
      const toCard = grid.querySelector(`[data-event-id="${link.to}"]`);
      if (!fromCard || !toCard) return;

      const fromEvent = eventById(link.from);
      if (!fromEvent) return;

      const fromRegion = regionById(fromEvent.region);
      if (!fromRegion) return;

      const a = fromCard.getBoundingClientRect();
      const b = toCard.getBoundingClientRect();

      const x1 = a.left - gridRect.left + a.width / 2;
      const y1 = a.top - gridRect.top + a.height / 2;
      const x2 = b.left - gridRect.left + b.width / 2;
      const y2 = b.top - gridRect.top + b.height / 2;
      const midX = (x1 + x2) / 2;

      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", `M${x1},${y1} C${midX},${y1} ${midX},${y2} ${x2},${y2}`);
      path.setAttribute("stroke", fromRegion.color);
      path.setAttribute("fill", "none");

      svg.appendChild(path);
    });
  }

  function selectEvent(id) {
    state.selectedId = id;
    showDetail();
    renderTimeline();
    renderRightPanel();
  }

  function showDetail() {
    const shell = document.querySelector(".app-shell");
    if (shell) shell.classList.remove("detail-hidden");
    requestAnimationFrame(renderLinkLayer);
  }

  function hideDetail() {
    const shell = document.querySelector(".app-shell");
    if (shell) shell.classList.add("detail-hidden");
    requestAnimationFrame(renderLinkLayer);
  }

  function renderRightPanel() {
    const ev = eventById(state.selectedId);
    const panel = byId("detail-body");
    if (!panel) return;

    if (!ev) {
      panel.innerHTML = `<div class="detail-empty">イベントを選択してください</div>`;
      return;
    }

    const region = regionById(ev.region);
    if (!region) return;

    const tags = (ev.themes || [])
      .map((tid) => themeById(tid))
      .filter(Boolean)
      .map((t) => `<span class="theme-tag">${t.nameJa}</span>`)
      .join("");

    const related = (ev.related || [])
      .map((rid) => eventById(rid))
      .filter(Boolean);

    const evCol = yearToRow(ev.startYear);
    const regional = EVENTS
      .filter((e) => yearToRow(e.startYear) === evCol && e.id !== ev.id)
      .slice(0, 4);

    panel.innerHTML = `
      <span class="detail-region-pill" style="--region-color:${region.color};--region-bg:var(--c-${region.id}-bg)">
        <span class="swatch" style="width:8px;height:8px;border-radius:50%;background:${region.color};display:inline-block;"></span>
        ${region.nameJa}
      </span>

      <div class="detail-title">
        <h3>${ev.titleJa}</h3>
        <div class="en">${ev.titleEn}</div>
      </div>

      <div class="detail-date">${ev.dateLabel}</div>
      <div class="theme-tags">${tags}</div>

      ${ev.image ? `<div class="detail-image" style="background-image:url('${ev.image}')"></div>` : ""}

      <div class="detail-section">
        <h4>概要（日本語）</h4>
        <p>${ev.summaryJa || ""}</p>
      </div>

      <div class="detail-section summary-en">
        <h4>概要（English）</h4>
        <p>${ev.summaryEn || ""}</p>
      </div>

      ${related.length ? `
      <div class="detail-section">
        <h4>関連イベント</h4>
        <ul class="related-list">
          ${related.map((r) => `
            <li data-event-id="${r.id}">
              <span class="bullet"></span>
              <span>${r.titleJa}</span>
              <span class="name-en">（${r.titleEn}）</span>
            </li>
          `).join("")}
        </ul>
      </div>` : ""}

      <div class="detail-section">
        <h4>関連地域のイベント</h4>
        <ul class="related-list related-regional">
          ${regional.map((r) => {
            const rg = regionById(r.region);
            return `
              <li data-event-id="${r.id}">
                <span class="flag" style="background:${rg ? rg.color : "#999"}"></span>
                <span>${r.titleJa}</span>
                <span class="name-en">（${r.titleEn}）</span>
                <span class="meta">${r.dateLabel}${rg ? `（${rg.nameJa}）` : ""}</span>
              </li>
            `;
          }).join("")}
        </ul>
      </div>

      <button class="cta">詳細ページへ ↗</button>
    `;

    panel.querySelectorAll("[data-event-id]").forEach((li) => {
      li.addEventListener("click", () => selectEvent(li.dataset.eventId));
    });
  }

  function setZoom(level) {
    zoomLevel = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, +level.toFixed(2)));

    const grid = byId("timeline-grid");
    if (grid) {
      const colW = Math.round(BASE_COL * zoomLevel);
      grid.style.setProperty("--col-width", colW + "px");
      grid.style.minWidth = 160 + ROWS.length * colW + "px";
    }

    const zoomIn = byId("zoom-in");
    const zoomOut = byId("zoom-out");
    const zoomPct = byId("zoom-pct");

    if (zoomIn) zoomIn.disabled = zoomLevel >= ZOOM_MAX;
    if (zoomOut) zoomOut.disabled = zoomLevel <= ZOOM_MIN;
    if (zoomPct) zoomPct.textContent = Math.round(zoomLevel * 100) + "%";

    renderTimeline();
  }

  function renderFooter() {
    const footer = byId("app-footer");
    if (!footer) return;

    const legendHtml = THEMES.map((t) =>
      `<span class="legend-item"><span class="legend-icon">${t.icon}</span>${t.nameJa}</span>`
    ).join("");

    footer.innerHTML = `
      <div class="legend-strip">${legendHtml}</div>
      <div class="legend-note">※ボックスの横幅はおおよその継続期間を示しています。詳細は右の「イベント詳細」をご確認ください。</div>
    `;
  }

  function boot() {
    renderHeader();
    initToggles();
    initThemeMenu();
    renderTimeline();
    renderRightPanel();
    renderFooter();

    const zoomIn = byId("zoom-in");
    const zoomOut = byId("zoom-out");
    const closeBtn = byId("btn-close-detail");
    const wrap = byId("timeline-wrap");

    if (zoomIn) zoomIn.addEventListener("click", () => setZoom(zoomLevel + ZOOM_STEP));
    if (zoomOut) zoomOut.addEventListener("click", () => setZoom(zoomLevel - ZOOM_STEP));
    if (closeBtn) closeBtn.addEventListener("click", hideDetail);
    if (wrap) wrap.addEventListener("scroll", renderLinkLayer);

    window.addEventListener("resize", renderLinkLayer);

    setZoom(1);

    window.WH_APP = {
      selectEvent,
      toggleRegion,
      setZoom,
      hideDetail,
      showDetail,
      state
    };
  }

  function toggleRegion(id) {
    if (state.hiddenRegions.has(id)) state.hiddenRegions.delete(id);
    else state.hiddenRegions.add(id);
    renderTimeline();
  }

  document.addEventListener("DOMContentLoaded", boot);
})();