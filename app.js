(() => {
  const APP_VERSION = "1.9.0";
  const ACTIVE_EMAIL_KEY = "day2_active_email";
  const PROFILE_PREFIX = "day2_profile_";
  const SUPABASE_CFG_KEY = "day2_supabase_cfg";
  const LEGACY_KEYS = ["day2_v1", "daybook_v1"];
  const THEME_KEY = "day2_bw_theme";
  const RING_CIRCUMFERENCE = 2 * Math.PI * 20;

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

  function relativeHeading(key, todayKey) {
    if (key === todayKey) return "Today";
    if (key === addDays(todayKey, -1)) return "Yesterday";
    if (key === addDays(todayKey, 1)) return "Tomorrow";
    return parseDateKey(key).toLocaleDateString(undefined, { weekday: "long" });
  }

  function formatDaySub(key) {
    return parseDateKey(key)
      .toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      })
      .toUpperCase();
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
      updatedAt: Number(raw?.updatedAt) || 0,
    };
  }

  function seedState() {
    const today = toDateKey(new Date());
    return normalizeState({
      days: {
        [today]: {
          tasks: [{ id: uid(), text: "Add your first task above", done: false }],
        },
      },
      routines: [],
      dismissedCarryoverFor: null,
      updatedAt: 0,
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
      // Fallback
    }
    const fresh = seedState();
    localStorage.setItem(key, JSON.stringify(fresh));
    return fresh;
  }

  function ensureDay(key) {
    if (!state.days[key]) {
      state.days[key] = { tasks: [], routineDone: {} };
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

  function getSupabaseConfig() {
    const globalCfg = window.DAY2_SUPABASE || {};
    if (globalCfg.url && globalCfg.anonKey) {
      return { url: globalCfg.url.trim(), anonKey: globalCfg.anonKey.trim() };
    }
    try {
      const saved = JSON.parse(localStorage.getItem(SUPABASE_CFG_KEY) || "null");
      if (saved?.url && saved?.anonKey) {
        return { url: saved.url.trim(), anonKey: saved.anonKey.trim() };
      }
    } catch {
      // Ignore
    }
    return { url: "", anonKey: "" };
  }

  const todayKey = toDateKey(new Date());
  let activeEmail = localStorage.getItem(ACTIVE_EMAIL_KEY) || "";
  let state = activeEmail ? loadProfile(activeEmail) : seedState();
  let selectedDate = todayKey;
  let isRepeatDaily = false;
  let activeFilter = "all";
  let deferredInstallPrompt = null;
  let swRegistration = null;
  let newlyAddedId = null;

  let authMode = "signin";
  let sbClient = null;
  let sbUser = null;
  let syncState = "local";
  let cloudSyncTimer = null;

  const el = {
    authScreen: document.getElementById("auth-screen"),
    authTitle: document.getElementById("auth-title"),
    authDesc: document.getElementById("auth-desc"),
    authModeTabs: document.getElementById("auth-mode-tabs"),
    tabSignin: document.getElementById("tab-signin"),
    tabSignup: document.getElementById("tab-signup"),
    authForm: document.getElementById("auth-form"),
    authEmailInput: document.getElementById("auth-email-input"),
    authPasswordWrap: document.getElementById("auth-password-wrap"),
    authPasswordInput: document.getElementById("auth-password-input"),
    authSubmitBtn: document.getElementById("auth-submit-btn"),
    authFeedback: document.getElementById("auth-feedback"),
    appScreen: document.getElementById("app-screen"),
    btnScore: document.getElementById("btn-score"),
    headerScoreVal: document.getElementById("header-score-val"),
    btnEmailMenu: document.getElementById("btn-email-menu"),
    syncDot: document.getElementById("sync-dot"),
    headerEmailLabel: document.getElementById("header-email-label"),
    btnSettings: document.getElementById("btn-settings"),
    updateDot: document.getElementById("update-dot"),
    dayHero: document.querySelector(".day-hero"),
    btnDayTitle: document.getElementById("btn-day-title"),
    dayHeading: document.getElementById("day-heading"),
    dayTitle: document.getElementById("day-title"),
    btnPrevDay: document.getElementById("btn-prev-day"),
    btnNextDay: document.getElementById("btn-next-day"),
    ringWrap: document.getElementById("ring-wrap"),
    ringFill: document.getElementById("ring-fill"),
    progressLabel: document.getElementById("progress-label"),
    carryoverBanner: document.getElementById("carryover-banner"),
    carryoverText: document.getElementById("carryover-text"),
    btnCarryover: document.getElementById("btn-carryover"),
    btnDismissCarryover: document.getElementById("btn-dismiss-carryover"),
    addForm: document.getElementById("add-form"),
    taskInput: document.getElementById("task-input"),
    btnRepeatDaily: document.getElementById("btn-repeat-daily"),
    tabGlider: document.getElementById("tab-glider"),
    filterBtns: document.querySelectorAll(".seg-btn"),
    countAll: document.getElementById("count-all"),
    countActive: document.getElementById("count-active"),
    countDone: document.getElementById("count-done"),
    btnClearDone: document.getElementById("btn-clear-done"),
    taskSurface: document.getElementById("task-surface"),
    taskList: document.getElementById("task-list"),
    emptyState: document.getElementById("empty-state"),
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
    cloudDetails: document.getElementById("cloud-details"),
    cloudConfigBadge: document.getElementById("cloud-config-badge"),
    supabaseConfigForm: document.getElementById("supabase-config-form"),
    sbUrlInput: document.getElementById("sb-url-input"),
    sbKeyInput: document.getElementById("sb-key-input"),
    cloudConfigMsg: document.getElementById("cloud-config-msg"),
    appVersionLabel: document.getElementById("app-version-label"),
    btnUpdateApp: document.getElementById("btn-update-app"),
    updateStatusMsg: document.getElementById("update-status-msg"),
    themeModeLabel: document.getElementById("theme-mode-label"),
    btnTheme: document.getElementById("btn-theme"),
    settingsInstallRow: document.getElementById("settings-install-row"),
    btnSettingsInstall: document.getElementById("btn-settings-install"),
    // Account modal
    emailModal: document.getElementById("email-modal"),
    modalEmailTitle: document.getElementById("modal-email-title"),
    btnCloseEmailModal: document.getElementById("btn-close-email-modal"),
    syncStatusHeading: document.getElementById("sync-status-heading"),
    syncStatusDetail: document.getElementById("sync-status-detail"),
    btnSyncNow: document.getElementById("btn-sync-now"),
    btnOpenCloudSettings: document.getElementById("btn-open-cloud-settings"),
    btnExportJson: document.getElementById("btn-export-json"),
    importFile: document.getElementById("import-file"),
    btnSwitchEmail: document.getElementById("btn-switch-email"),
    modalFeedback: document.getElementById("modal-feedback"),
  };

  el.appVersionLabel.textContent = `Version ${APP_VERSION}`;

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("visible"), 1600);
  }

  function animateDaySwitch() {
    el.dayHero.classList.remove("switching");
    void el.dayHero.offsetWidth;
    el.dayHero.classList.add("switching");
  }

  function bumpScorePill() {
    el.btnScore.classList.remove("bump");
    void el.btnScore.offsetWidth;
    el.btnScore.classList.add("bump");
  }

  function positionTabGlider() {
    const idx = activeFilter === "active" ? 1 : activeFilter === "done" ? 2 : 0;
    el.tabGlider.style.transform = `translateX(${idx * 100}%)`;
  }

  function setSyncState(next) {
    syncState = next;
    el.syncDot.className = "sync-dot";
    if (next === "synced") el.syncDot.classList.add("synced");
    if (next === "syncing") el.syncDot.classList.add("syncing");
    renderSyncStatusModal();
  }

  function renderSyncStatusModal() {
    const connected = Boolean(sbClient && sbUser);
    el.btnSyncNow.classList.toggle("hidden", !connected);
    el.btnOpenCloudSettings.classList.toggle("hidden", connected);

    if (!sbClient) {
      el.syncStatusHeading.textContent = "Saved on this device";
      el.syncStatusDetail.textContent =
        "Connect Supabase in Settings if you want automatic sync across your phone and PC.";
      return;
    }
    if (!sbUser) {
      el.syncStatusHeading.textContent = "Signed out of cloud sync";
      el.syncStatusDetail.textContent = "Sign in to sync your tasks across devices.";
      return;
    }
    if (syncState === "syncing") {
      el.syncStatusHeading.textContent = "Syncing...";
      el.syncStatusDetail.textContent = "Saving to your email account.";
    } else if (syncState === "offline") {
      el.syncStatusHeading.textContent = "Offline";
      el.syncStatusDetail.textContent = "Will auto-sync when back online.";
    } else if (syncState === "error") {
      el.syncStatusHeading.textContent = "Sync paused";
      el.syncStatusDetail.textContent = "Tap Sync Now to retry.";
    } else {
      el.syncStatusHeading.textContent = "Auto-saved to your email";
      el.syncStatusDetail.textContent = "Tasks and score sync automatically.";
    }
  }

  // --- Supabase Sync ---
  function initSupabaseClient() {
    const cfg = getSupabaseConfig();
    el.sbUrlInput.value = cfg.url;
    el.sbKeyInput.value = cfg.anonKey;
    el.cloudConfigBadge.textContent = cfg.url && cfg.anonKey ? "Ready" : "Not set";

    if (cfg.url && cfg.anonKey && window.supabase?.createClient) {
      sbClient = window.supabase.createClient(cfg.url, cfg.anonKey);
    } else {
      sbClient = null;
      sbUser = null;
    }
    updateAuthUiMode();
  }

  async function pushStateToCloud() {
    if (!sbClient || !sbUser) return;
    if (!navigator.onLine) {
      setSyncState("offline");
      return;
    }
    setSyncState("syncing");
    try {
      const { error } = await sbClient.from("day2_user_data").upsert(
        {
          user_id: sbUser.id,
          email: activeEmail,
          data: state,
          updated_at: new Date(state.updatedAt || Date.now()).toISOString(),
        },
        { onConflict: "user_id" }
      );
      if (error) throw error;
      setSyncState("synced");
    } catch {
      setSyncState("error");
    }
  }

  async function pullAndMergeCloud() {
    if (!sbClient || !sbUser) return;
    if (!navigator.onLine) {
      setSyncState("offline");
      return;
    }
    setSyncState("syncing");
    try {
      const { data: row, error } = await sbClient
        .from("day2_user_data")
        .select("data, updated_at")
        .eq("user_id", sbUser.id)
        .maybeSingle();
      if (error) throw error;

      if (row?.data) {
        const cloudState = normalizeState(row.data);
        if (cloudState.updatedAt >= (state.updatedAt || 0)) {
          state = cloudState;
          localStorage.setItem(profileKey(activeEmail), JSON.stringify(state));
          render();
          setSyncState("synced");
          return;
        }
      }
      await pushStateToCloud();
    } catch {
      setSyncState("error");
    }
  }

  function scheduleCloudSync() {
    if (!sbClient || !sbUser) return;
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => pushStateToCloud(), 450);
  }

  function saveState() {
    if (!activeEmail) return;
    state.updatedAt = Date.now();
    localStorage.setItem(profileKey(activeEmail), JSON.stringify(state));
    scheduleCloudSync();
  }

  // --- Theme ---
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark";
    localStorage.setItem(THEME_KEY, theme);
    el.themeModeLabel.textContent = isDark ? "Dark" : "Light";
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", isDark ? "#070708" : "#09090b");
    }
  }

  applyTheme(localStorage.getItem(THEME_KEY) || "light");

  // --- PWA Install & Update ---
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!isStandalone) el.settingsInstallRow.classList.remove("hidden");
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    el.settingsInstallRow.classList.add("hidden");
  });

  el.btnSettingsInstall.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === "accepted") {
      deferredInstallPrompt = null;
      el.settingsInstallRow.classList.add("hidden");
    }
  });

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
    el.updateStatusMsg.textContent = "Updating...";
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
      el.updateStatusMsg.textContent = "Reloading...";
      setTimeout(() => window.location.reload(), 350);
    } catch {
      el.updateStatusMsg.textContent = "Offline. Try when connected.";
    }
  }

  // --- Auth UI ---
  function updateAuthUiMode() {
    const cloudEnabled = Boolean(sbClient);
    el.authModeTabs.classList.toggle("hidden", !cloudEnabled);
    el.authPasswordWrap.classList.toggle("hidden", !cloudEnabled);
    el.authPasswordInput.required = cloudEnabled;

    if (!cloudEnabled) {
      el.authTitle.textContent = "Welcome to day2";
      el.authDesc.textContent = "Enter your email to keep your daily list and score.";
      el.authSubmitBtn.textContent = "Continue →";
      return;
    }

    const isSignup = authMode === "signup";
    el.tabSignin.classList.toggle("active", !isSignup);
    el.tabSignup.classList.toggle("active", isSignup);
    el.authPasswordInput.autocomplete = isSignup ? "new-password" : "current-password";
    el.authTitle.textContent = isSignup ? "Create account" : "Sign in";
    el.authDesc.textContent = "Your list and score sync automatically with your email.";
    el.authSubmitBtn.textContent = isSignup ? "Create account →" : "Sign in →";
  }

  function signInLocalProfile(email) {
    activeEmail = email.trim().toLowerCase();
    localStorage.setItem(ACTIVE_EMAIL_KEY, activeEmail);
    state = loadProfile(activeEmail);
    showScreen();
  }

  function showScreen() {
    const hasAccess = sbClient ? Boolean(sbUser && isValidEmail(activeEmail)) : isValidEmail(activeEmail);
    el.authScreen.classList.toggle("hidden", hasAccess);
    el.appScreen.classList.toggle("hidden", !hasAccess);
    if (hasAccess) {
      el.headerEmailLabel.textContent = activeEmail.split("@")[0];
      el.modalEmailTitle.textContent = activeEmail;
      setSyncState(sbClient && sbUser ? syncState : "local");
      render();
    } else {
      el.authFeedback.textContent = "";
      updateAuthUiMode();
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

  // --- Render ---
  function renderProgressAndHeaderStats(allTasks) {
    el.headerScoreVal.textContent = String(state.stats?.totalPoints || 0);
    const total = allTasks.length;
    const done = allTasks.filter((t) => t.done).length;
    const open = total - done;

    el.countAll.textContent = String(total);
    el.countActive.textContent = String(open);
    el.countDone.textContent = String(done);

    el.ringWrap.classList.toggle("hidden", total === 0);
    if (total > 0) {
      const ratio = done / total;
      el.ringFill.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
      el.progressLabel.textContent = `${done}/${total}`;
    }

    const hasRegularDone = (state.days[selectedDate]?.tasks || []).some((t) => t.done);
    el.btnClearDone.classList.toggle("hidden", !hasRegularDone);
  }

  function renderTaskListOnly(allTasks = getTasksForDay(selectedDate)) {
    const filtered = allTasks.filter((t) => {
      if (activeFilter === "active" && t.done) return false;
      if (activeFilter === "done" && !t.done) return false;
      return true;
    });

    el.taskList.innerHTML = "";
    const isEmpty = filtered.length === 0;
    el.taskSurface.classList.toggle("is-empty", isEmpty);
    el.emptyState.classList.toggle("hidden", !isEmpty);
    for (const task of filtered) {
      el.taskList.appendChild(createTaskRow(task));
    }
    newlyAddedId = null;
  }

  function render() {
    if (!activeEmail) return;
    const allTasks = getTasksForDay(selectedDate);

    el.dayHeading.textContent = relativeHeading(selectedDate, todayKey);
    el.dayTitle.textContent = formatDaySub(selectedDate);
    positionTabGlider();

    renderProgressAndHeaderStats(allTasks);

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
    animateDaySwitch();
    render();
  }

  const CHECK_SVG = `<svg class="check-svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

  function createTaskRow(task) {
    const li = document.createElement("li");
    li.className = `task-item${task.done ? " done" : ""}${task.id === newlyAddedId ? " entering" : ""}`;
    li.dataset.taskId = task.id;

    const inner = document.createElement("div");
    inner.className = "task-item-inner";

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "check-btn";
    checkBtn.setAttribute("aria-label", task.done ? "Mark incomplete" : "Mark complete");
    checkBtn.innerHTML = `<span class="check-box">${CHECK_SVG}</span>`;
    checkBtn.addEventListener("click", () => toggleTask(task, li, checkBtn));

    const main = document.createElement("div");
    main.className = "task-main";

    const textEl = document.createElement("div");
    textEl.className = "task-text";
    textEl.textContent = task.text;
    textEl.addEventListener("click", () => startEdit(main, textEl, task));
    main.appendChild(textEl);

    if (task.isRoutine) {
      const badge = document.createElement("span");
      badge.className = "daily-pill";
      badge.textContent = "Daily";
      main.appendChild(badge);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "del-btn";
    delBtn.setAttribute("aria-label", "Delete task");
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", () => deleteTask(task, li));

    inner.appendChild(checkBtn);
    inner.appendChild(main);
    inner.appendChild(delBtn);
    li.appendChild(inner);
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

    const stillVisible =
      activeFilter === "all" ||
      (activeFilter === "active" && !nowDone) ||
      (activeFilter === "done" && nowDone);

    if (stillVisible && liEl) {
      liEl.classList.toggle("done", nowDone);
      checkBtnEl.setAttribute("aria-label", nowDone ? "Mark incomplete" : "Mark complete");
      renderProgressAndHeaderStats(getTasksForDay(selectedDate));
    } else if (liEl) {
      liEl.classList.add("exiting");
      setTimeout(() => render(), 210);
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
        renderTaskListOnly();
      }, 210);
    } else {
      render();
    }
  }

  function importBackupFile(file, feedbackEl) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed.days !== "object") throw new Error("Invalid");
        state = normalizeState(parsed);
        saveState();
        render();
        feedbackEl.textContent = "Imported.";
        showToast("Imported");
      } catch {
        feedbackEl.textContent = "Invalid backup file.";
      }
    };
    reader.readAsText(file);
  }

  // --- Auth Listeners ---
  el.tabSignin.addEventListener("click", () => {
    authMode = "signin";
    el.authFeedback.textContent = "";
    updateAuthUiMode();
  });

  el.tabSignup.addEventListener("click", () => {
    authMode = "signup";
    el.authFeedback.textContent = "";
    updateAuthUiMode();
  });

  el.authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = el.authEmailInput.value.trim().toLowerCase();
    if (!isValidEmail(email)) {
      el.authFeedback.textContent = "Enter a valid email address.";
      return;
    }

    if (!sbClient) {
      signInLocalProfile(email);
      return;
    }

    const password = el.authPasswordInput.value;
    if (password.length < 6) {
      el.authFeedback.textContent = "Password must be at least 6 characters.";
      return;
    }

    el.authSubmitBtn.disabled = true;
    el.authFeedback.textContent = authMode === "signup" ? "Creating account..." : "Signing in...";

    try {
      if (authMode === "signup") {
        const { data, error } = await sbClient.auth.signUp({ email, password });
        if (error) throw error;
        if (!data.session) {
          el.authFeedback.textContent = "Check your email to confirm, then sign in.";
          el.authSubmitBtn.disabled = false;
          return;
        }
        sbUser = data.user;
      } else {
        const { data, error } = await sbClient.auth.signInWithPassword({ email, password });
        if (error) throw error;
        sbUser = data.user;
      }

      activeEmail = email;
      localStorage.setItem(ACTIVE_EMAIL_KEY, activeEmail);
      state = loadProfile(activeEmail);
      showScreen();
      await pullAndMergeCloud();
      showToast("Synced");
    } catch (err) {
      el.authFeedback.textContent = err?.message || "Could not sign in.";
    } finally {
      el.authSubmitBtn.disabled = false;
    }
  });

  // --- App Listeners ---
  el.addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = el.taskInput.value.trim();
    if (!text) return;

    const newId = uid();
    newlyAddedId = newId;

    if (isRepeatDaily) {
      state.routines.push({ id: newId, text, createdDate: selectedDate });
    } else {
      ensureDay(selectedDate).tasks.push({ id: newId, text, done: false });
    }

    el.taskInput.value = "";
    isRepeatDaily = false;
    el.btnRepeatDaily.classList.remove("active");
    el.btnRepeatDaily.setAttribute("aria-pressed", "false");
    saveState();

    const allTasks = getTasksForDay(selectedDate);
    renderProgressAndHeaderStats(allTasks);
    renderTaskListOnly(allTasks);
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
      positionTabGlider();
      renderTaskListOnly();
    });
  });

  el.btnClearDone.addEventListener("click", () => {
    const day = ensureDay(selectedDate);
    day.tasks = day.tasks.filter((t) => !t.done);
    saveState();
    render();
    showToast("Cleared");
  });

  el.btnPrevDay.addEventListener("click", () => switchDay(addDays(selectedDate, -1)));
  el.btnNextDay.addEventListener("click", () => switchDay(addDays(selectedDate, 1)));
  el.btnDayTitle.addEventListener("click", () => switchDay(todayKey));

  let touchStartX = 0;
  let touchStartY = 0;
  el.dayHero.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    },
    { passive: true }
  );
  el.dayHero.addEventListener(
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
    el.cloudConfigMsg.textContent = "";
    el.settingsModal.showModal();
  });
  el.btnCloseSettingsModal.addEventListener("click", () => el.settingsModal.close());
  el.settingsModal.addEventListener("click", (e) => {
    if (e.target === el.settingsModal) el.settingsModal.close();
  });
  el.btnUpdateApp.addEventListener("click", checkAndUpdateApp);

  el.supabaseConfigForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const url = el.sbUrlInput.value.trim().replace(/\/+$/, "");
    const anonKey = el.sbKeyInput.value.trim();

    if (!url || !anonKey) {
      localStorage.removeItem(SUPABASE_CFG_KEY);
      initSupabaseClient();
      el.cloudConfigMsg.textContent = "Cleared.";
      showScreen();
      return;
    }

    if (!/^https:\/\/.+\.supabase\.co$/i.test(url)) {
      el.cloudConfigMsg.textContent = "Enter a valid https://...supabase.co URL.";
      return;
    }

    localStorage.setItem(SUPABASE_CFG_KEY, JSON.stringify({ url, anonKey }));
    initSupabaseClient();
    el.settingsModal.close();
    showToast("Cloud sync ready — sign in");
    showScreen();
  });

  // Account Modal
  el.btnEmailMenu.addEventListener("click", () => {
    el.modalFeedback.textContent = "";
    renderSyncStatusModal();
    el.emailModal.showModal();
  });
  el.btnCloseEmailModal.addEventListener("click", () => el.emailModal.close());
  el.emailModal.addEventListener("click", (e) => {
    if (e.target === el.emailModal) el.emailModal.close();
  });

  el.btnSyncNow.addEventListener("click", async () => {
    el.modalFeedback.textContent = "Syncing...";
    await pullAndMergeCloud();
    el.modalFeedback.textContent = syncState === "synced" ? "Synced." : "Sync failed.";
  });

  el.btnOpenCloudSettings.addEventListener("click", () => {
    el.emailModal.close();
    el.cloudDetails.open = true;
    el.settingsModal.showModal();
    el.sbUrlInput.focus();
  });

  el.btnExportJson.addEventListener("click", () => {
    const payload = { email: activeEmail, ...state };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `day2-${todayKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
    el.modalFeedback.textContent = "Exported.";
  });

  el.importFile.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) importBackupFile(file, el.modalFeedback);
    el.importFile.value = "";
  });

  el.btnSwitchEmail.addEventListener("click", async () => {
    el.emailModal.close();
    if (sbClient && sbUser) {
      await sbClient.auth.signOut().catch(() => {});
      sbUser = null;
    }
    activeEmail = "";
    localStorage.removeItem(ACTIVE_EMAIL_KEY);
    showScreen();
  });

  window.addEventListener("online", () => {
    if (sbClient && sbUser) pullAndMergeCloud();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && sbClient && sbUser) {
      pullAndMergeCloud();
    }
  });

  async function boot() {
    initSupabaseClient();
    if (sbClient) {
      try {
        const { data } = await sbClient.auth.getSession();
        if (data?.session?.user) {
          sbUser = data.session.user;
          activeEmail = (sbUser.email || activeEmail || "").toLowerCase();
          if (activeEmail) {
            localStorage.setItem(ACTIVE_EMAIL_KEY, activeEmail);
            state = loadProfile(activeEmail);
          }
          showScreen();
          await pullAndMergeCloud();
          return;
        }
      } catch {
        // Offline fallback
      }
    }
    showScreen();
  }

  boot();
})();
