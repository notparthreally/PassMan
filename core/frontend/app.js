// SPDX-License-Identifier: GPL-3.0-only
/**
 * PassMan — Application Logic
 *
 * Architecture:
 *   state        — single source of truth
 *   api.*        — async wrappers around pywebview.api
 *   render.*     — pure DOM functions, read from state
 *   on.*         — event handlers that mutate state then call render
 *   modal.*      — modal lifecycle management
 *
 * Book naming convention:
 *   Credential books  → <name>.passmanbook
 *   Dead drops        → <name>.passmandeaddrop
 *   This lets the frontend identify the type from the filename alone.
 */

"use strict";

// ═══════════════════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════════════════

const state = {
  ready: false, // pywebview API loaded
  booksDir: null, // configured vault directory path
  books: [], // [{ name, type, displayName }]
  activeBook: null, // { name, type } currently selected
  openVault: null, // { name, entries? } currently unlocked
  password: null, // in-memory password for active vault
  modal: null, // id of open modal, or null
  pendingBook: null, // book pending unlock
  editEntry: null, // entry being edited (null = add mode)
  pendingConfirm: null, // { label, action: async fn }
  showSettings: false, // show settings page
  theme: "dark", // "dark" or "light"
};

// ═══════════════════════════════════════════════════════════
// API LAYER
// ═══════════════════════════════════════════════════════════

/**
 * Wait for pywebview to be ready, then call method.
 * Returns parsed data on success, throws Error on failure.
 */
const api = {
  _ready: false,
  _queue: [],

  init() {
    if (window.pywebview?.api) {
      this._ready = true;
    } else {
      window.addEventListener("pywebviewready", () => {
        this._ready = true;
        this._queue.forEach((fn) => fn());
        this._queue = [];
      });
    }
  },

  async call(method, ...args) {
    await this._waitReady();
    let result;
    try {
      result = await window.pywebview.api[method](...args);
    } catch (e) {
      throw new Error(`API call failed: ${e?.message || e}`);
    }
    if (!result.ok) throw new Error(result.error || "Unknown error");
    return result.data ?? null;
  },

  _waitReady() {
    if (this._ready) return Promise.resolve();
    return new Promise((resolve) => this._queue.push(resolve));
  },

  // Convenience wrappers
  getBooksDir: () => api.call("get_books_dir"),
  browseDirectory: () => api.call("browse_directory"),
  setBooksDir: (path) => api.call("set_books_dir", path),
  listBooks: () => api.call("list_books"),
  createCredentialBook: (name, pass) =>
    api.call("create_credential_book", name, pass),
  openCredentialBook: (name, pass) =>
    api.call("open_credential_book", name, pass),
  addEntry: (name, pass, e) => api.call("add_entry", name, pass, e),
  updateEntry: (name, pass, id, e) =>
    api.call("update_entry", name, pass, id, e),
  deleteEntry: (name, pass, id) => api.call("delete_entry", name, pass, id),
  createDeadDrop: (name, msg, pass) =>
    api.call("create_dead_drop", name, msg, pass),
  openDeadDrop: (name, pass) => api.call("open_dead_drop", name, pass),
  deleteBook: (name) => api.call("delete_book", name),
  nuke: () => api.call("nuke"),
  getTheme: () => api.call("get_theme"),
  setTheme: (theme) => api.call("set_theme", theme),
};

// ═══════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════

function bookType(name) {
  if (name.endsWith(".passmandeaddrop")) return "drop";
  if (name.endsWith(".passmanbook")) return "cred";
  return "unknown";
}

function displayName(name) {
  return name
    .replace(/\.passmanbook$/, "")
    .replace(/\.passmandeaddrop$/, "")
    .replace(/\.cred\.pmb$/, "")
    .replace(/\.drop\.pmb$/, "")
    .replace(/\.pmb$/, "");
}

function escapedHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function maskPass(pass) {
  if (!pass) return "—";
  return "•".repeat(Math.min(pass.length, 16));
}

// ═══════════════════════════════════════════════════════════
// NAVIGATION
// ═══════════════════════════════════════════════════════════

function goHome() {
  state.openVault = null;
  state.activeBook = null;
  state.password = null;
  state.showSettings = false;
  render.bookList();
  render.view();
}

// ═══════════════════════════════════════════════════════════
// THEME
// ═══════════════════════════════════════════════════════════

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute("data-theme", theme);
  updateThemeToggle();
}

function updateThemeToggle() {
  const btn = document.getElementById("theme-toggle");
  if (btn) btn.classList.toggle("active", state.theme === "light");
}

// ═══════════════════════════════════════════════════════════
// TOAST
// ═══════════════════════════════════════════════════════════

let toastTimer = null;

function toast(msg, type = "info", duration = 2800) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = `toast ${type}`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), duration);
}

// ═══════════════════════════════════════════════════════════
// MODAL SYSTEM
// ═══════════════════════════════════════════════════════════

const modal = {
  open(id) {
    // Close any open modal first
    this.close();

    state.modal = id;
    const overlay = document.getElementById("modal-overlay");
    overlay.classList.remove("hidden");

    // Find and show the target modal
    document
      .querySelectorAll("[data-modal]")
      .forEach((m) => m.classList.remove("active"));
    const target = document.getElementById(`modal-${id}`);
    if (target) target.classList.add("active");

    // Focus first input
    setTimeout(() => {
      const first = target?.querySelector("input, textarea");
      if (first) first.focus();
    }, 60);
  },

  close() {
    state.modal = null;
    document.getElementById("modal-overlay").classList.add("hidden");
    document
      .querySelectorAll("[data-modal]")
      .forEach((m) => m.classList.remove("active"));
  },

  setLoading(btnId, loading) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.classList.toggle("loading", loading);
    btn.disabled = loading;
  },
};

// ═══════════════════════════════════════════════════════════
// RENDER FUNCTIONS
// ═══════════════════════════════════════════════════════════

const render = {
  /** Determine and show the correct main view */
  view() {
    const views = ["setup", "welcome", "cred", "drop", "settings"];
    views.forEach((v) =>
      document.getElementById(`view-${v}`).classList.add("hidden"),
    );

    if (state.showSettings) {
      document.getElementById("view-settings").classList.remove("hidden");
      // Update settings page data
      const pathEl = document.getElementById("settings-vault-path");
      if (pathEl) pathEl.textContent = state.booksDir || "Not configured";
      return;
    }

    if (!state.booksDir) {
      document.getElementById("view-setup").classList.remove("hidden");
      return;
    }

    if (!state.openVault) {
      render.welcome();
      document.getElementById("view-welcome").classList.remove("hidden");
      return;
    }

    if (state.activeBook?.type === "drop") {
      document.getElementById("view-drop").classList.remove("hidden");
    } else {
      render.credTable();
      document.getElementById("view-cred").classList.remove("hidden");
    }
  },

  /** Populate the sidebar book list */
  bookList() {
    const ul = document.getElementById("book-list");
    const pathEl = document.getElementById("vault-path");
    const pathText = document.getElementById("vault-path-text");

    if (state.booksDir) {
      pathEl.classList.remove("hidden");
      pathText.textContent = state.booksDir;
    } else {
      pathEl.classList.add("hidden");
    }

    if (!state.books.length) {
      ul.innerHTML = '<li class="book-list-empty">No vaults found</li>';
      return;
    }

    ul.innerHTML = state.books
      .map(
        (b) => `
      <li class="book-item type-${b.type} ${state.activeBook?.name === b.name ? "active" : ""}"
          data-book="${escapedHtml(b.name)}">
        <div class="book-item-icon">
          ${
            b.type === "cred"
              ? `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><rect x="1" y="1" width="14" height="14" rx="2" stroke="currentColor" stroke-width="1.3"/><line x1="4" y1="5.5" x2="12" y2="5.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><line x1="4" y1="8" x2="12" y2="8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><line x1="4" y1="10.5" x2="9" y2="10.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`
              : `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 1L10 6H15L11 9.5L12.5 15L8 11.5L3.5 15L5 9.5L1 6H6L8 1Z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>`
          }
        </div>
        <div class="book-item-info">
          <span class="book-item-name">${escapedHtml(b.displayName)}</span>
          <span class="book-item-type">${b.type === "cred" ? "CREDENTIALS" : "DEAD DROP"}</span>
        </div>
        <button class="book-item-del" data-del="${escapedHtml(b.name)}" title="Delete vault">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            <line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
        </button>
      </li>
    `,
      )
      .join("");
  },

  /** Welcome screen book counts */
  welcome() {
    const creds = state.books.filter((b) => b.type === "cred").length;
    const drops = state.books.filter((b) => b.type === "drop").length;
    document.getElementById("stat-cred-count").textContent = creds;
    document.getElementById("stat-drop-count").textContent = drops;
  },

  /** Render credential entry table */
  credTable(filterText = "") {
    const book = state.openVault;
    if (!book?.entries) return;

    const name = displayName(state.activeBook.name);
    document.getElementById("cred-book-name").textContent = name;

    const tbody = document.getElementById("entry-tbody");
    const empty = document.getElementById("entry-empty");
    const table = document.getElementById("entry-table");

    let entries = book.entries;
    if (filterText.trim()) {
      const q = filterText.toLowerCase();
      entries = entries.filter((e) =>
        (e.title + e.username + (e.url || "") + (e.notes || ""))
          .toLowerCase()
          .includes(q),
      );
    }

    if (!entries.length) {
      tbody.innerHTML = "";
      table.style.display = "none";
      empty.classList.remove("hidden");
      return;
    }

    table.style.display = "";
    empty.classList.add("hidden");

    tbody.innerHTML = entries
      .map(
        (e) => `
      <tr data-entry-id="${escapedHtml(e.id)}">
        <td class="entry-title">${escapedHtml(e.title)}</td>
        <td class="entry-username">${escapedHtml(e.username)}</td>
        <td>
          <div class="entry-pass-cell">
            <span class="entry-pass-value" id="pv-${escapedHtml(e.id)}">${maskPass(e.password)}</span>
            <button class="pass-toggle" data-reveal="${escapedHtml(e.id)}" data-pass="${escapedHtml(e.password)}">SHOW</button>
            <button class="pass-toggle" data-copy-pass="${escapedHtml(e.password)}" title="Copy password">COPY</button>
          </div>
        </td>
        <td class="entry-url">
          ${
            e.url
              ? `<a href="#" onclick="return false;" data-open-url="${escapedHtml(e.url)}">${escapedHtml(truncate(e.url, 32))}</a>`
              : '<span style="color:var(--text-muted)">—</span>'
          }
        </td>
        <td>
          <div class="entry-actions">
            <button class="entry-btn" data-edit="${escapedHtml(e.id)}">Edit</button>
            <button class="entry-btn danger" data-del-entry="${escapedHtml(e.id)}" data-del-title="${escapedHtml(e.title)}">Delete</button>
          </div>
        </td>
      </tr>
    `,
      )
      .join("");
  },

  /** Render dead drop message */
  deadDrop() {
    const vault = state.openVault;
    if (!vault) return;
    document.getElementById("drop-book-name").textContent = displayName(
      state.activeBook.name,
    );
    document.getElementById("drop-message").textContent = vault.message ?? "";
  },
};

function truncate(str, max) {
  if (!str) return "";
  return str.length > max ? str.slice(0, max) + "…" : str;
}

// ═══════════════════════════════════════════════════════════
// REFRESH BOOKS
// ═══════════════════════════════════════════════════════════

async function refreshBooks() {
  try {
    const names = await api.listBooks();
    state.books = (names || []).map((name) => ({
      name,
      type: bookType(name),
      displayName: displayName(name),
    }));
  } catch (e) {
    state.books = [];
  }
  render.bookList();
  render.view();
}

// ═══════════════════════════════════════════════════════════
// PASSWORD STRENGTH
// ═══════════════════════════════════════════════════════════

function passwordStrength(pass) {
  if (!pass) return 0;
  let score = 0;
  if (pass.length >= 8) score++;
  if (pass.length >= 14) score++;
  if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score++;
  if (/[0-9]/.test(pass)) score++;
  if (/[^A-Za-z0-9]/.test(pass)) score++;
  return Math.min(4, Math.floor(score / 1.2));
}

function renderStrengthBar(containerId, pass) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const score = passwordStrength(pass);
  const labels = [
    "",
    "filled-weak",
    "filled-fair",
    "filled-good",
    "filled-strong",
  ];
  const textLabels = ["", "Weak", "Fair", "Good", "Strong"];
  const textColors = [
    "",
    "var(--danger)",
    "var(--accent-dim)",
    "var(--success)",
    "var(--success)",
  ];
  el.innerHTML = `<div class="strength-bars">${[1, 2, 3, 4]
    .map(
      (i) =>
        `<div class="strength-bar ${i <= score ? labels[score] : ""}"></div>`,
    )
    .join(
      "",
    )}</div>${pass ? `<span class="strength-label" style="color:${textColors[score] || "var(--text-muted)"}">${textLabels[score] || "Too weak"}</span>` : ""}`;
}

// ═══════════════════════════════════════════════════════════
// EVENT: OPEN BOOK
// ═══════════════════════════════════════════════════════════

function onClickBook(name) {
  state.showSettings = false;
  state.pendingBook = { name, type: bookType(name) };
  document.getElementById("open-book-name").textContent = displayName(name);
  document.getElementById("input-open-pass").value = "";
  modal.open("open-book");
}

async function onConfirmOpenBook() {
  const pass = document.getElementById("input-open-pass").value;
  if (!pass) {
    toast("Please enter a password", "error");
    return;
  }

  modal.setLoading("confirm-open-book", true);
  const { name, type } = state.pendingBook;

  try {
    let data;
    if (type === "cred") {
      data = await api.openCredentialBook(name, pass);
      state.openVault = data;
    } else {
      data = await api.openDeadDrop(name, pass);
      state.openVault = data;
    }

    state.activeBook = { name, type };
    state.password = pass;
    state.pendingBook = null;
    modal.close();

    render.bookList();
    if (type === "drop") render.deadDrop();
    render.view();
  } catch (e) {
    toast(e.message || "Failed to unlock vault", "error");
  } finally {
    modal.setLoading("confirm-open-book", false);
  }
}

// ═══════════════════════════════════════════════════════════
// EVENT: SET DIRECTORY
// ═══════════════════════════════════════════════════════════

async function applyDirectory(path) {
  if (!path) return;
  try {
    await api.setBooksDir(path);
    state.booksDir = path;
    state.openVault = null;
    state.activeBook = null;
    state.password = null;
    modal.close();
    await refreshBooks();
    render.view();
    toast("Vault directory set", "success");
  } catch (e) {
    toast(e.message || "Failed to set directory", "error");
  }
}

async function openDirectoryPicker() {
  try {
    const path = await api.browseDirectory();
    if (path) {
      await applyDirectory(path);
    }
    // user cancelled — do nothing
  } catch (e) {
    // Native picker failed — fall back to the manual modal
    document.getElementById("input-dir-path").value = state.booksDir || "";
    modal.open("set-dir");
    toast("Folder picker unavailable — enter path manually", "info");
  }
}

async function onConfirmSetDir() {
  const path = document.getElementById("input-dir-path").value.trim();
  if (!path) {
    toast("Path cannot be empty", "error");
    return;
  }

  modal.setLoading("confirm-set-dir", true);
  try {
    await applyDirectory(path);
  } catch (e) {
    toast(e.message || "Failed to set directory", "error");
  } finally {
    modal.setLoading("confirm-set-dir", false);
  }
}

// ═══════════════════════════════════════════════════════════
// EVENT: CREATE CREDENTIAL BOOK
// ═══════════════════════════════════════════════════════════

async function onConfirmNewCred() {
  const name = document.getElementById("input-cred-name").value.trim();
  const pass = document.getElementById("input-cred-pass").value;
  if (!name) {
    toast("Name is required", "error");
    return;
  }
  if (!pass) {
    toast("Password is required", "error");
    return;
  }

  // Warn if password is weak (score < 2)
  const strength = passwordStrength(pass);
  if (strength < 2) {
    if (!state._weakPassConfirmed) {
      state._weakPassConfirmed = true;
      toast(
        "Weak password! Click Create again to confirm, or use a stronger password.",
        "error",
      );
      return;
    }
  }
  state._weakPassConfirmed = false;
  const fullName = name.endsWith(".passmanbook") ? name : `${name}.passmanbook`;

  modal.setLoading("confirm-new-cred", true);
  try {
    await api.createCredentialBook(fullName, pass);
    modal.close();
    state.showSettings = false;
    document.getElementById("input-cred-name").value = "";
    document.getElementById("input-cred-pass").value = "";
    await refreshBooks();
    toast(`Vault "${name}" created`, "success");
  } catch (e) {
    toast(e.message || "Failed to create book", "error");
  } finally {
    modal.setLoading("confirm-new-cred", false);
  }
}

// ═══════════════════════════════════════════════════════════
// EVENT: CREATE DEAD DROP
// ═══════════════════════════════════════════════════════════

async function onConfirmNewDrop() {
  const name = document.getElementById("input-drop-name").value.trim();
  const msg = document.getElementById("input-drop-msg").value.trim();
  const pass = document.getElementById("input-drop-pass").value;
  if (!name) {
    toast("Name is required", "error");
    return;
  }
  if (!msg) {
    toast("Message is required", "error");
    return;
  }
  if (!pass) {
    toast("Password is required", "error");
    return;
  }

  const addExt = document.getElementById("input-drop-ext")?.checked !== false;
  let fullName;
  if (addExt) {
    fullName = name.endsWith(".passmandeaddrop")
      ? name
      : `${name}.passmandeaddrop`;
  } else {

    // Stealth mode — use name as-is (user can add .txt or nothing)
    fullName = name;
  }

  modal.setLoading("confirm-new-drop", true);
  try {
    await api.createDeadDrop(fullName, msg, pass);
    modal.close();
    state.showSettings = false;
    document.getElementById("input-drop-name").value = "";
    document.getElementById("input-drop-msg").value = "";
    document.getElementById("input-drop-pass").value = "";
    await refreshBooks();
    toast(`Dead drop "${name}" created`, "success");
  } catch (e) {
    toast(e.message || "Failed to create dead drop", "error");
  } finally {
    modal.setLoading("confirm-new-drop", false);
  }
}

// ═══════════════════════════════════════════════════════════
// EVENT: ADD / EDIT ENTRY
// ═══════════════════════════════════════════════════════════

function openEntryModal(entry = null) {
  state.editEntry = entry;
  document.getElementById("entry-modal-title").textContent = entry
    ? "Edit Entry"
    : "Add Entry";
  document.getElementById("confirm-entry").textContent = entry
    ? "Save Changes"
    : "Add Entry";

  document.getElementById("input-entry-title").value = entry?.title ?? "";
  document.getElementById("input-entry-user").value = entry?.username ?? "";
  document.getElementById("input-entry-pass").value = entry?.password ?? "";
  document.getElementById("input-entry-url").value = entry?.url ?? "";
  document.getElementById("input-entry-notes").value = entry?.notes ?? "";
  modal.open("entry");
}

async function onConfirmEntry() {
  const title = document.getElementById("input-entry-title").value.trim();
  const username = document.getElementById("input-entry-user").value.trim();
  const password = document.getElementById("input-entry-pass").value;
  const url = document.getElementById("input-entry-url").value.trim();
  const notes = document.getElementById("input-entry-notes").value.trim();

  if (!title) {
    toast("Title is required", "error");
    return;
  }
  if (!username) {
    toast("Username is required", "error");
    return;
  }
  if (!password) {
    toast("Password is required", "error");
    return;
  }

  const entry = { title, username, password, url, notes };
  const { name } = state.activeBook;
  const pass = state.password;

  modal.setLoading("confirm-entry", true);
  try {
    let updated;
    if (state.editEntry) {
      updated = await api.updateEntry(name, pass, state.editEntry.id, entry);
    } else {
      updated = await api.addEntry(name, pass, entry);
    }
    state.openVault.entries = updated;
    const wasEditing = !!state.editEntry;
    modal.close();
    state.editEntry = null;
    render.credTable(document.getElementById("entry-search").value);
    toast(wasEditing ? "Entry updated" : "Entry added", "success");
  } catch (e) {
    toast(e.message || "Failed to save entry", "error");
  } finally {
    modal.setLoading("confirm-entry", false);
  }
}

// ═══════════════════════════════════════════════════════════
// EVENT: DELETE ENTRY
// ═══════════════════════════════════════════════════════════

function onDeleteEntry(entryId, entryTitle) {
  state.pendingConfirm = {
    async action() {
      const updated = await api.deleteEntry(
        state.activeBook.name,
        state.password,
        entryId,
      );
      state.openVault.entries = updated;
      render.credTable(document.getElementById("entry-search").value);
      toast("Entry deleted", "success");
    },
  };

  document.getElementById("confirm-title").textContent = "Delete Entry";
  document.getElementById("confirm-desc").textContent =
    `Delete the entry "${entryTitle}"?`;
  document.getElementById("confirm-warning").textContent =
    "This entry will be permanently removed from the vault.";
  document.getElementById("confirm-action").textContent = "Delete Entry";
  modal.open("confirm");
}

// ═══════════════════════════════════════════════════════════
// EVENT: DELETE BOOK
// ═══════════════════════════════════════════════════════════

function onDeleteBook(name) {
  state.pendingConfirm = {
    async action() {
      await api.deleteBook(name);
      if (state.activeBook?.name === name) {
        state.activeBook = null;
        state.openVault = null;
        state.password = null;
      }
      await refreshBooks();
      render.view();
      toast("Vault deleted", "success");
    },
  };

  const dn = displayName(name);
  document.getElementById("confirm-title").textContent = "Delete Vault";
  document.getElementById("confirm-desc").textContent =
    `Delete "${dn}" from the vault folder?`;
  document.getElementById("confirm-warning").textContent =
    "PassMan will try to overwrite the file before deleting it. This cannot be undone.";
  document.getElementById("confirm-action").textContent = "Delete Vault";
  modal.open("confirm");
}

// ═══════════════════════════════════════════════════════════
// EVENT: NUKE
// ═══════════════════════════════════════════════════════════

function onNuke() {
  state.pendingConfirm = {
    async action() {
      const result = await api.nuke();
      state.activeBook = null;
      state.openVault = null;
      state.password = null;
      await refreshBooks();
      render.view();
      toast(`${result?.wiped ?? "All"} files removed`, "success");
    },
  };

  document.getElementById("confirm-title").textContent = "NUKE ALL VAULTS";
  document.getElementById("confirm-desc").textContent =
    "Delete all recognised vault files in this folder?";
  document.getElementById("confirm-warning").textContent =
    "Custom filenames without a PassMan extension will remain. Deletion cannot be undone.";
  document.getElementById("confirm-action").textContent = "NUKE EVERYTHING";
  modal.open("confirm");
}

// ═══════════════════════════════════════════════════════════
// CONFIRM ACTION HANDLER
// ═══════════════════════════════════════════════════════════

async function onConfirmAction() {
  if (!state.pendingConfirm) return;
  modal.setLoading("confirm-action", true);
  try {
    await state.pendingConfirm.action();
    modal.close();
    state.pendingConfirm = null;
  } catch (e) {
    toast(e.message || "Action failed", "error");
  } finally {
    modal.setLoading("confirm-action", false);
  }
}

// ═══════════════════════════════════════════════════════════
// COPY TO CLIPBOARD
// ═══════════════════════════════════════════════════════════

function copyText(text, label = "Copied") {
  navigator.clipboard
    ?.writeText(text)
    .then(() => toast(`${label} copied`, "success"))
    .catch(() => {
      // Fallback for pywebview environments
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      toast(`${label} copied`, "success");
    });
}

// ═══════════════════════════════════════════════════════════
// EVENT DELEGATION
// ═══════════════════════════════════════════════════════════

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-book]");
  const del = e.target.closest("[data-del]");
  const reveal = e.target.closest("[data-reveal]");
  const copyPass = e.target.closest("[data-copy-pass]");
  const openUrl = e.target.closest("[data-open-url]");
  const editBtn = e.target.closest("[data-edit]");
  const delEntry = e.target.closest("[data-del-entry]");
  const togglePass = e.target.closest("[data-toggle-pass]");
  const close = e.target.closest("[data-close]");

  // Sidebar book click
  if (t && !del && !e.target.closest("[data-del]")) {
    onClickBook(t.dataset.book);
    return;
  }

  // Sidebar book delete
  if (del) {
    e.stopPropagation();
    onDeleteBook(del.dataset.del);
    return;
  }

  // Reveal password in table
  if (reveal) {
    const id = reveal.dataset.reveal;
    const pass = reveal.dataset.pass;
    const span = document.getElementById(`pv-${id}`);
    if (!span) return;
    const isRevealed = span.classList.toggle("revealed");
    span.textContent = isRevealed ? pass : maskPass(pass);
    reveal.textContent = isRevealed ? "HIDE" : "SHOW";
    return;
  }

  // Copy password
  if (copyPass) {
    copyText(copyPass.dataset.copyPass, "Password");
    return;
  }

  // Open URL (no-op in pywebview file:// context — just copy it)
  if (openUrl) {
    copyText(openUrl.dataset.openUrl, "URL");
    return;
  }

  // Edit entry
  if (editBtn) {
    const id = editBtn.dataset.edit;
    const entry = state.openVault?.entries?.find((e) => e.id === id);
    if (entry) openEntryModal(entry);
    return;
  }

  // Delete entry
  if (delEntry) {
    onDeleteEntry(delEntry.dataset.delEntry, delEntry.dataset.delTitle);
    return;
  }

  // Toggle password visibility in modals
  if (togglePass) {
    const input = document.getElementById(togglePass.dataset.togglePass);
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    togglePass.textContent = input.type === "password" ? "Show" : "Hide";
    return;
  }

  // Modal close (X button or Cancel)
  if (close) {
    modal.close();
    return;
  }

  // Close modal on overlay click
  if (e.target.id === "modal-overlay") {
    modal.close();
    return;
  }
});

// ═══════════════════════════════════════════════════════════
// BUTTON WIRE-UPS
// ═══════════════════════════════════════════════════════════

function wireButtons() {
  // Sidebar
  document.getElementById("btn-new-cred").addEventListener("click", () => {
    document.getElementById("input-cred-name").value = "";
    document.getElementById("input-cred-pass").value = "";
    document.getElementById("cred-strength").innerHTML = "";
    modal.open("new-cred");
  });

  document.getElementById("btn-new-drop").addEventListener("click", () => {
    document.getElementById("input-drop-name").value = "";
    document.getElementById("input-drop-msg").value = "";
    document.getElementById("input-drop-pass").value = "";
    modal.open("new-drop");
  });

  document.getElementById("btn-nuke").addEventListener("click", onNuke);

  // Home — clicking logo or VAULTS label goes back to welcome screen
  document.getElementById("logo").addEventListener("click", goHome);
  document.getElementById("btn-home").addEventListener("click", goHome);

  // Lock vault buttons
  document.getElementById("btn-lock-cred").addEventListener("click", goHome);
  document.getElementById("btn-lock-drop").addEventListener("click", goHome);

  // Settings
  document.getElementById("btn-settings").addEventListener("click", () => {
    state.showSettings = true;
    state.openVault = null;
    state.activeBook = null;
    render.bookList();
    render.view();
    updateThemeToggle();
  });

  document
    .getElementById("theme-toggle")
    .addEventListener("click", async () => {
      const newTheme = state.theme === "dark" ? "light" : "dark";
      applyTheme(newTheme);
      try {
        await api.setTheme(newTheme);
      } catch (e) {
        toast("Could not save theme preference", "error");
      }
    });

  document
    .getElementById("settings-btn-dir")
    .addEventListener("click", openDirectoryPicker);

  // Setup view button
  document
    .getElementById("setup-btn-dir")
    .addEventListener("click", openDirectoryPicker);

  // Modal confirmations
  document
    .getElementById("confirm-set-dir")
    .addEventListener("click", onConfirmSetDir);
  document
    .getElementById("confirm-new-cred")
    .addEventListener("click", onConfirmNewCred);
  document
    .getElementById("confirm-new-drop")
    .addEventListener("click", onConfirmNewDrop);
  document
    .getElementById("confirm-open-book")
    .addEventListener("click", onConfirmOpenBook);
  document
    .getElementById("confirm-entry")
    .addEventListener("click", onConfirmEntry);
  document
    .getElementById("confirm-action")
    .addEventListener("click", onConfirmAction);

  // Add entry button (inside cred view)
  document
    .getElementById("btn-add-entry")
    .addEventListener("click", () => openEntryModal(null));

  // Copy dead drop message
  document.getElementById("btn-copy-drop").addEventListener("click", () => {
    copyText(document.getElementById("drop-message").textContent, "Message");
  });

  // Entry search
  document.getElementById("entry-search").addEventListener("input", (e) => {
    render.credTable(e.target.value);
  });

  // Password strength meter
  document.getElementById("input-cred-pass").addEventListener("input", (e) => {
    renderStrengthBar("cred-strength", e.target.value);
  });
  document.getElementById("input-drop-pass").addEventListener("input", (e) => {
    renderStrengthBar("drop-strength", e.target.value);
  });

  // Enter key in modals — only submit when the LAST input in the modal is focused
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.modal) modal.close();

    if (e.key === "Enter" && state.modal) {
      const map = {
        "set-dir": "confirm-set-dir",
        "new-cred": "confirm-new-cred",
        "new-drop": "confirm-new-drop",
        "open-book": "confirm-open-book",
        confirm: "confirm-action",
      };
      const btnId = map[state.modal];
      if (btnId) {
        const target = e.target.tagName;
        // Don't intercept Enter in textareas
        if (target === "TEXTAREA") return;
        // Only submit if the focused element is the last input/textarea in the modal
        const modalEl = document.getElementById(`modal-${state.modal}`);
        if (modalEl) {
          const inputs = Array.from(
            modalEl.querySelectorAll("input, textarea"),
          );
          const lastInput = inputs[inputs.length - 1];
          if (e.target === lastInput || e.target.tagName === "BUTTON") {
            document.getElementById(btnId)?.click();
          }
        }
      }
    }
  });
}

// ═══════════════════════════════════════════════════════════
// STARTUP
// ═══════════════════════════════════════════════════════════

async function init() {
  api.init();
  wireButtons();

  // Determine initial state from the backend
  try {
    const dir = await api.getBooksDir();
    state.booksDir = dir || null;

    if (state.booksDir) {
      await refreshBooks();
    }

    // Load saved theme
    const theme = await api.getTheme();
    if (theme) applyTheme(theme);
  } catch (e) {
    // API not available (e.g. browser preview) — show setup
    state.booksDir = null;
  }

  render.view();
  render.bookList();
}

// Run once DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
