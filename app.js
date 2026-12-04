(() => {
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

  function seedState() {
    const today = toDateKey(new Date());
    return {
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
    };
  }

  function loadProfile(email) {
    const key = profileKey(email);
    try {
      const existing = localStorage.getItem(key);
      if (existing) {
        const parsed = JSON.parse(existing);
        return {
          days: parsed.days || {},
          routines: Array.isArray(parsed.routines) ? parsed.routines : [],
          dismissedCarryoverFor: parsed.dismissedCarryoverFor || null,
        };
      }
      // Migrate legacy local data into first email profile if present
      for (const legacyKey of LEGACY_KEYS) {
        const legacyRaw = localStorage.getItem(legacyKey);
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw);
          const migrated = {
            days: parsed.days || {},
            routines: Array.isArray(parsed.routines) ? parsed.routines : [],
            dismissedCarryoverFor: parsed.dismissedCarryoverFor || null,
          };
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

  const el = {
    authScreen: document.getElementById("auth-screen"),
    authForm: document.getElementById("auth-form"),
    authEmailInput: document.getElementById("auth-email-input"),
    authImportFile: document.getElementById("auth-import-file"),
    authFeedback: document.getElementById("auth-feedback"),
    appScreen: document.getElementById("app-screen"),
    btnEmailMenu: document.getElementById("btn-email-menu"),
    headerEmailLabel: document.getElementById("header-email-label"),
    btnInstall: document.getElementById("btn-install"),
    btnTheme: document.getElementById("btn-theme"),
    iconSun: document.getElementById("icon-sun"),
    iconMoon: document.getElementById("icon-moon"),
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

  // --- Theme ---
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark";
    el.iconSun.classList.toggle("hidden", !isDark);
    el.iconMoon.classList.toggle("hidden", isDark);
    localStorage.setItem(THEME_KEY, theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", isDark ? "#080808" : "#0a0a0a");
    }
  }

  applyTheme(localStorage.getItem(THEME_KEY) || "light");

  // --- PWA Install & Service Worker ---
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!isStandalone) el.btnInstall.classList.remove("hidden");
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    el.btnInstall.classList.add("hidden");
  });

  el.btnInstall.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === "accepted") {
      deferredInstallPrompt = null;
      el.btnInstall.classList.add("hidden");
    }
  });

  if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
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

  // --- Queries ---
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

  // --- Render ---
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
      btn.addEventListener("click", () => {
        selectedDate = key;
        weekAnchor = startOfWeek(key);
        render();
      });
      el.weekStrip.appendChild(btn);
    }
  }

  function render() {
    if (!activeEmail) return;
    const allTasks = getTasksForDay(selectedDate);

    el.dayRelative.textContent = relativeBadge(selectedDate, todayKey);
    el.btnToday.classList.toggle("hidden", selectedDate === todayKey);
    el.dayTitle.textContent = formatDayTitle(selectedDate);
    el.datePicker.value = selectedDate;

    renderWeekStrip();

    const total = allTasks.length;
    const done = allTasks.filter((t) => t.done).length;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    el.progressFill.style.width = `${pct}%`;
    el.progressLabel.textContent = `${done} / ${total} · ${pct}%`;

    const day = state.days[selectedDate];
    el.focusInput.value = day?.focus || "";
    el.notesInput.value = day?.notes || "";

    const pastCount = countUnfinishedPast();
    const showCarry =
      selectedDate === todayKey &&
      pastCount > 0 &&
      state.dismissedCarryoverFor !== todayKey;
    el.carryoverBanner.classList.toggle("hidden", !showCarry);
    if (showCarry) {
      el.carryoverText.textContent = `${pastCount} unfinished from earlier`;
    }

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

    const hasRegularDone = (state.days[selectedDate]?.tasks || []).some((t) => t.done);
    el.btnClearDone.classList.toggle("hidden", !hasRegularDone);
  }

  function createTaskRow(task) {
    const li = document.createElement("li");
    li.className = `task-item${task.done ? " done" : ""}`;

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "check-btn";
    checkBtn.setAttribute("aria-label", task.done ? "Mark incomplete" : "Mark complete");
    checkBtn.innerHTML = `<span class="check-box">${
      task.done
        ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
        : ""
    }</span>`;
    checkBtn.addEventListener("click", () => toggleTask(task));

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
    delBtn.addEventListener("click", () => deleteTask(task));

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
      render();
    }

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit();
      } else if (e.key === "Escape") {
        committed = true;
        render();
      }
    });
    input.addEventListener("blur", commit);
  }

  // --- Mutations ---
  function toggleTask(task) {
    const day = ensureDay(selectedDate);
    if (task.isRoutine) {
      day.routineDone[task.id] = !day.routineDone[task.id];
    } else {
      const target = day.tasks.find((t) => t.id === task.id);
      if (target) target.done = !target.done;
    }
    saveState();
    render();
  }

  function deleteTask(task) {
    if (task.isRoutine) {
      state.routines = state.routines.filter((r) => r.id !== task.id);
    } else {
      const day = ensureDay(selectedDate);
      day.tasks = day.tasks.filter((t) => t.id !== task.id);
    }
    saveState();
    render();
  }

  // --- Email Backup Builder ---
  function buildEmailSummaryText() {
    const day = state.days[selectedDate] || {};
    const tasks = getTasksForDay(selectedDate);
    const lines = [
      `day2 — ${formatDayTitle(selectedDate)} (${activeEmail})`,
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
        state = {
          days: parsed.days || {},
          routines: Array.isArray(parsed.routines) ? parsed.routines : [],
          dismissedCarryoverFor: parsed.dismissedCarryoverFor || null,
        };
        saveState();
        showScreen();
        feedbackEl.textContent = "Backup restored.";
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

    if (isRepeatDaily) {
      state.routines.push({
        id: uid(),
        text,
        tag: selectedTag,
        high: isHighPriority,
        createdDate: selectedDate,
      });
    } else {
      ensureDay(selectedDate).tasks.push({
        id: uid(),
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
    render();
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
      render();
    });
  });

  el.searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    render();
  });

  el.btnClearDone.addEventListener("click", () => {
    const day = ensureDay(selectedDate);
    day.tasks = day.tasks.filter((t) => !t.done);
    saveState();
    render();
  });

  el.btnPrevDay.addEventListener("click", () => {
    selectedDate = addDays(selectedDate, -1);
    weekAnchor = startOfWeek(selectedDate);
    render();
  });

  el.btnNextDay.addEventListener("click", () => {
    selectedDate = addDays(selectedDate, 1);
    weekAnchor = startOfWeek(selectedDate);
    render();
  });

  el.btnToday.addEventListener("click", () => {
    selectedDate = todayKey;
    weekAnchor = startOfWeek(todayKey);
    render();
  });

  el.datePicker.addEventListener("change", (e) => {
    if (e.target.value) {
      selectedDate = e.target.value;
      weekAnchor = startOfWeek(selectedDate);
      render();
    }
  });

  el.btnTheme.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });

  el.focusInput.addEventListener("input", (e) => {
    ensureDay(selectedDate).focus = e.target.value;
    saveState();
  });

  let saveTimer = null;
  el.notesInput.addEventListener("input", (e) => {
    el.saveStatus.textContent = "Saving...";
    ensureDay(selectedDate).notes = e.target.value;
    saveState();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      el.saveStatus.textContent = `Saved · ${activeEmail}`;
    }, 300);
  });

  el.btnCarryover.addEventListener("click", () => {
    const today = ensureDay(todayKey);
    for (const [key, day] of Object.entries(state.days)) {
      if (key < todayKey && Array.isArray(day.tasks)) {
        const keep = [];
        for (const t of day.tasks) {
          if (!t.done) {
            today.tasks.push({ ...t, id: uid() });
          } else {
            keep.push(t);
          }
        }
        day.tasks = keep;
      }
    }
    saveState();
    render();
  });

  el.btnDismissCarryover.addEventListener("click", () => {
    state.dismissedCarryoverFor = todayKey;
    saveState();
    render();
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
