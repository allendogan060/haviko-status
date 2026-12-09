(function () {
  "use strict";
  var SUPABASE_URL = "https://dlapwemckfhxklytbqkk.supabase.co";
  var SUPABASE_KEY = "sb_publishable_VeeQLARNn-sULZ4snvp3HA_Hd78H5RN";
  var BANNER_KEY = "haviko_dev_banner_dismissed_v1";
  var REFRESH_MS = 60000;

  // Gruppen der Statusseite (Reihenfolge innerhalb einer Gruppe kommt aus der Datenbank)
  var GROUPS = [
    ["Gastronomie", ["app", "team_app", "courier_app", "guest_portal", "kiosk_app", "direct_orders", "delivery", "dashboard", "reservations"]],
    ["Kasse und Betrieb", ["payments_pos", "printing", "shifts"]],
    ["Konto und Anmeldung", ["haviko_id", "login_approval"]],
    ["Web und Studio", ["studio", "tools", "websites", "website"]],
    ["Assistent und Benachrichtigungen", ["haviki_chat", "email_delivery", "push_notifications"]],
    ["Plattform", ["database", "files"]]
  ];
  var STATUS = {
    operational: { cls: "ok", icon: "i-ok", text: "Betriebsbereit" },
    degraded: { cls: "degraded", icon: "i-warn", text: "Gestört" },
    outage: { cls: "outage", icon: "i-down", text: "Ausgefallen" }
  };
  var LEVEL_TEXT = ["Keine Störungen", "Teilweise gestört", "Ausfall"];

  var state = { data: null, loading: false, timer: null };
  var pctFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
  var $ = function (id) { return document.getElementById(id); };

  function escapeHTML(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }
  function icon(id) { return '<svg aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function pct(value) { return pctFormat.format(value) + " %"; }

  function componentStatus(c) {
    if (c.status && STATUS[c.status]) return c.status;
    return c.isOperational ? "operational" : "degraded";
  }

  // Tag i (0 = ältester) als Datum; uptimeFrom ist ein Kalendertag in Berlin (JJJJ-MM-TT)
  function dayDate(from, i) {
    var p = String(from || "").split("-").map(Number);
    if (p.length !== 3 || p.some(isNaN)) {
      var d = new Date();
      d.setDate(d.getDate() - (89 - i));
      return d;
    }
    return new Date(p[0], p[1] - 1, p[2] + i, 12);
  }

  function dayLevel(value, level) {
    if (value == null) return null;
    var byValue = value < 95 ? 2 : value < 99 ? 1 : 0;
    return Math.max(Number(level) || 0, byValue);
  }

  function visibleDays() {
    var w = window.innerWidth || 1024;
    return w >= 720 ? 90 : w >= 480 ? 60 : 30;
  }

  /* ---------- Kopfbereich ---------- */
  function renderHero(data) {
    var comps = Array.isArray(data.components) ? data.components : [];
    var outage = comps.filter(function (c) { return componentStatus(c) === "outage"; });
    var degraded = comps.filter(function (c) { return componentStatus(c) === "degraded"; });
    var level, title, subtitle, iconId;
    if (data.maintenance_mode) {
      level = "maintenance"; iconId = "i-tool"; title = "Wartungsarbeiten";
      subtitle = data.maintenance_message || "haviko. ist gerade eingeschränkt verfügbar.";
    } else if (outage.length) {
      level = "outage"; iconId = "i-down";
      title = outage.length === 1 ? "Ausfall in einem Bereich" : "Ausfall in " + outage.length + " Bereichen";
      subtitle = "Betroffen: " + outage.map(function (c) { return c.label; }).join(", ") + ". Wir arbeiten daran.";
    } else if (degraded.length) {
      level = "degraded"; iconId = "i-warn"; title = "Teilweise gestört";
      subtitle = degraded.length === 1
        ? ((degraded[0].note || "").trim() || "Es gibt gerade Einschränkungen im Bereich " + degraded[0].label + ".")
        : "Es gibt gerade Einschränkungen in mehreren Bereichen: " + degraded.map(function (c) { return c.label; }).join(", ") + ".";
    } else {
      level = "operational"; iconId = "i-ok"; title = "Alle Systeme funktionieren"; subtitle = "Keine bekannten Störungen.";
    }
    $("hero").setAttribute("data-level", level);
    $("hero-icon").innerHTML = icon(iconId);
    $("hero-title").textContent = title;
    $("hero-subtitle").textContent = subtitle;
    var at = data.checkedAt || data.updatedAt;
    var when = at ? new Date(at) : new Date();
    if (isNaN(when.getTime())) when = new Date();
    $("hero-updated").textContent = "Zuletzt aktualisiert: " + new Intl.DateTimeFormat("de-DE", {
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"
    }).format(when) + " Uhr";
  }

  function renderNotice(data) {
    var comps = Array.isArray(data.components) ? data.components : [];
    var notes = comps.filter(function (c) { return (c.note || "").trim(); });
    var items = [];
    if (data.maintenance_mode && data.maintenance_message) items.push("<li>" + escapeHTML(data.maintenance_message) + "</li>");
    notes.forEach(function (c) {
      items.push("<li><b>" + escapeHTML(c.label) + ":</b> " + escapeHTML(c.note.trim()) + "</li>");
    });
    $("notice-body").innerHTML = items.length ? "<ul>" + items.join("") + "</ul>" : "";
    $("notice").classList.toggle("visible", items.length > 0);
  }

  /* ---------- Komponenten ---------- */
  function barsHTML(c, from, days) {
    var values = Array.isArray(c.uptime) ? c.uptime : null;
    if (!values || values.length < 2) return "";
    var levels = Array.isArray(c.uptimeLevel) ? c.uptimeLevel : [];
    var start = Math.max(0, values.length - days);
    var bars = "";
    for (var i = start; i < values.length; i++) {
      var lv = dayLevel(values[i], levels[i]);
      bars += '<span class="bar' + (lv == null ? "" : " l" + lv) + '" data-i="' + i + '"></span>';
    }
    var avail = c.availability == null ? "Noch keine Messwerte" : "<b>" + escapeHTML(pct(c.availability)) + "</b> verfügbar in 90 Tagen";
    var label = c.availability == null
      ? "Verfügbarkeit von " + c.label + ": noch keine Messwerte"
      : "Verfügbarkeit von " + c.label + " in den letzten 90 Tagen: " + pct(c.availability) + ". Mit den Pfeiltasten einzelne Tage ansehen.";
    return '<div class="bars-wrap">'
      + '<div class="bars" tabindex="0" role="group" aria-label="' + escapeHTML(label) + '" data-slug="' + escapeHTML(c.slug) + '" data-from="' + escapeHTML(from) + '">' + bars + "</div>"
      + '<div class="tip" hidden></div>'
      + '<div class="bars-foot"><span>vor ' + days + " Tagen</span><span class=\"mid\">" + avail + "</span><span>Heute</span></div>"
      + "</div>";
  }

  function rowHTML(c, from, days) {
    var st = STATUS[componentStatus(c)];
    var note = (c.note || "").trim();
    return '<div class="row">'
      + '<div class="row-head"><span class="row-label">' + escapeHTML(c.label) + "</span>"
      + '<span class="pill ' + st.cls + '">' + icon(st.icon) + escapeHTML(st.text) + "</span></div>"
      + (note ? '<p class="row-note">' + escapeHTML(note) + "</p>" : "")
      + barsHTML(c, from, days)
      + "</div>";
  }

  function renderGroups(data) {
    var comps = Array.isArray(data.components) ? data.components : [];
    var days = visibleDays();
    var from = data.uptimeFrom || "";
    if (!comps.length) {
      $("groups").innerHTML = '<section class="group"><div class="card"><div class="state-illu" data-illu-slot="empty-generic" data-illu-size="130"></div><p class="placeholder">Zurzeit sind keine Dienste hinterlegt.</p></div></section>';
      $("legend").hidden = true;
      return;
    }
    var used = {};
    var html = "";
    GROUPS.forEach(function (g) {
      var list = comps.filter(function (c) { return g[1].indexOf(c.slug) !== -1; });
      list.forEach(function (c) { used[c.slug] = true; });
      if (list.length) html += groupHTML(g[0], list, from, days);
    });
    var rest = comps.filter(function (c) { return !used[c.slug]; });
    if (rest.length) html += groupHTML("Weitere Dienste", rest, from, days);
    $("groups").innerHTML = html;
    $("legend").hidden = !comps.some(function (c) { return Array.isArray(c.uptime); });
    document.querySelectorAll(".bars").forEach(bindBars);
  }

  function groupHTML(title, list, from, days) {
    return '<section class="group" aria-label="' + escapeHTML(title) + '"><h2 class="group-title">' + escapeHTML(title) + "</h2>"
      + '<div class="card">' + list.map(function (c) { return rowHTML(c, from, days); }).join("") + "</div></section>";
  }

  /* ---------- Tooltip je Tag (Maus, Tippen, Tastatur) ---------- */
  function findComponent(slug) {
    var comps = (state.data && state.data.components) || [];
    for (var i = 0; i < comps.length; i++) if (comps[i].slug === slug) return comps[i];
    return null;
  }

  function showTip(barsEl, i) {
    var c = findComponent(barsEl.getAttribute("data-slug"));
    if (!c) return;
    var bar = barsEl.querySelector('.bar[data-i="' + i + '"]');
    if (!bar) return;
    barsEl.querySelectorAll(".bar.active").forEach(function (b) { b.classList.remove("active"); });
    bar.classList.add("active");
    barsEl.setAttribute("data-active", i);
    var value = c.uptime[i];
    var lv = dayLevel(value, (c.uptimeLevel || [])[i]);
    var date = dayDate(barsEl.getAttribute("data-from"), i);
    var isToday = i === c.uptime.length - 1;
    var dateText = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "long", year: "numeric" }).format(date);
    var tip = barsEl.parentNode.querySelector(".tip");
    tip.innerHTML = '<span class="tip-date">' + escapeHTML((isToday ? "Heute, " : "") + dateText) + "</span>"
      + '<span class="tip-state"><i class="tip-dot' + (lv == null ? "" : " l" + lv) + '"></i>' + escapeHTML(lv == null ? "Keine Daten" : LEVEL_TEXT[lv]) + "</span>"
      + (value == null ? "" : '<span class="tip-value">Verfügbarkeit ' + escapeHTML(pct(value)) + "</span>");
    tip.hidden = false;
    var wrap = barsEl.parentNode.getBoundingClientRect();
    var b = bar.getBoundingClientRect();
    var center = b.left - wrap.left + b.width / 2;
    tip.style.left = "0px";
    var half = Math.min(tip.offsetWidth, wrap.width) / 2;
    var left = Math.min(Math.max(center, half), wrap.width - half);
    tip.style.left = left + "px";
    tip.style.setProperty("--arrow", Math.min(Math.max(center - left + half, 14), half * 2 - 14) + "px");
    barsEl.setAttribute("aria-description", tip.textContent);
  }

  function hideTip(barsEl) {
    var tip = barsEl.parentNode.querySelector(".tip");
    if (tip) tip.hidden = true;
    barsEl.querySelectorAll(".bar.active").forEach(function (b) { b.classList.remove("active"); });
  }

  function bindBars(barsEl) {
    var indexOf = function (target) {
      var bar = target && target.closest ? target.closest(".bar") : null;
      return bar ? Number(bar.getAttribute("data-i")) : null;
    };
    barsEl.addEventListener("pointermove", function (e) {
      var i = indexOf(e.target);
      if (i != null) showTip(barsEl, i);
    });
    barsEl.addEventListener("pointerdown", function (e) {
      var i = indexOf(e.target);
      if (i != null) showTip(barsEl, i);
    });
    barsEl.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse") hideTip(barsEl);
    });
    barsEl.addEventListener("focus", function () {
      var last = barsEl.querySelector(".bar:last-child");
      showTip(barsEl, Number(barsEl.getAttribute("data-active") || (last && last.getAttribute("data-i")) || 0));
    });
    barsEl.addEventListener("blur", function () { hideTip(barsEl); });
    barsEl.addEventListener("keydown", function (e) {
      var bars = barsEl.querySelectorAll(".bar");
      if (!bars.length) return;
      var first = Number(bars[0].getAttribute("data-i"));
      var last = Number(bars[bars.length - 1].getAttribute("data-i"));
      var cur = Number(barsEl.getAttribute("data-active") || last);
      var next = null;
      if (e.key === "ArrowLeft") next = Math.max(first, cur - 1);
      else if (e.key === "ArrowRight") next = Math.min(last, cur + 1);
      else if (e.key === "Home") next = first;
      else if (e.key === "End") next = last;
      else if (e.key === "Escape") { hideTip(barsEl); return; }
      if (next == null) return;
      e.preventDefault();
      showTip(barsEl, next);
    });
  }

  document.addEventListener("pointerdown", function (e) {
    if (e.target.closest && e.target.closest(".bars")) return;
    document.querySelectorAll(".bars").forEach(hideTip);
  });

  /* ---------- Hinweis "in Entwicklung" (gleiche Abfrage) ---------- */
  function renderBanner(data) {
    try { if (localStorage.getItem(BANNER_KEY)) return; } catch (e) {}
    var banner = $("haviko-dev-banner");
    if (!data.development_banner_enabled) { banner.style.display = "none"; return; }
    $("haviko-dev-banner-text").textContent = data.development_banner_message || "haviko. ist gerade noch in der Entwicklung.";
    banner.style.display = "flex";
  }
  $("haviko-dev-banner-dismiss").addEventListener("click", function () {
    $("haviko-dev-banner").style.display = "none";
    try { localStorage.setItem(BANNER_KEY, "1"); } catch (e) {}
  });

  /* ---------- Laden ---------- */
  function render(data) {
    state.data = data;
    renderHero(data);
    renderNotice(data);
    renderGroups(data);
    renderBanner(data);
  }

  function renderError() {
    if (state.data) {
      $("hero-updated").textContent = "Neue Daten konnten gerade nicht geladen werden. Angezeigt wird der letzte Stand.";
      return;
    }
    $("hero").setAttribute("data-level", "unknown");
    $("hero-icon").innerHTML = icon("i-info");
    $("hero-title").textContent = "Status gerade nicht abrufbar";
    $("hero-subtitle").textContent = "Bitte versuche es in Kürze erneut.";
    $("hero-updated").textContent = "";
    $("groups").innerHTML = '<div class="state-illu" data-illu-slot="offline"></div>';
    $("legend").hidden = true;
  }

  function load() {
    if (state.loading) return;
    state.loading = true;
    $("refresh").classList.add("spin");
    var started = Date.now();
    fetch(SUPABASE_URL + "/rest/v1/rpc/get_system_status", {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store"
    }).then(function (r) {
      if (!r.ok) throw new Error("status " + r.status);
      return r.json();
    }).then(function (data) {
      if (!data || typeof data !== "object") throw new Error("leer");
      render(data);
    }).catch(renderError).then(function () {
      var wait = Math.max(0, 400 - (Date.now() - started));
      setTimeout(function () { $("refresh").classList.remove("spin"); }, wait);
      state.loading = false;
    });
  }

  function schedule() {
    clearInterval(state.timer);
    state.timer = setInterval(function () { if (!document.hidden) load(); }, REFRESH_MS);
  }

  $("refresh").addEventListener("click", load);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) load(); });
  var lastDays = visibleDays();
  window.addEventListener("resize", function () {
    var d = visibleDays();
    if (d !== lastDays && state.data) { lastDays = d; renderGroups(state.data); }
  });

  load();
  schedule();
})();

