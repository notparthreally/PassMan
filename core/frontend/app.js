let appState = {
  books_dir: null,
  setup_complete: false,
  recent_books: [],
  book_count: 0,
};

function api() {
  return window.pywebview?.api;
}

function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2200);
}

function setActiveFrame(frameId) {
  for (const frame of document.querySelectorAll(".frame")) {
    frame.classList.remove("active");
  }
  const selected = document.getElementById(frameId);
  if (selected) {
    selected.classList.add("active");
  }
}

function renderDashboard() {
  document.getElementById("books-dir").textContent = appState.books_dir || "Not configured";
  document.getElementById("book-count").textContent = appState.book_count;

  const recent = document.getElementById("recent-list");
  recent.innerHTML = "";
  if (!appState.recent_books.length) {
    recent.innerHTML = "<li>No recent vaults yet.</li>";
    return;
  }

  appState.recent_books.forEach((name) => {
    const li = document.createElement("li");
    li.textContent = name;
    recent.appendChild(li);
  });
}

async function renderBooks() {
  const list = document.getElementById("book-list");
  list.innerHTML = "";

  if (!api()) {
    list.innerHTML = "<li>Backend not connected</li>";
    return;
  }

  const books = await api().list_books();
  if (!books.length) {
    list.innerHTML = "<li>No vaults in folder.</li>";
    return;
  }

  books.forEach((book) => {
    const li = document.createElement("li");
    li.textContent = book;
    list.appendChild(li);
  });
}

async function refreshState() {
  if (!api()) return;
  appState = await api().get_app_state();
  renderDashboard();
}

function generatePassword(length) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*";
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => alphabet[value % alphabet.length]).join("");
}

function bindEvents() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      setActiveFrame(btn.dataset.target);
      if (btn.dataset.target === "open-vault-frame") {
        await renderBooks();
      }
    });
  });

  document.getElementById("setup-save").addEventListener("click", async () => {
    const path = document.getElementById("setup-path").value.trim();
    if (!path) return toast("Please provide a folder path.");
    if (api()) {
      await api().complete_first_time_setup(path);
    } else {
      appState.setup_complete = true;
      appState.books_dir = path;
    }
    toast("Setup complete.");
    document.getElementById("sidebar").classList.add("visible");
    await refreshState();
    setActiveFrame("dashboard-frame");
  });

  document.getElementById("set-path-btn").addEventListener("click", async () => {
    const path = document.getElementById("books-path").value.trim();
    if (!path) return toast("Path is required.");
    if (api()) {
      await api().set_books_dir(path);
    } else {
      appState.books_dir = path;
    }
    await refreshState();
    toast("Books folder updated.");
  });

  document.getElementById("create-vault-btn").addEventListener("click", async () => {
    const name = document.getElementById("vault-name").value.trim();
    const password = document.getElementById("vault-password").value;
    if (!name || !password) return toast("Vault name and password are required.");
    if (api()) {
      await api().create_credential_book(name, password);
    }
    await refreshState();
    toast("Credential vault created.");
  });

  document.getElementById("create-drop-btn").addEventListener("click", async () => {
    const name = document.getElementById("drop-name").value.trim();
    const message = document.getElementById("drop-message").value.trim();
    const password = document.getElementById("drop-password").value;
    if (!name || !message || !password) return toast("All fields are required.");
    if (api()) {
      await api().create_dead_drop(name, message, password);
    }
    await refreshState();
    toast("Dead drop created.");
  });

  document.getElementById("refresh-books-btn").addEventListener("click", renderBooks);

  document.getElementById("nuke-btn").addEventListener("click", async () => {
    if (!confirm("Destroy all books in the configured folder?")) return;
    if (api()) {
      await api().nuke();
    }
    await refreshState();
    await renderBooks();
    toast("All books destroyed.");
  });

  document.getElementById("gen-btn").addEventListener("click", () => {
    const length = Number(document.getElementById("pw-length").value) || 20;
    const safeLength = Math.max(8, Math.min(64, length));
    document.getElementById("generated").value = generatePassword(safeLength);
  });
}

async function initApp() {
  bindEvents();
  setActiveFrame("splash-frame");

  setTimeout(async () => {
    if (api()) {
      await refreshState();
    }

    if (!appState.setup_complete) {
      setActiveFrame("setup-frame");
      return;
    }

    document.getElementById("sidebar").classList.add("visible");
    setActiveFrame("dashboard-frame");
  }, 1600);
}

window.addEventListener("pywebviewready", initApp);
window.addEventListener("DOMContentLoaded", () => {
  if (!window.pywebview) {
    initApp();
  }
});
