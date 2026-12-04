(() => {
  const STORAGE_KEY = "day2_v1";
  const LEGACY_STORAGE_KEY = "daybook_v1";
  const THEME_KEY = "day2_theme";

  const PERIODS = [
    { key: "morning", label: "Morning" },
    { key: "afternoon", label: "Afternoon" },
    { key: "evening", label: "Evening" },
    { key: "anytime", label: "Anytime" },
  ];

  // --- Date helpers (local timezone YYYY-MM-DD) ---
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

  function relativeLabel(key, todayKey) {
    if (key === todayKey) return "Today";
    if (key === addDays(todayKey, -1)) return "Yesterday";
    if (key === addDays(todayKey, 1)) return "Tomorrow";
    const diffDays = Math.round(
      (parseDateKey(key) - parseDateKey(todayKey)) / 86400000
    );
    return diffDays > 0 ? `In ${diffDays} days` : `${Math.abs(diffDays)} days ago`;
  }

  function formatFullDate(key) {
    return parseDateKey(key).toLocaleDateString(undefined, {
      weekday: "long",
      month: "short",
      day: "numeric",
    });
  }

  function uid() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  // --- State ---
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
      // Fallback to fresh state if storage is unreadable
    }
    return seedInitialState();
  }

  function seedInitialState() {
    const today = toDateKey(new Date());
    return {
      days: {
        [today]: {
          focus: "Keep today simple and focused",
          notes: "",
          tasks: [
            {
              id: uid(),
              text: "Review today's top priorities",
              period: "morning",
              priority: "high",
              tag: "Work",
              done: false,
            },
            {
              id: uid(),
              text: "Drink water and step outside for a short walk",
              period: "afternoon",
              priority: "normal",
              tag: "Health",
              done: false,
            },
            {
              id: uid(),
              text: "Plan tomorrow's list before winding down",
              period: "evening",
              priority: "low",
              tag: "Personal",
              done: false,
            },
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
      state.days[key] = { focus: "", notes: "", tasks: [] };
    }
    if (!state.days[key].routineDone) {
      state.days[key].routineDone = {};
    }
    return state.days[key];
  }

  let state = loadState();
  const todayKey = toDateKey(new Date());
  let selectedDate = todayKey;
  let weekAnchor = startOfWeek(todayKey);
  let activeFilter = "all";
  let searchQuery = "";
  let deferredInstallPrompt = null;

  // --- DOM refs ---
  const el = {
    weekStrip: document.getElementById("week-strip"),
    datePicker: document.getElementById("date-picker"),
    btnToday: document.getElementById("btn-today"),
    btnPrevWeek: document.getElementById("btn-prev-week"),
    btnNextWeek: document.getElementById("btn-next-week"),
    btnInstall: document.getElementById("btn-install"),
    btnTheme: document.getElementById("btn-theme"),
    iconSun: document.getElementById("icon-sun"),
    iconMoon: document.getElementById("icon-moon"),
    dayRelative: document.getElementById("day-relative"),
    dayTitle: document.getElementById("day-title"),
    streakPill: document.getElementById("streak-pill"),
    progressCount: document.getElementById("progress-count"),
    progressPct: document.getElementById("progress-pct"),
    progressFill: document.getElementById("progress-fill"),
    carryoverBanner: document.getElementById("carryover-banner"),
    carryoverText: document.getElementById("carryover-text"),
    btnCarryover: document.getElementById("btn-carryover"),
    btnDismissCarryover: document.getElementById("btn-dismiss-carryover"),
    addForm: document.getElementById("add-task-form"),
    taskInput: document.getElementById("task-input"),
    taskPeriod: document.getElementById("task-period"),
    taskPriority: document.getElementById("task-priority"),
    taskTag: document.getElementById("task-tag"),
    taskRepeat: document.getElementById("task-repeat"),
    filterTabs: document.querySelectorAll(".filter-tab"),
    searchInput: document.getElementById("search-input"),
    btnClearDone: document.getElementById("btn-clear-done"),
    taskListContainer: document.getElementById("task-list-container"),
    focusInput: document.getElementById("focus-input"),
    notesInput: document.getElementById("notes-input"),
    noteStatus: document.getElementById("note-status"),
    routinesCount: document.getElementById("routines-count"),
    routinesList: document.getElementById("routines-list"),
    btnBackup: document.getElementById("btn-backup"),
    backupModal: document.getElementById("backup-modal"),
    btnCloseModal: document.getElementById("btn-close-modal"),
    btnExportJson: document.getElementById("btn-export-json"),
    importFile: document.getElementById("import-file"),
    backupFeedback: document.getElementById("backup-feedback"),
    installModal: document.getElementById("install-modal"),
    btnCloseInstallModal: document.getElementById("btn-close-install-modal"),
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
      metaTheme.setAttribute("content", isDark ? "#141514" : "#2c5f4e");
    }
  }

  const savedTheme =
    localStorage.getItem(THEME_KEY) ||
    localStorage.getItem("daybook_theme") ||
    (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  applyTheme(savedTheme);

  // --- PWA Install & Offline Service Worker ---
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  if (isStandalone && el.btnInstall) {
    el.btnInstall.classList.add("hidden");
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    el.btnInstall?.classList.remove("hidden");
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    el.btnInstall?.classList.add("hidden");
  });

  el.btnInstall?.addEventListener("click", async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === "accepted") {
        deferredInstallPrompt = null;
        el.btnInstall.classList.add("hidden");
      }
      return;
    }
    el.installModal.showModal();
  });

  el.btnCloseInstallModal?.addEventListener("click", () => el.installModal.close());
  el.installModal?.addEventListener("click", (e) => {
    if (e.target === el.installModal) el.installModal.close();
  });

  if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Non-fatal if browser blocks service worker in restricted contexts
    });
  }

  // --- Data queries ---
  function getCombinedTasksForDay(dateKey) {
    const day = state.days[dateKey];
    const regular = (day?.tasks || []).map((t) => ({ ...t, isRoutine: false }));
    const routineDoneMap = day?.routineDone || {};
    const routineTasks = state.routines
      .filter((r) => dateKey >= r.createdDate)
      .map((r) => ({
        id: r.id,
        text: r.text,
        period: r.period,
        priority: r.priority,
        tag: r.tag,
        done: Boolean(routineDoneMap[r.id]),
        isRoutine: true,
      }));
    return [...routineTasks, ...regular];
  }

  function findUnfinishedPastTasks() {
    const hits = [];
    for (const [dateKey, dayData] of Object.entries(state.days)) {
      if (dateKey < todayKey && Array.isArray(dayData.tasks)) {
        for (const t of dayData.tasks) {
          if (!t.done) hits.push({ dateKey, task: t });
        }
      }
    }
    return hits;
  }

  // --- Render ---
  function renderWeekStrip() {
    el.weekStrip.innerHTML = "";
    for (let i = 0; i < 7; i++) {
      const key = addDays(weekAnchor, i);
      const dt = parseDateKey(key);
      const dow = dt.toLocaleDateString(undefined, { weekday: "short" });
      const num = dt.getDate();
      const tasks = getCombinedTasksForDay(key);
      const hasOpen = tasks.some((t) => !t.done);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "day-pill";
      if (key === selectedDate) btn.classList.add("selected");
      if (key === todayKey) btn.classList.add("is-today");
      if (hasOpen) btn.classList.add("has-tasks");
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(key === selectedDate));

      btn.innerHTML = `
        <span class="pill-dow">${dow}</span>
        <span class="pill-num">${num}</span>
        <span class="pill-dot" aria-hidden="true"></span>
      `;
      btn.addEventListener("click", () => selectDate(key));
      el.weekStrip.appendChild(btn);
    }
  }

  function renderHeaderAndProgress(allTasks) {
    el.datePicker.value = selectedDate;
    el.dayRelative.textContent = relativeLabel(selectedDate, todayKey);
    el.dayTitle.textContent = formatFullDate(selectedDate);

    const total = allTasks.length;
    const done = allTasks.filter((t) => t.done).length;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);

    el.progressCount.textContent = `${done} / ${total} done`;
    el.progressPct.textContent = `${pct}%`;
    el.progressFill.style.width = `${pct}%`;

    if (total > 0 && done === total) {
      el.streakPill.textContent = "All clear for the day!";
      el.streakPill.classList.remove("hidden");
    } else {
      el.streakPill.classList.add("hidden");
    }

    const hasRegularDone = (state.days[selectedDate]?.tasks || []).some((t) => t.done);
    el.btnClearDone.classList.toggle("hidden", !hasRegularDone);
  }

  function renderCarryoverBanner() {
    const unfinished = findUnfinishedPastTasks();
    const show =
      selectedDate === todayKey &&
      unfinished.length > 0 &&
      state.dismissedCarryoverFor !== todayKey;

    el.carryoverBanner.classList.toggle("hidden", !show);
    if (show) {
      const noun = unfinished.length === 1 ? "task" : "tasks";
      el.carryoverText.textContent = `You have ${unfinished.length} unfinished ${noun} from earlier days.`;
    }
  }

  function renderTaskList(allTasks) {
    const query = searchQuery.trim().toLowerCase();
    const filtered = allTasks.filter((task) => {
      if (activeFilter === "active" && task.done) return false;
      if (activeFilter === "done" && !task.done) return false;
      if (query && !task.text.toLowerCase().includes(query) && !task.tag.toLowerCase().includes(query)) {
        return false;
      }
      return true;
    });

    el.taskListContainer.innerHTML = "";

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      if (allTasks.length === 0) {
        empty.innerHTML = `
          <strong>Nothing planned for ${relativeLabel(selectedDate, todayKey).toLowerCase()} yet</strong>
          <p>Add a task above to start mapping out your day.</p>
        `;
      } else {
        empty.innerHTML = `
          <strong>No matching tasks</strong>
          <p>Try switching the filter or clearing your search.</p>
        `;
      }
      el.taskListContainer.appendChild(empty);
      return;
    }

    for (const period of PERIODS) {
      const groupTasks = filtered.filter((t) => (t.period || "anytime") === period.key);
      if (groupTasks.length === 0) continue;

      const group = document.createElement("div");
      group.className = "period-group";

      const heading = document.createElement("div");
      heading.className = "period-heading";
      heading.innerHTML = `<span>${period.label}</span><span>${groupTasks.length}</span>`;
      group.appendChild(heading);

      const ul = document.createElement("ul");
      ul.className = "task-list";

      for (const task of groupTasks) {
        ul.appendChild(createTaskElement(task));
      }

      group.appendChild(ul);
      el.taskListContainer.appendChild(group);
    }
  }

  function createTaskElement(task) {
    const li = document.createElement("li");
    li.className = `task-item${task.done ? " done" : ""}`;

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "task-check";
    checkBtn.setAttribute("aria-label", task.done ? "Mark as incomplete" : "Mark as complete");
    checkBtn.innerHTML = task.done
      ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
      : "";
    checkBtn.addEventListener("click", () => toggleTask(task));

    const main = document.createElement("div");
    main.className = "task-main";

    const textSpan = document.createElement("div");
    textSpan.className = "task-text";
    textSpan.textContent = task.text;
    textSpan.title = "Click to edit";
    textSpan.addEventListener("click", () => startInlineEdit(main, textSpan, task));

    const meta = document.createElement("div");
    meta.className = "task-meta";

    const tagPill = document.createElement("span");
    tagPill.className = "meta-pill";
    tagPill.textContent = task.tag;
    meta.appendChild(tagPill);

    if (task.priority && task.priority !== "normal") {
      const prioPill = document.createElement("span");
      prioPill.className = `meta-pill priority-${task.priority}`;
      prioPill.textContent = task.priority === "high" ? "High priority" : "Low priority";
      meta.appendChild(prioPill);
    }

    if (task.isRoutine) {
      const routinePill = document.createElement("span");
      routinePill.className = "meta-pill routine-pill";
      routinePill.textContent = "Daily";
      meta.appendChild(routinePill);
    }

    main.appendChild(textSpan);
    main.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "task-actions";

    if (!task.isRoutine) {
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "task-action-btn";
      upBtn.title = "Move up";
      upBtn.setAttribute("aria-label", "Move task up");
      upBtn.innerHTML = "↑";
      upBtn.addEventListener("click", () => moveTask(task.id, -1));

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "task-action-btn";
      downBtn.title = "Move down";
      downBtn.setAttribute("aria-label", "Move task down");
      downBtn.innerHTML = "↓";
      downBtn.addEventListener("click", () => moveTask(task.id, 1));

      actions.appendChild(upBtn);
      actions.appendChild(downBtn);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "task-action-btn delete";
    delBtn.title = task.isRoutine ? "Stop daily routine" : "Delete task";
    delBtn.setAttribute("aria-label", "Delete task");
    delBtn.innerHTML = "✕";
    delBtn.addEventListener("click", () => deleteTask(task));
    actions.appendChild(delBtn);

    li.appendChild(checkBtn);
    li.appendChild(main);
    li.appendChild(actions);
    return li;
  }

  function startInlineEdit(container, textEl, task) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "task-edit-input";
    input.value = task.text;
    input.maxLength = 200;

    container.replaceChild(input, textEl);
    input.focus();
    input.select();

    let committed = false;
    function commit() {
      if (committed) return;
      committed = true;
      const next = input.value.trim();
      if (next && next !== task.text) {
        updateTaskText(task, next);
      } else {
        render();
      }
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

  function renderSidePanel() {
    const day = state.days[selectedDate];
    el.focusInput.value = day?.focus || "";
    el.notesInput.value = day?.notes || "";

    el.routinesCount.textContent = `${state.routines.length} active`;
    el.routinesList.innerHTML = "";

    if (state.routines.length === 0) {
      const p = document.createElement("p");
      p.className = "routine-empty";
      p.textContent = "No daily routines yet.";
      el.routinesList.appendChild(p);
      return;
    }

    for (const r of state.routines) {
      const li = document.createElement("li");
      li.className = "routine-item";
      const label = document.createElement("span");
      label.textContent = r.text;

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "task-action-btn delete";
      rmBtn.title = "Remove routine";
      rmBtn.setAttribute("aria-label", `Remove ${r.text}`);
      rmBtn.textContent = "✕";
      rmBtn.addEventListener("click", () => removeRoutine(r.id));

      li.appendChild(label);
      li.appendChild(rmBtn);
      el.routinesList.appendChild(li);
    }
  }

  function render() {
    const allTasks = getCombinedTasksForDay(selectedDate);
    renderWeekStrip();
    renderHeaderAndProgress(allTasks);
    renderCarryoverBanner();
    renderTaskList(allTasks);
    renderSidePanel();
  }

  // --- Mutations ---
  function selectDate(key) {
    selectedDate = key;
    weekAnchor = startOfWeek(key);
    render();
  }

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

  function updateTaskText(task, nextText) {
    if (task.isRoutine) {
      const r = state.routines.find((item) => item.id === task.id);
      if (r) r.text = nextText;
    } else {
      const day = ensureDay(selectedDate);
      const t = day.tasks.find((item) => item.id === task.id);
      if (t) t.text = nextText;
    }
    saveState();
    render();
  }

  function deleteTask(task) {
    if (task.isRoutine) {
      removeRoutine(task.id);
      return;
    }
    const day = ensureDay(selectedDate);
    day.tasks = day.tasks.filter((t) => t.id !== task.id);
    saveState();
    render();
  }

  function removeRoutine(id) {
    state.routines = state.routines.filter((r) => r.id !== id);
    saveState();
    render();
  }

  function moveTask(taskId, direction) {
    const day = ensureDay(selectedDate);
    const idx = day.tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) return;
    const period = day.tasks[idx].period || "anytime";

    let swapIdx = idx + direction;
    while (swapIdx >= 0 && swapIdx < day.tasks.length) {
      if ((day.tasks[swapIdx].period || "anytime") === period) {
        [day.tasks[idx], day.tasks[swapIdx]] = [day.tasks[swapIdx], day.tasks[idx]];
        saveState();
        render();
        return;
      }
      swapIdx += direction;
    }
  }

  // --- Event Listeners ---
  el.addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = el.taskInput.value.trim();
    if (!text) return;

    const item = {
      id: uid(),
      text,
      period: el.taskPeriod.value,
      priority: el.taskPriority.value,
      tag: el.taskTag.value,
      done: false,
    };

    if (el.taskRepeat.checked) {
      state.routines.push({
        id: item.id,
        text: item.text,
        period: item.period,
        priority: item.priority,
        tag: item.tag,
        createdDate: selectedDate,
      });
    } else {
      const day = ensureDay(selectedDate);
      day.tasks.push(item);
    }

    el.taskInput.value = "";
    el.taskRepeat.checked = false;
    saveState();
    render();
  });

  el.btnToday.addEventListener("click", () => selectDate(todayKey));
  el.datePicker.addEventListener("change", (e) => {
    if (e.target.value) selectDate(e.target.value);
  });
  el.btnPrevWeek.addEventListener("click", () => {
    weekAnchor = addDays(weekAnchor, -7);
    renderWeekStrip();
  });
  el.btnNextWeek.addEventListener("click", () => {
    weekAnchor = addDays(weekAnchor, 7);
    renderWeekStrip();
  });

  el.btnTheme.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });

  el.filterTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      activeFilter = tab.dataset.filter;
      el.filterTabs.forEach((t) => t.classList.toggle("active", t === tab));
      render();
    });
  });

  el.searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderTaskList(getCombinedTasksForDay(selectedDate));
  });

  el.btnClearDone.addEventListener("click", () => {
    const day = ensureDay(selectedDate);
    day.tasks = day.tasks.filter((t) => !t.done);
    saveState();
    render();
  });

  el.btnCarryover.addEventListener("click", () => {
    const today = ensureDay(todayKey);
    for (const [dateKey, dayData] of Object.entries(state.days)) {
      if (dateKey < todayKey && Array.isArray(dayData.tasks)) {
        const remaining = [];
        for (const t of dayData.tasks) {
          if (!t.done) {
            today.tasks.push({ ...t, id: uid() });
          } else {
            remaining.push(t);
          }
        }
        dayData.tasks = remaining;
      }
    }
    saveState();
    render();
  });

  el.btnDismissCarryover.addEventListener("click", () => {
    state.dismissedCarryoverFor = todayKey;
    saveState();
    renderCarryoverBanner();
  });

  el.focusInput.addEventListener("input", (e) => {
    const day = ensureDay(selectedDate);
    day.focus = e.target.value;
    saveState();
  });

  let noteSaveTimer = null;
  el.notesInput.addEventListener("input", (e) => {
    el.noteStatus.textContent = "Saving...";
    const day = ensureDay(selectedDate);
    day.notes = e.target.value;
    saveState();
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => {
      el.noteStatus.textContent = "Saved";
    }, 350);
  });

  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
      e.preventDefault();
      el.taskInput.focus();
    }
  });

  // Backup modal
  el.btnBackup.addEventListener("click", () => {
    el.backupFeedback.textContent = "";
    el.backupModal.showModal();
  });
  el.btnCloseModal.addEventListener("click", () => el.backupModal.close());
  el.backupModal.addEventListener("click", (e) => {
    if (e.target === el.backupModal) el.backupModal.close();
  });

  el.btnExportJson.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `day2-backup-${todayKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
    el.backupFeedback.textContent = "Backup downloaded.";
  });

  el.importFile.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed.days !== "object") {
          throw new Error("Invalid format");
        }
        state = {
          days: parsed.days || {},
          routines: Array.isArray(parsed.routines) ? parsed.routines : [],
          dismissedCarryoverFor: parsed.dismissedCarryoverFor || null,
        };
        saveState();
        render();
        el.backupFeedback.textContent = "Backup restored!";
      } catch {
        el.backupFeedback.textContent = "Could not read that backup file.";
      }
      el.importFile.value = "";
    };
    reader.readAsText(file);
  });

  render();
})();
