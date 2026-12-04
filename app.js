(() => {
  const STORAGE_KEY = "day2_v1";
  const LEGACY_STORAGE_KEY = "daybook_v1";
  const THEME_KEY = "day2_theme";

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

  function formatSubDate(key) {
    return parseDateKey(key).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  }

  function uid() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function loadState() {
    try {
      const raw =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          days: parsed.days || {},
          routines: Array.isArray(parsed.routines) ? parsed.routines : [],
          dismissedCarryoverFor: parsed.dismissedCarryoverFor || null,
        };
      }
    } catch {
      // Fallback if storage is unreadable
    }
    return seedState();
  }

  function seedState() {
    const today = toDateKey(new Date());
    return {
      days: {
        [today]: {
          notes: "",
          tasks: [
            { id: uid(), text: "Pick one important thing for today", done: false },
            { id: uid(), text: "Drink water & take a short break", done: false },
          ],
        },
      },
      routines: [],
      dismissedCarryoverFor: null,
    };
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function ensureDay(key) {
    if (!state.days[key]) {
      state.days[key] = { notes: "", tasks: [], routineDone: {} };
    }
    if (!Array.isArray(state.days[key].tasks)) {
      state.days[key].tasks = [];
    }
    if (!state.days[key].routineDone) {
      state.days[key].routineDone = {};
    }
    return state.days[key];
  }

  let state = loadState();
  const todayKey = toDateKey(new Date());
  let selectedDate = todayKey;
  let repeatNext = false;
  let deferredInstallPrompt = null;

  const el = {
    btnInstall: document.getElementById("btn-install"),
    btnTheme: document.getElementById("btn-theme"),
    iconSun: document.getElementById("icon-sun"),
    iconMoon: document.getElementById("icon-moon"),
    btnBackup: document.getElementById("btn-backup"),
    btnPrevDay: document.getElementById("btn-prev-day"),
    btnNextDay: document.getElementById("btn-next-day"),
    btnDayLabel: document.getElementById("btn-day-label"),
    dayHeading: document.getElementById("day-heading"),
    daySub: document.getElementById("day-sub"),
    datePicker: document.getElementById("date-picker"),
    progressWrap: document.getElementById("progress-wrap"),
    progressFill: document.getElementById("progress-fill"),
    progressText: document.getElementById("progress-text"),
    carryover: document.getElementById("carryover"),
    carryoverMsg: document.getElementById("carryover-msg"),
    btnCarryover: document.getElementById("btn-carryover"),
    btnDismissCarryover: document.getElementById("btn-dismiss-carryover"),
    addForm: document.getElementById("add-form"),
    taskInput: document.getElementById("task-input"),
    btnRepeatToggle: document.getElementById("btn-repeat-toggle"),
    taskList: document.getElementById("task-list"),
    emptyState: document.getElementById("empty-state"),
    listFooter: document.getElementById("list-footer"),
    btnClearDone: document.getElementById("btn-clear-done"),
    noteInput: document.getElementById("note-input"),
    menuModal: document.getElementById("menu-modal"),
    btnCloseModal: document.getElementById("btn-close-modal"),
    btnPickDate: document.getElementById("btn-pick-date"),
    btnJumpToday: document.getElementById("btn-jump-today"),
    btnExport: document.getElementById("btn-export"),
    importFile: document.getElementById("import-file"),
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
      metaTheme.setAttribute("content", isDark ? "#111211" : "#faf9f6");
    }
  }

  const savedTheme =
    localStorage.getItem(THEME_KEY) ||
    (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  applyTheme(savedTheme);

  // --- PWA Install & Service Worker ---
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!isStandalone) {
      el.btnInstall.classList.remove("hidden");
    }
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

  // --- Data ---
  function getTasksForDay(dateKey) {
    const day = state.days[dateKey];
    const regular = (day?.tasks || []).map((t) => ({ ...t, isRoutine: false }));
    const routineDone = day?.routineDone || {};
    const routines = state.routines
      .filter((r) => dateKey >= r.createdDate)
      .map((r) => ({
        id: r.id,
        text: r.text,
        done: Boolean(routineDone[r.id]),
        isRoutine: true,
      }));
    return [...routines, ...regular];
  }

  function countUnfinishedPast() {
    let count = 0;
    for (const [key, day] of Object.entries(state.days)) {
      if (key < todayKey && Array.isArray(day.tasks)) {
        count += day.tasks.filter((t) => !t.done).length;
      }
    }
    return count;
  }

  // --- Render ---
  function render() {
    const tasks = getTasksForDay(selectedDate);
    el.dayHeading.textContent = relativeHeading(selectedDate, todayKey);
    el.daySub.textContent = formatSubDate(selectedDate);
    el.datePicker.value = selectedDate;

    // Progress
    const total = tasks.length;
    const done = tasks.filter((t) => t.done).length;
    el.progressWrap.classList.toggle("hidden", total === 0);
    if (total > 0) {
      const pct = Math.round((done / total) * 100);
      el.progressFill.style.width = `${pct}%`;
      el.progressText.textContent = `${done} of ${total}`;
    }

    // Carryover
    const pastCount = countUnfinishedPast();
    const showCarry =
      selectedDate === todayKey &&
      pastCount > 0 &&
      state.dismissedCarryoverFor !== todayKey;
    el.carryover.classList.toggle("hidden", !showCarry);
    if (showCarry) {
      el.carryoverMsg.textContent = `${pastCount} unfinished from earlier`;
    }

    // Tasks
    el.taskList.innerHTML = "";
    el.emptyState.classList.toggle("hidden", total > 0);
    for (const task of tasks) {
      el.taskList.appendChild(buildTaskRow(task));
    }

    const hasRegularDone = (state.days[selectedDate]?.tasks || []).some((t) => t.done);
    el.listFooter.classList.toggle("hidden", !hasRegularDone);

    // Note
    const day = state.days[selectedDate];
    el.noteInput.value = day?.notes || "";
    autoResizeNote();
  }

  function buildTaskRow(task) {
    const li = document.createElement("li");
    li.className = `task-item${task.done ? " done" : ""}`;

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "check-btn";
    checkBtn.setAttribute("aria-label", task.done ? "Mark incomplete" : "Mark complete");
    checkBtn.innerHTML = `<span class="check-circle">${
      task.done
        ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
        : ""
    }</span>`;
    checkBtn.addEventListener("click", () => toggleTask(task));

    const body = document.createElement("div");
    body.className = "task-body";

    const textEl = document.createElement("span");
    textEl.className = "task-text";
    textEl.textContent = task.text;
    textEl.addEventListener("click", () => startEdit(body, textEl, task));
    body.appendChild(textEl);

    if (task.isRoutine) {
      const badge = document.createElement("span");
      badge.className = "daily-badge";
      badge.textContent = "Daily";
      body.appendChild(badge);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "del-btn";
    delBtn.setAttribute("aria-label", "Delete task");
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", () => deleteTask(task));

    li.appendChild(checkBtn);
    li.appendChild(body);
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

    let finished = false;
    function commit() {
      if (finished) return;
      finished = true;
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
        finished = true;
        render();
      }
    });
    input.addEventListener("blur", commit);
  }

  function autoResizeNote() {
    el.noteInput.style.height = "auto";
    el.noteInput.style.height = `${Math.max(58, el.noteInput.scrollHeight)}px`;
  }

  // --- Actions ---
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

  el.addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = el.taskInput.value.trim();
    if (!text) return;

    if (repeatNext) {
      state.routines.push({
        id: uid(),
        text,
        createdDate: selectedDate,
      });
    } else {
      ensureDay(selectedDate).tasks.push({
        id: uid(),
        text,
        done: false,
      });
    }

    el.taskInput.value = "";
    repeatNext = false;
    el.btnRepeatToggle.classList.remove("active");
    el.btnRepeatToggle.setAttribute("aria-pressed", "false");
    saveState();
    render();
  });

  el.btnRepeatToggle.addEventListener("click", () => {
    repeatNext = !repeatNext;
    el.btnRepeatToggle.classList.toggle("active", repeatNext);
    el.btnRepeatToggle.setAttribute("aria-pressed", String(repeatNext));
  });

  el.btnPrevDay.addEventListener("click", () => {
    selectedDate = addDays(selectedDate, -1);
    render();
  });

  el.btnNextDay.addEventListener("click", () => {
    selectedDate = addDays(selectedDate, 1);
    render();
  });

  el.btnDayLabel.addEventListener("click", () => {
    if (selectedDate !== todayKey) {
      selectedDate = todayKey;
      render();
    } else if (typeof el.datePicker.showPicker === "function") {
      el.datePicker.showPicker();
    }
  });

  el.datePicker.addEventListener("change", (e) => {
    if (e.target.value) {
      selectedDate = e.target.value;
      render();
    }
  });

  el.btnTheme.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });

  el.btnClearDone.addEventListener("click", () => {
    const day = ensureDay(selectedDate);
    day.tasks = day.tasks.filter((t) => !t.done);
    saveState();
    render();
  });

  el.btnCarryover.addEventListener("click", () => {
    const today = ensureDay(todayKey);
    for (const [key, day] of Object.entries(state.days)) {
      if (key < todayKey && Array.isArray(day.tasks)) {
        const keep = [];
        for (const t of day.tasks) {
          if (!t.done) {
            today.tasks.push({ id: uid(), text: t.text, done: false });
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

  el.noteInput.addEventListener("input", (e) => {
    ensureDay(selectedDate).notes = e.target.value;
    saveState();
    autoResizeNote();
  });

  // Modal menu
  el.btnBackup.addEventListener("click", () => {
    el.modalFeedback.textContent = "";
    el.menuModal.showModal();
  });

  el.btnCloseModal.addEventListener("click", () => el.menuModal.close());
  el.menuModal.addEventListener("click", (e) => {
    if (e.target === el.menuModal) el.menuModal.close();
  });

  el.btnPickDate.addEventListener("click", () => {
    el.menuModal.close();
    if (typeof el.datePicker.showPicker === "function") {
      el.datePicker.showPicker();
    } else {
      el.datePicker.click();
    }
  });

  el.btnJumpToday.addEventListener("click", () => {
    selectedDate = todayKey;
    el.menuModal.close();
    render();
  });

  el.btnExport.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `day2-backup-${todayKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
    el.modalFeedback.textContent = "Backup downloaded.";
  });

  el.importFile.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed.days !== "object") throw new Error("Invalid");
        state = {
          days: parsed.days || {},
          routines: Array.isArray(parsed.routines) ? parsed.routines : [],
          dismissedCarryoverFor: parsed.dismissedCarryoverFor || null,
        };
        saveState();
        render();
        el.modalFeedback.textContent = "Backup restored.";
      } catch {
        el.modalFeedback.textContent = "Invalid backup file.";
      }
      el.importFile.value = "";
    };
    reader.readAsText(file);
  });

  render();
})();
