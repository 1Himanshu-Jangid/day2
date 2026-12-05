(() => {
  const APP_VERSION = "1.5.0";
  const ACTIVE_EMAIL_KEY = "day2_active_email";
  const PROFILE_PREFIX = "day2_profile_";
  const LEGACY_KEYS = ["day2_v1", "daybook_v1"];
  const THEME_KEY = "day2_bw_theme";

  function profileKey(email) {
    return `${PROFILE_PREFIX}${email.trim().toLowerCase()}`;
  }

  function toDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(key, delta) {
    const dt = parseDateKey(key);
    dt.setDate(dt.getDate() + delta);
    return toDateKey(dt);
  }

  function startOfWeek(key) {
    const dt = parseDateKey(key);
    const day = dt.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    dt.setDate(dt.getDate() + diff);
    return toDateKey(dt);
  }

  function relativeBadge(key, todayKey) {
    if (key === todayKey) return "TODAY";
    if (key === addDays(todayKey, -1)) return "YESTERDAY";
    if (key === addDays(todayKey, 1)) return "TOMORROW";
    const diff = Math.round((parseDateKey(key) - parseDateKey(todayKey)) / 86400000);
    return diff > 0 ? `+${diff}D` : `${diff}D`;
  }

  function formatDayTitle(key) {
    return parseDateKey(key).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  }

  function uid() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function pointsForTask(task) {
    return task.high ? 20 : 10;
  }

  function computeInitialStats(days, routines) {
    const dailyLog = {};
    let totalCompleted = 0;
    let totalPoints = 0;

    for (const [dateKey, day] of Object.entries(days || {})) {
      let dayDone = 0;
      let dayPts = 0;
      for (const t of day.tasks || []) {
        if (t.done) {
          dayDone += 1;
          dayPts += pointsForTask(t);
        }
      }
      const routineDone = day.routineDone || {};
      for (const r of routines || []) {
        if (routineDone[r.id]) {
          dayDone += 1;
          dayPts += pointsForTask(r);
        }
      }
      if (dayDone > 0) {
        dailyLog[dateKey] = { completed: dayDone, points: dayPts };
        totalCompleted += dayDone;
        totalPoints += dayPts;
      }
    }

    return { totalCompleted, totalPoints, dailyLog };
  }

  function normalizeState(raw) {
    const days = raw?.days || {};
    const routines = Array.isArray(raw?.routines) ? raw.routines : [];
    const stats =
      raw?.stats && typeof raw.stats.totalPoints === "number"
        ? {
            totalCompleted: Number(raw.stats.totalCompleted) || 0,
            totalPoints: Number(raw.stats.totalPoints) || 0,
            dailyLog: raw.stats.dailyLog || {},
          }
        : computeInitialStats(days, routines);

    return {
      days,
      routines,
      dismissedCarryoverFor: raw?.dismissedCarryoverFor || null,
      stats,
    };
  }

  function seedState() {
    const today = toDateKey(new Date());
    return normalizeState({
      days: {
        [today]: {
          focus: "Keep today sharp and focused",
          notes: "",
          tasks: [
            { id: uid(), text: "Review today's top tasks", tag: "Work", high: true, done: false },
            { id: uid(), text: "Step away for a short walk", tag: "Health", high: false, done: false },
          ],
        },
      },
      routines: [],
      dismissedCarryoverFor: null,
    });
  }

  function loadProfile(email) {
    const key = profileKey(email);
    try {
      const existing = localStorage.getItem(key);
      if (existing) {
        return normalizeState(JSON.parse(existing));
      }
      for (const legacyKey of LEGACY_KEYS) {
        const legacyRaw = localStorage.getItem(legacyKey);
        if (legacyRaw) {
          const migrated = normalizeState(JSON.parse(legacyRaw));
          localStorage.setItem(key, JSON.stringify(migrated));
          return migrated;
        }
      }
    } catch {
      // Fallback to fresh seed
    }
    const fresh = seedState();
    localStorage.setItem(key, JSON.stringify(fresh));
    return fresh;
  }

  function saveState() {
    if (!activeEmail) return;
    localStorage.setItem(profileKey(activeEmail), JSON.stringify(state));
  }

  function ensureDay(key) {
    if (!state.days[key]) {
      state.days[key] = { focus: "", notes: "", tasks: [], routineDone: {} };
    }
    if (!Array.isArray(state.days[key].tasks)) state.days[key].tasks = [];
    if (!state.days[key].routineDone) state.days[key].routineDone = {};
    return state.days[key];
  }

  function recordScoreDelta(dateKey, completedDelta, pointsDelta) {
    if (!state.stats) state.stats = { totalCompleted: 0, totalPoints: 0, dailyLog: {} };
    if (!state.stats.dailyLog[dateKey]) {
      state.stats.dailyLog[dateKey] = { completed: 0, points: 0 };
    }
    state.stats.totalCompleted = Math.max(0, state.stats.totalCompleted + completedDelta);
    state.stats.totalPoints = Math.max(0, state.stats.totalPoints + pointsDelta);
    state.stats.dailyLog[dateKey].completed = Math.max(
      0,
      state.stats.dailyLog[dateKey].completed + completedDelta
    );
    state.stats.dailyLog[dateKey].points = Math.max(
      0,
      state.stats.dailyLog[dateKey].points + pointsDelta
    );
  }

  const todayKey = toDateKey(new Date());
  let activeEmail = localStorage.getItem(ACTIVE_EMAIL_KEY) || "";
  let state = activeEmail ? loadProfile(activeEmail) : seedState();
  let selectedDate = todayKey;
  let weekAnchor = startOfWeek(todayKey);
  let selectedTag = "Personal";
  let isHighPriority = false;
  let isRepeatDaily = false;
  let activeFilter = "all";
  let searchQuery = "";
  let deferredInstallPrompt = null;
  let swRegistration = null;
  let newlyAddedId = null;

  const el = {
    authScreen: document.getElementById("auth-screen"),
    authForm: document.getElementById("auth-form"),
    authEmailInput: document.getElementById("auth-email-input"),
    authImportFile: document.getElementById("auth-import-file"),
    authFeedback: document.getElementById("auth-feedback"),
    appScreen: document.getElementById("app-screen"),
    btnScore: document.getElementById("btn-score"),
    headerScoreVal: document.getElementById("header-score-val"),
    btnEmailMenu: document.getElementById("btn-email-menu"),
    headerEmailLabel: document.getElementById("header-email-label"),
    btnInstall: document.getElementById("btn-install"),
    btnSettings: document.getElementById("btn-settings"),
    updateDot: document.getElementById("update-dot"),
    dayCard: document.querySelector(".day-card"),
    dayRelative: document.getElementById("day-relative"),
    btnToday: document.getElementById("btn-today"),
    dayTitle: document.getElementById("day-title"),
    btnPrevDay: document.getElementById("btn-prev-day"),
    btnNextDay: document.getElementById("btn-next-day"),
    datePicker: document.getElementById("date-picker"),
    weekStrip: document.getElementById("week-strip"),
    progressFill: document.getElementById("progress-fill"),
    progressLabel: document.getElementById("progress-label"),
    focusInput: document.getElementById("focus-input"),
    carryoverBanner: document.getElementById("carryover-banner"),
    carryoverText: document.getElementById("carryover-text"),
    btnCarryover: document.getElementById("btn-carryover"),
    btnDismissCarryover: document.getElementById("btn-dismiss-carryover"),
    addForm: document.getElementById("add-form"),
    taskInput: document.getElementById("task-input"),
    tagChips: document.querySelectorAll(".chip[data-tag]"),
    btnHighPriority: document.getElementById("btn-high-priority"),
    btnRepeatDaily: document.getElementById("btn-repeat-daily"),
    filterBtns: document.querySelectorAll(".seg-btn"),
    searchInput: document.getElementById("search-input"),
    btnClearDone: document.getElementById("btn-clear-done"),
    taskList: document.getElementById("task-list"),
    emptyState: document.getElementById("empty-state"),
    notesInput: document.getElementById("notes-input"),
    saveStatus: document.getElementById("save-status"),
    toast: document.getElementById("toast"),
    // Score modal
    scoreModal: document.getElementById("score-modal"),
    scoreRankTitle: document.getElementById("score-rank-title"),
    btnCloseScoreModal: document.getElementById("btn-close-score-modal"),
    statTotalPoints: document.getElementById("stat-total-points"),
    statTotalDone: document.getElementById("stat-total-done"),
    statTodayPct: document.getElementById("stat-today-pct"),
    statStreak: document.getElementById("stat-streak"),
    scoreChart: document.getElementById("score-chart"),
    // Settings modal
    settingsModal: document.getElementById("settings-modal"),
    btnCloseSettingsModal: document.getElementById("btn-close-settings-modal"),
    appVersionLabel: document.getElementById("app-version-label"),
    btnUpdateApp: document.getElementById("btn-update-app"),
    updateStatusMsg: document.getElementById("update-status-msg"),
    themeModeLabel: document.getElementById("theme-mode-label"),
    btnTheme: document.getElementById("btn-theme"),
    settingsInstallRow: document.getElementById("settings-install-row"),
    btnSettingsInstall: document.getElementById("btn-settings-install"),
    btnOpenScoreFromSettings: document.getElementById("btn-open-score-from-settings"),
    btnOpenEmailFromSettings: document.getElementById("btn-open-email-from-settings"),
    // Email modal
    emailModal: document.getElementById("email-modal"),
    modalEmailTitle: document.getElementById("modal-email-title"),
    btnCloseEmailModal: document.getElementById("btn-close-email-modal"),
    btnSendEmail: document.getElementById("btn-send-email"),
    btnCopyBackup: document.getElementById("btn-copy-backup"),
    btnExportJson: document.getElementById("btn-export-json"),
    importFile: document.getElementById("import-file"),
    btnSwitchEmail: document.getElementById("btn-switch-email"),
    modalFeedback: document.getElementById("modal-feedback"),
  };

  el.appVersionLabel.textContent = `Version ${APP_VERSION}`;

  let toastTimer = null;
  function showToast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove("visible");
    }, 1800);
  }

  function animateDaySwitch() {
    if (!el.dayCard) return;
    el.dayCard.classList.remove("switching");
    void el.dayCard.offsetWidth;
    el.dayCard.classList.add("switching");
  }

  function bumpScorePill() {
    el.btnScore.classList.remove("bump");
    void el.btnScore.offsetWidth;
    el.btnScore.classList.add("bump");
  }

  // --- Theme ---
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark";
    localStorage.setItem(THEME_KEY, theme);
    el.themeModeLabel.textContent = isDark ? "Dark monochrome" : "Light monochrome";
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", isDark ? "#080808" : "#0a0a0a");
    }
  }

  applyTheme(localStorage.getItem(THEME_KEY) || "light");

  // --- PWA Install & Update Service Worker ---
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!isStandalone) {
      el.btnInstall.classList.remove("hidden");
      el.settingsInstallRow.classList.remove("hidden");
    }
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    el.btnInstall.classList.add("hidden");
    el.settingsInstallRow.classList.add("hidden");
  });

  async function triggerInstall() {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === "accepted") {
      deferredInstallPrompt = null;
      el.btnInstall.classList.add("hidden");
      el.settingsInstallRow.classList.add("hidden");
    }
  }

  el.btnInstall.addEventListener("click", triggerInstall);
  el.btnSettingsInstall.addEventListener("click", triggerInstall);

  if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        swRegistration = reg;
        if (reg.waiting) el.updateDot.classList.remove("hidden");
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              el.updateDot.classList.remove("hidden");
            }
          });
        });
      })
      .catch(() => {});
  }

  async function checkAndUpdateApp() {
    el.updateStatusMsg.textContent = "Checking for updates...";
    try {
      if (swRegistration) {
        await swRegistration.update();
        if (swRegistration.waiting) {
          swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
        }
      }
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys.filter((k) => k.startsWith("day2-app-")).map((k) => caches.delete(k))
        );
      }
      el.updateDot.classList.add("hidden");
      el.updateStatusMsg.textContent = "App updated. Reloading...";
      setTimeout(() => window.location.reload(), 400);
    } catch {
      el.updateStatusMsg.textContent = "Could not check right now. Try when online.";
    }
  }

  // --- Email / Profile ---
  function signInWithEmail(email) {
    activeEmail = email.trim().toLowerCase();
    localStorage.setItem(ACTIVE_EMAIL_KEY, activeEmail);
    state = loadProfile(activeEmail);
    showScreen();
  }

  function showScreen() {
    const hasEmail = isValidEmail(activeEmail);
    el.authScreen.classList.toggle("hidden", hasEmail);
    el.appScreen.classList.toggle("hidden", !hasEmail);
    if (hasEmail) {
      el.headerEmailLabel.textContent = activeEmail;
      el.modalEmailTitle.textContent = activeEmail;
      el.saveStatus.textContent = `Saved · ${activeEmail}`;
      render();
    } else {
      el.authEmailInput.value = "";
      el.authFeedback.textContent = "";
    }
  }

  // --- Queries & Score ---
  function getTasksForDay(dateKey) {
    const day = state.days[dateKey];
    const regular = (day?.tasks || []).map((t) => ({ ...t, isRoutine: false }));
    const routineDone = day?.routineDone || {};
    const routines = state.routines
      .filter((r) => dateKey >= r.createdDate)
      .map((r) => ({
        id: r.id,
        text: r.text,
        tag: r.tag || "Daily",
        high: Boolean(r.high),
        done: Boolean(routineDone[r.id]),
        isRoutine: true,
      }));
    return [...routines, ...regular];
  }

  function countUnfinishedPast() {
    let n = 0;
    for (const [key, day] of Object.entries(state.days)) {
      if (key < todayKey && Array.isArray(day.tasks)) {
        n += day.tasks.filter((t) => !t.done).length;
      }
    }
    return n;
  }

  function calculateStreak() {
    let streak = 0;
    let cursor = todayKey;
    const log = state.stats?.dailyLog || {};
    if ((log[cursor]?.completed || 0) === 0) {
      cursor = addDays(todayKey, -1);
    }
    while ((log[cursor]?.completed || 0) > 0) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function rankForPoints(pts) {
    if (pts >= 1000) return "Master";
    if (pts >= 500) return "Sharp";
    if (pts >= 200) return "Focused";
    if (pts >= 50) return "Steady";
    return "Starter";
  }

  function renderScoreModal() {
    const stats = state.stats || { totalCompleted: 0, totalPoints: 0, dailyLog: {} };
    const todayTasks = getTasksForDay(todayKey);
    const todayDone = todayTasks.filter((t) => t.done).length;
    const todayPct = todayTasks.length ? Math.round((todayDone / todayTasks.length) * 100) : 0;

    el.scoreRankTitle.textContent = `${rankForPoints(stats.totalPoints)} · ${stats.totalPoints} pts`;
    el.statTotalPoints.textContent = String(stats.totalPoints);
    el.statTotalDone.textContent = String(stats.totalCompleted);
    el.statTodayPct.textContent = `${todayPct}%`;
    el.statStreak.textContent = `${calculateStreak()}d`;

    const days = [];
    let maxPts = 20;
    for (let i = 6; i >= 0; i--) {
      const k = addDays(todayKey, -i);
      const pts = stats.dailyLog?.[k]?.points || 0;
      if (pts > maxPts) maxPts = pts;
      const dow = parseDateKey(k).toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2);
      days.push({ key: k, pts, dow });
    }

    el.scoreChart.innerHTML = "";
    for (const d of days) {
      const col = document.createElement("div");
      col.className = "chart-col";
      const pct = d.pts === 0 ? 4 : Math.max(12, Math.round((d.pts / maxPts) * 100));
      col.innerHTML = `
        <span class="chart-val">${d.pts > 0 ? d.pts : ""}</span>
        <div class="chart-bar-wrap">
          <div class="chart-bar${d.pts === 0 ? " zero" : ""}" style="height: ${pct}%"></div>
        </div>
        <span class="chart-day">${d.dow}</span>
      `;
      el.scoreChart.appendChild(col);
    }
  }

  // --- Targeted Render Helpers ---
  function renderProgressAndHeaderStats(allTasks) {
    el.headerScoreVal.textContent = String(state.stats?.totalPoints || 0);
    const total = allTasks.length;
    const done = allTasks.filter((t) => t.done).length;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    el.progressFill.style.width = `${pct}%`;
    el.progressLabel.textContent = `${done} / ${total} · ${pct}%`;

    const hasRegularDone = (state.days[selectedDate]?.tasks || []).some((t) => t.done);
    el.btnClearDone.classList.toggle("hidden", !hasRegularDone);
  }

  function renderWeekStrip() {
    el.weekStrip.innerHTML = "";
    for (let i = 0; i < 7; i++) {
      const key = addDays(weekAnchor, i);
      const dt = parseDateKey(key);
      const dow = dt.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2);
      const num = dt.getDate();
      const hasOpen = getTasksForDay(key).some((t) => !t.done);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "day-pill";
      if (key === selectedDate) btn.classList.add("selected");
      if (key === todayKey) btn.classList.add("is-today");
      if (hasOpen) btn.classList.add("has-tasks");
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(key === selectedDate));
      btn.innerHTML = `<span class="pill-dow">${dow}</span><span class="pill-num">${num}</span><span class="pill-dot"></span>`;
      btn.addEventListener("click", () => switchDay(key));
      el.weekStrip.appendChild(btn);
    }
  }

  function renderTaskListOnly(allTasks = getTasksForDay(selectedDate)) {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allTasks.filter((t) => {
      if (activeFilter === "active" && t.done) return false;
      if (activeFilter === "done" && !t.done) return false;
      if (q && !t.text.toLowerCase().includes(q) && !(t.tag || "").toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    el.taskList.innerHTML = "";
    el.emptyState.classList.toggle("hidden", filtered.length > 0);
    for (const task of filtered) {
      el.taskList.appendChild(createTaskRow(task));
    }
    newlyAddedId = null;
  }

  function render() {
    if (!activeEmail) return;
    const allTasks = getTasksForDay(selectedDate);

    el.dayRelative.textContent = relativeBadge(selectedDate, todayKey);
    el.btnToday.classList.toggle("hidden", selectedDate === todayKey);
    el.dayTitle.textContent = formatDayTitle(selectedDate);
    el.datePicker.value = selectedDate;

    renderWeekStrip();
    renderProgressAndHeaderStats(allTasks);

    const day = state.days[selectedDate];
    if (document.activeElement !== el.focusInput) {
      el.focusInput.value = day?.focus || "";
    }
    if (document.activeElement !== el.notesInput) {
      el.notesInput.value = day?.notes || "";
    }

    const pastCount = countUnfinishedPast();
    const showCarry =
      selectedDate === todayKey &&
      pastCount > 0 &&
      state.dismissedCarryoverFor !== todayKey;
    el.carryoverBanner.classList.toggle("hidden", !showCarry);
    if (showCarry) {
      el.carryoverText.textContent = `${pastCount} unfinished from earlier`;
    }

    renderTaskListOnly(allTasks);
  }

  function switchDay(nextDate) {
    if (nextDate === selectedDate) return;
    selectedDate = nextDate;
    weekAnchor = startOfWeek(nextDate);
    animateDaySwitch();
    render();
  }

  const CHECK_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

  function createTaskRow(task) {
    const li = document.createElement("li");
    li.className = `task-item${task.done ? " done" : ""}${task.id === newlyAddedId ? " entering" : ""}`;
    li.dataset.taskId = task.id;

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "check-btn";
    checkBtn.setAttribute("aria-label", task.done ? "Mark incomplete" : "Mark complete");
    checkBtn.innerHTML = `<span class="check-box">${task.done ? CHECK_SVG : ""}</span>`;
    checkBtn.addEventListener("click", () => toggleTask(task, li, checkBtn));

    const main = document.createElement("div");
    main.className = "task-main";

    const textEl = document.createElement("div");
    textEl.className = "task-text";
    textEl.textContent = task.text;
    textEl.addEventListener("click", () => startEdit(main, textEl, task));
    main.appendChild(textEl);

    const meta = document.createElement("div");
    meta.className = "task-meta";
    if (task.high) {
      const p = document.createElement("span");
      p.className = "meta-pill solid";
      p.textContent = "HIGH";
      meta.appendChild(p);
    }
    if (task.tag) {
      const tg = document.createElement("span");
      tg.className = "meta-pill";
      tg.textContent = task.tag;
      meta.appendChild(tg);
    }
    if (task.isRoutine) {
      const rt = document.createElement("span");
      rt.className = "meta-pill";
      rt.textContent = "↻ DAILY";
      meta.appendChild(rt);
    }
    if (meta.children.length > 0) main.appendChild(meta);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "del-btn";
    delBtn.setAttribute("aria-label", "Delete task");
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", () => deleteTask(task, li));

    li.appendChild(checkBtn);
    li.appendChild(main);
    li.appendChild(delBtn);
    return li;
  }

  function startEdit(container, textEl, task) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "task-edit";
    input.value = task.text;
    input.maxLength = 200;
    container.replaceChild(input, textEl);
    input.focus();
    input.select();

    let committed = false;
    function commit() {
      if (committed) return;
      committed = true;
      const val = input.value.trim();
      if (val && val !== task.text) {
        if (task.isRoutine) {
          const r = state.routines.find((x) => x.id === task.id);
          if (r) r.text = val;
        } else {
          const t = ensureDay(selectedDate).tasks.find((x) => x.id === task.id);
          if (t) t.text = val;
        }
        saveState();
      }
      renderTaskListOnly();
    }

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit();
      } else if (e.key === "Escape") {
        committed = true;
        renderTaskListOnly();
      }
    });
    input.addEventListener("blur", commit);
  }

  // --- Mutations ---
  function toggleTask(task, liEl, checkBtnEl) {
    const day = ensureDay(selectedDate);
    let nowDone = false;
    if (task.isRoutine) {
      nowDone = !day.routineDone[task.id];
      day.routineDone[task.id] = nowDone;
    } else {
      const target = day.tasks.find((t) => t.id === task.id);
      if (!target) return;
      nowDone = !target.done;
      target.done = nowDone;
    }
    task.done = nowDone;

    const pts = pointsForTask(task);
    recordScoreDelta(selectedDate, nowDone ? 1 : -1, nowDone ? pts : -pts);
    saveState();

    // Update row smoothly in-place when active filter still shows it
    const stillVisible =
      activeFilter === "all" ||
      (activeFilter === "active" && !nowDone) ||
      (activeFilter === "done" && nowDone);

    if (stillVisible && liEl) {
      liEl.classList.toggle("done", nowDone);
      checkBtnEl.setAttribute("aria-label", nowDone ? "Mark incomplete" : "Mark complete");
      const box = checkBtnEl.querySelector(".check-box");
      if (box) box.innerHTML = nowDone ? CHECK_SVG : "";
      renderProgressAndHeaderStats(getTasksForDay(selectedDate));
      renderWeekStrip();
    } else if (liEl) {
      liEl.classList.add("exiting");
      setTimeout(() => render(), 170);
    } else {
      render();
    }

    if (nowDone) {
      bumpScorePill();
      showToast(`+${pts} pts`);
    }
  }

  function deleteTask(task, liEl) {
    if (task.isRoutine) {
      state.routines = state.routines.filter((r) => r.id !== task.id);
    } else {
      const day = ensureDay(selectedDate);
      day.tasks = day.tasks.filter((t) => t.id !== task.id);
    }
    saveState();

    if (liEl) {
      liEl.classList.add("exiting");
      setTimeout(() => {
        renderProgressAndHeaderStats(getTasksForDay(selectedDate));
        renderWeekStrip();
        renderTaskListOnly();
      }, 170);
    } else {
      render();
    }
  }

  // --- Email Backup Builder ---
  function buildEmailSummaryText() {
    const day = state.days[selectedDate] || {};
    const tasks = getTasksForDay(selectedDate);
    const stats = state.stats || { totalPoints: 0, totalCompleted: 0 };
    const lines = [
      `day2 — ${formatDayTitle(selectedDate)} (${activeEmail})`,
      `Score: ${stats.totalPoints} pts | Completed: ${stats.totalCompleted} | Streak: ${calculateStreak()}d`,
      day.focus ? `Focus: ${day.focus}` : null,
      "",
      "Tasks:",
      ...(tasks.length
        ? tasks.map((t) => `${t.done ? "[x]" : "[ ]"} ${t.text}${t.high ? " [HIGH]" : ""}`)
        : ["(No tasks)"]),
      day.notes ? `\nNotes:\n${day.notes}` : null,
      "\n--- Backup JSON ---\n" + JSON.stringify({ email: activeEmail, ...state }),
    ].filter((x) => x !== null);
    return lines.join("\n");
  }

  function importBackupFile(file, feedbackEl, fromAuth) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed.days !== "object") throw new Error("Invalid");
        if (fromAuth && parsed.email && isValidEmail(parsed.email)) {
          activeEmail = parsed.email.trim().toLowerCase();
          localStorage.setItem(ACTIVE_EMAIL_KEY, activeEmail);
        }
        if (!activeEmail) {
          feedbackEl.textContent = "Enter your email first, then restore.";
          return;
        }
        state = normalizeState(parsed);
        saveState();
        showScreen();
        feedbackEl.textContent = "Backup restored.";
        showToast("Backup restored");
      } catch {
        feedbackEl.textContent = "Could not read that backup file.";
      }
    };
    reader.readAsText(file);
  }

  // --- Listeners ---
  el.authForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const email = el.authEmailInput.value.trim();
    if (!isValidEmail(email)) {
      el.authFeedback.textContent = "Please enter a valid email address.";
      return;
    }
    signInWithEmail(email);
  });

  el.authImportFile.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) importBackupFile(file, el.authFeedback, true);
    el.authImportFile.value = "";
  });

  el.addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = el.taskInput.value.trim();
    if (!text) return;

    const newId = uid();
    newlyAddedId = newId;

    if (isRepeatDaily) {
      state.routines.push({
        id: newId,
        text,
        tag: selectedTag,
        high: isHighPriority,
        createdDate: selectedDate,
      });
    } else {
      ensureDay(selectedDate).tasks.push({
        id: newId,
        text,
        tag: selectedTag,
        high: isHighPriority,
        done: false,
      });
    }

    el.taskInput.value = "";
    isHighPriority = false;
    isRepeatDaily = false;
    el.btnHighPriority.classList.remove("active");
    el.btnHighPriority.setAttribute("aria-pressed", "false");
    el.btnRepeatDaily.classList.remove("active");
    el.btnRepeatDaily.setAttribute("aria-pressed", "false");
    saveState();

    const allTasks = getTasksForDay(selectedDate);
    renderWeekStrip();
    renderProgressAndHeaderStats(allTasks);
    renderTaskListOnly(allTasks);
  });

  el.tagChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      selectedTag = chip.dataset.tag;
      el.tagChips.forEach((c) => c.classList.toggle("active", c === chip));
    });
  });

  el.btnHighPriority.addEventListener("click", () => {
    isHighPriority = !isHighPriority;
    el.btnHighPriority.classList.toggle("active", isHighPriority);
    el.btnHighPriority.setAttribute("aria-pressed", String(isHighPriority));
  });

  el.btnRepeatDaily.addEventListener("click", () => {
    isRepeatDaily = !isRepeatDaily;
    el.btnRepeatDaily.classList.toggle("active", isRepeatDaily);
    el.btnRepeatDaily.setAttribute("aria-pressed", String(isRepeatDaily));
  });

  el.filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter;
      el.filterBtns.forEach((b) => b.classList.toggle("active", b === btn));
      renderTaskListOnly();
    });
  });

  el.searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderTaskListOnly();
  });

  el.btnClearDone.addEventListener("click", () => {
    const day = ensureDay(selectedDate);
    day.tasks = day.tasks.filter((t) => !t.done);
    saveState();
    render();
    showToast("Cleared completed");
  });

  el.btnPrevDay.addEventListener("click", () => switchDay(addDays(selectedDate, -1)));
  el.btnNextDay.addEventListener("click", () => switchDay(addDays(selectedDate, 1)));
  el.btnToday.addEventListener("click", () => switchDay(todayKey));

  el.datePicker.addEventListener("change", (e) => {
    if (e.target.value) switchDay(e.target.value);
  });

  // Swipe left/right on day card for smooth mobile day switching
  let touchStartX = 0;
  let touchStartY = 0;
  el.dayCard?.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    },
    { passive: true }
  );
  el.dayCard?.addEventListener(
    "touchend",
    (e) => {
      if (e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        switchDay(addDays(selectedDate, dx < 0 ? 1 : -1));
      }
    },
    { passive: true }
  );

  el.btnTheme.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });

  let focusSaveTimer = null;
  el.focusInput.addEventListener("input", (e) => {
    ensureDay(selectedDate).focus = e.target.value;
    clearTimeout(focusSaveTimer);
    focusSaveTimer = setTimeout(saveState, 220);
  });

  let saveTimer = null;
  el.notesInput.addEventListener("input", (e) => {
    el.saveStatus.textContent = "Saving...";
    ensureDay(selectedDate).notes = e.target.value;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveState();
      el.saveStatus.textContent = `Saved · ${activeEmail}`;
    }, 280);
  });

  el.btnCarryover.addEventListener("click", () => {
    const today = ensureDay(todayKey);
    let moved = 0;
    for (const [key, day] of Object.entries(state.days)) {
      if (key < todayKey && Array.isArray(day.tasks)) {
        const keep = [];
        for (const t of day.tasks) {
          if (!t.done) {
            today.tasks.push({ ...t, id: uid() });
            moved += 1;
          } else {
            keep.push(t);
          }
        }
        day.tasks = keep;
      }
    }
    saveState();
    render();
    if (moved > 0) showToast(`Moved ${moved} to today`);
  });

  el.btnDismissCarryover.addEventListener("click", () => {
    state.dismissedCarryoverFor = todayKey;
    saveState();
    render();
  });

  // Score Modal
  el.btnScore.addEventListener("click", () => {
    renderScoreModal();
    el.scoreModal.showModal();
  });
  el.btnCloseScoreModal.addEventListener("click", () => el.scoreModal.close());
  el.scoreModal.addEventListener("click", (e) => {
    if (e.target === el.scoreModal) el.scoreModal.close();
  });

  // Settings Modal
  el.btnSettings.addEventListener("click", () => {
    el.updateStatusMsg.textContent = "";
    el.settingsModal.showModal();
  });
  el.btnCloseSettingsModal.addEventListener("click", () => el.settingsModal.close());
  el.settingsModal.addEventListener("click", (e) => {
    if (e.target === el.settingsModal) el.settingsModal.close();
  });
  el.btnUpdateApp.addEventListener("click", checkAndUpdateApp);
  el.btnOpenScoreFromSettings.addEventListener("click", () => {
    el.settingsModal.close();
    renderScoreModal();
    el.scoreModal.showModal();
  });
  el.btnOpenEmailFromSettings.addEventListener("click", () => {
    el.settingsModal.close();
    el.modalFeedback.textContent = "";
    el.emailModal.showModal();
  });

  // Email & Backup Modal
  el.btnEmailMenu.addEventListener("click", () => {
    el.modalFeedback.textContent = "";
    el.emailModal.showModal();
  });
  el.btnCloseEmailModal.addEventListener("click", () => el.emailModal.close());
  el.emailModal.addEventListener("click", (e) => {
    if (e.target === el.emailModal) el.emailModal.close();
  });

  el.btnSendEmail.addEventListener("click", () => {
    const subject = encodeURIComponent(`day2 backup — ${selectedDate}`);
    const body = encodeURIComponent(buildEmailSummaryText());
    window.location.href = `mailto:${encodeURIComponent(activeEmail)}?subject=${subject}&body=${body}`;
    el.modalFeedback.textContent = `Opened your email app for ${activeEmail}.`;
  });

  el.btnCopyBackup.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(buildEmailSummaryText());
      el.modalFeedback.textContent = "Copied list & backup to clipboard.";
      showToast("Copied backup");
    } catch {
      el.modalFeedback.textContent = "Clipboard access unavailable here.";
    }
  });

  el.btnExportJson.addEventListener("click", () => {
    const payload = { email: activeEmail, ...state };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `day2-${activeEmail.replace(/[^a-z0-9]/gi, "_")}-${todayKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
    el.modalFeedback.textContent = "Backup downloaded.";
  });

  el.importFile.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) importBackupFile(file, el.modalFeedback, false);
    el.importFile.value = "";
  });

  el.btnSwitchEmail.addEventListener("click", () => {
    el.emailModal.close();
    activeEmail = "";
    localStorage.removeItem(ACTIVE_EMAIL_KEY);
    showScreen();
  });

  showScreen();
})();
