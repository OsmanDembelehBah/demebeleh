const STORAGE_KEY = "dembeleh_entries_v1";
const AUTH_KEY = "dembeleh_auth_v1";

// Ready to wire into your Neon + Prisma backend later
const API_CONFIG = { enabled: true, baseUrl: "/api" };

let entries = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
let authConfig = JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
let vaultKey = null;
let activeTab = "goals";
let inspoFilter = "all";

const META = {
  goals: { title: "2027 Goals", sub: "Targets and milestones you are building toward." },
  journal: { title: "Journal", sub: "Daily notes, thoughts, and reflections." },
  secrets: { title: "Secrets Vault", sub: "Encrypted locally with AES-GCM. Only your code unlocks these." },
  inspirations: { title: "Inspirations", sub: "What you want to accomplish and what you will accomplish." },
};

const el = id => document.getElementById(id);

function saveLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  el("sync-status").textContent = API_CONFIG.enabled ? "Synced" : "Saved locally";
}

function initLockScreen() {
  const isSetup = !authConfig;
  el("lock-message").textContent = isSetup
    ? "Set your private passcode to initialize DEMBELEH."
    : "Enter your passcode to unlock.";
  el("lock-btn").textContent = isSetup ? "Create Passcode" : "Unlock";
}

el("lock-form").addEventListener("submit", async e => {
  e.preventDefault();
  const pin = el("pin-input").value.trim();
  if (!pin) return;
  el("lock-error").textContent = "";

  if (!authConfig) {
    const salt = VaultCrypto.randomSalt();
    const hash = await VaultCrypto.hashPin(pin, salt);
    authConfig = { salt, hash };
    localStorage.setItem(AUTH_KEY, JSON.stringify(authConfig));
  } else {
    const check = await VaultCrypto.hashPin(pin, authConfig.salt);
    if (check !== authConfig.hash) {
      el("lock-error").textContent = "Incorrect passcode.";
      return;
    }
  }

  vaultKey = await VaultCrypto.deriveKey(pin, authConfig.salt);
  el("pin-input").value = "";
  el("lock-screen").classList.add("hidden");
  el("app").classList.remove("hidden");
  render();
});

el("lock-now-btn").addEventListener("click", () => {
  vaultKey = null;
  el("app").classList.add("hidden");
  el("lock-screen").classList.remove("hidden");
  initLockScreen();
});

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll(".nav-item, .mobile-item").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  el("view-title").textContent = META[tab].title;
  el("view-subtitle").textContent = META[tab].sub;
  el("inspiration-filters").classList.toggle("hidden", tab !== "inspirations");
  render();
}

document.querySelectorAll(".nav-item, .mobile-item").forEach(btn => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

document.querySelectorAll("#inspiration-filters .pill").forEach(pill => {
  pill.addEventListener("click", () => {
    inspoFilter = pill.dataset.filter;
    document.querySelectorAll("#inspiration-filters .pill").forEach(p => p.classList.remove("active"));
    pill.classList.add("active");
    render();
  });
});

el("search-input").addEventListener("input", render);

function openModal(entry = null) {
  el("entry-modal").classList.remove("hidden");
  el("modal-title").textContent = entry ? "Edit Entry" : "New Entry";
  el("entry-id").value = entry ? entry.id : "";
  el("entry-type").value = entry
    ? entry.type
    : activeTab === "inspirations"
      ? (inspoFilter === "going" ? "going" : "want")
      : activeTab;
  el("entry-title").value = entry ? entry.title : "";
  el("entry-body").value = entry ? entry._plainBody || entry.body || "" : "";
  el("entry-date").value = entry ? entry.targetDate || "" : "";
  el("entry-progress").value = entry ? entry.progress || 0 : 0;
  el("progress-val").textContent = `${el("entry-progress").value}%`;
  el("entry-pinned").checked = Boolean(entry && entry.pinned);
  toggleGoalFields();
}

function closeModal() {
  el("entry-modal").classList.add("hidden");
  el("entry-form").reset();
}

function toggleGoalFields() {
  const isGoal = el("entry-type").value === "goals";
  el("goal-fields").classList.toggle("hidden", !isGoal);
}

el("entry-type").addEventListener("change", toggleGoalFields);
el("entry-progress").addEventListener("input", e => {
  el("progress-val").textContent = `${e.target.value}%`;
});
el("new-entry-btn").addEventListener("click", () => openModal());
el("empty-new-btn").addEventListener("click", () => openModal());
el("close-modal-btn").addEventListener("click", closeModal);
el("cancel-modal-btn").addEventListener("click", closeModal);

el("entry-form").addEventListener("submit", async e => {
  e.preventDefault();
  const id = el("entry-id").value || crypto.randomUUID();
  const type = el("entry-type").value;
  const title = el("entry-title").value.trim();
  const rawBody = el("entry-body").value.trim();
  const targetDate = el("entry-date").value;
  const progress = Number(el("entry-progress").value);
  const pinned = el("entry-pinned").checked;

  let record = {
    id,
    type,
    title,
    targetDate,
    progress,
    pinned,
    updatedAt: new Date().toISOString(),
  };

  if (type === "secrets") {
    const enc = await VaultCrypto.encryptText(rawBody, vaultKey);
    record.cipher = enc.cipher;
    record.iv = enc.iv;
    record.body = "";
  } else {
    record.body = rawBody;
  }

  const idx = entries.findIndex(x => x.id === id);
  if (idx >= 0) entries[idx] = record;
  else entries.unshift(record);

  saveLocal();
  closeModal();
  render();
});

async function render() {
  const q = el("search-input").value.trim().toLowerCase();
  let list = entries.filter(item => {
    if (activeTab === "inspirations") {
      if (item.type !== "want" && item.type !== "going") return false;
      if (inspoFilter !== "all" && item.type !== inspoFilter) return false;
    } else if (item.type !== activeTab) {
      return false;
    }
    return !q || item.title.toLowerCase().includes(q) || (item.body || "").toLowerCase().includes(q);
  });

  list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt.localeCompare(a.updatedAt));

  const grid = el("entries-grid");
  grid.innerHTML = "";
  el("empty-state").classList.toggle("hidden", list.length > 0);

  for (const item of list) {
    let displayBody = item.body || "";
    if (item.type === "secrets" && item.cipher && vaultKey) {
      try {
        displayBody = await VaultCrypto.decryptText(item.cipher, item.iv, vaultKey);
        item._plainBody = displayBody;
      } catch {
        displayBody = "[Unable to decrypt with current passcode]";
      }
    }

    const badgeLabel = item.type === "want" ? "Want" : item.type === "going" ? "Going" : item.pinned ? "Pinned" : "";
    const card = document.createElement("article");
    card.className = "card";
    card.innerHTML = `
      <div class="card-top">
        <div class="card-title"></div>
        ${badgeLabel ? `<span class="card-badge">${badgeLabel}</span>` : ""}
      </div>
      <div class="card-body"></div>
      ${item.type === "goals" ? `
        <div class="progress-wrap">
          <div class="progress-meta">
            <span>${item.targetDate || "2027"}</span>
            <span>${item.progress || 0}%</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${item.progress || 0}%"></div>
          </div>
        </div>
      ` : ""}
      <div class="card-footer">
        <span>${new Date(item.updatedAt).toLocaleDateString()}</span>
        <div class="card-actions">
          <button type="button" class="edit-btn">Edit</button>
          <button type="button" class="del-btn">Delete</button>
        </div>
      </div>
    `;
    card.querySelector(".card-title").textContent = item.title;
    card.querySelector(".card-body").textContent = displayBody;
    card.querySelector(".edit-btn").addEventListener("click", () => openModal(item));
    card.querySelector(".del-btn").addEventListener("click", () => {
      entries = entries.filter(x => x.id !== item.id);
      saveLocal();
      render();
    });
    grid.appendChild(card);
  }
}

el("export-btn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ authConfig, entries }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "dembeleh-2027-backup.json";
  a.click();
});

el("import-btn").addEventListener("click", () => el("import-file").click());
el("import-file").addEventListener("change", e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (Array.isArray(data.entries)) {
        entries = data.entries;
        saveLocal();
        render();
      }
    } catch {}
  };
  reader.readAsText(file);
});

initLockScreen();

// Cross-device hydrate from Neon /api/state into real entries[] + render()
(function () {
  function mapStateToEntries(state) {
    const out = [];
    const seen = new Set();
    const pushItem = (item) => {
      if (!item || !item.id || seen.has(String(item.id))) return;
      seen.add(String(item.id));
      out.push(item);
    };

    for (const g of state.goals || []) {
      pushItem({
        id: g.id,
        type: "goal",
        title: g.title || "",
        body: g.notes || "",
        targetDate: g.targetDate || "",
        progress: Number(g.progress ?? 0),
        pinned: Boolean(g.pinned),
        version: Number(g.version ?? 1),
        updatedAt: g.updatedAt || new Date().toISOString(),
      });
    }
    for (const j of state.journal || []) {
      pushItem({
        id: j.id,
        type: "journal",
        title: j.title || "",
        body: j.notes || "",
        targetDate: j.targetDate || "",
        progress: 0,
        pinned: Boolean(j.pinned),
        version: Number(j.version ?? 1),
        updatedAt: j.updatedAt || new Date().toISOString(),
      });
    }
    for (const s of state.secrets || []) {
      pushItem({
        id: s.id,
        type: "secret",
        title: s.title || "",
        body: "",
        cipher: s.cipher || "",
        iv: s.iv || "",
        targetDate: "",
        progress: 0,
        pinned: Boolean(s.pinned),
        version: Number(s.version ?? 1),
        updatedAt: s.updatedAt || new Date().toISOString(),
      });
    }
    for (const i of state.inspirations || []) {
      pushItem({
        id: i.id,
        type: "inspiration",
        title: i.title || "",
        body: i.notes || "",
        sourceUrl: i.sourceUrl || "",
        targetDate: "",
        progress: 0,
        pinned: Boolean(i.pinned),
        version: Number(i.version ?? 1),
        updatedAt: i.updatedAt || new Date().toISOString(),
      });
    }
    for (const e of state.entries || []) {
      pushItem(e);
    }
    return out;
  }

  function setSyncLabel(text) {
    const el = document.getElementById("sync-status");
    if (el) el.textContent = text;
  }

  async function hydrateFromNeon() {
    try {
      setSyncLabel("Syncing Neon...");
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const state = await res.json();
      const cloudEntries = mapStateToEntries(state);

      if (cloudEntries.length > 0 && typeof entries !== "undefined" && Array.isArray(entries)) {
        entries.length = 0;
        entries.push(...cloudEntries);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
        } catch (_) {}
        if (typeof render === "function") {
          await render();
        }
      }
      localStorage.setItem("dembeleh_cloud_state", JSON.stringify(state));
      setSyncLabel("Neon Synced");
      window.dispatchEvent(new CustomEvent("dembeleh:synced", { detail: state }));
    } catch (err) {
      console.warn("Neon hydrate skipped:", err);
      setSyncLabel("Local Ready");
    }
  }

  // Mirror form submits & deletes directly to /api/entries
  document.addEventListener("submit", (e) => {
    if (e.target && e.target.id === "entry-form") {
      setTimeout(async () => {
        try {
          const id = document.getElementById("entry-id")?.value;
          const latest =
            (typeof entries !== "undefined" && Array.isArray(entries)
              ? entries.find((x) => String(x.id) === String(id)) || entries[0]
              : null) || null;
          if (latest && latest.id && latest.title) {
            setSyncLabel("Saving...");
            await fetch("/api/entries", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(latest),
            });
            setSyncLabel("Neon Synced");
          }
        } catch (_) {
          setSyncLabel("Sync Retry");
        }
      }, 120);
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(hydrateFromNeon, 120));
  } else {
    setTimeout(hydrateFromNeon, 120);
  }
})();

// DEMBELEH_NEON_SYNC_V4: hydrate entries[] from /api/state, re-render on tab/unlock, mirror CRUD
(function () {
  let syncInFlight = null;

  function mapCloudState(state) {
    const out = [];
    const seen = new Set();
    const add = (item) => {
      if (!item || !item.id) return;
      const key = String(item.id);
      if (seen.has(key)) return;
      seen.add(key);
      out.push(item);
    };

    for (const g of state.goals || []) {
      add({
        id: g.id,
        type: "goal",
        title: g.title || "",
        body: g.notes || "",
        targetDate: g.targetDate || "",
        progress: Number(g.progress ?? 0),
        pinned: Boolean(g.pinned),
        version: Number(g.version ?? 1),
        updatedAt: g.updatedAt || new Date().toISOString(),
      });
    }
    for (const j of state.journal || []) {
      add({
        id: j.id,
        type: "journal",
        title: j.title || "",
        body: j.notes || "",
        targetDate: j.targetDate || "",
        progress: 0,
        pinned: Boolean(j.pinned),
        version: Number(j.version ?? 1),
        updatedAt: j.updatedAt || new Date().toISOString(),
      });
    }
    for (const s of state.secrets || []) {
      add({
        id: s.id,
        type: "secret",
        title: s.title || "",
        body: "",
        cipher: s.cipher || "",
        iv: s.iv || "",
        targetDate: "",
        progress: 0,
        pinned: Boolean(s.pinned),
        version: Number(s.version ?? 1),
        updatedAt: s.updatedAt || new Date().toISOString(),
      });
    }
    for (const i of state.inspirations || []) {
      add({
        id: i.id,
        type: "inspiration",
        title: i.title || "",
        body: i.notes || "",
        sourceUrl: i.sourceUrl || "",
        targetDate: "",
        progress: 0,
        pinned: Boolean(i.pinned),
        version: Number(i.version ?? 1),
        updatedAt: i.updatedAt || new Date().toISOString(),
      });
    }
    for (const e of state.entries || []) {
      add(e);
    }
    return out;
  }

  async function syncNeonNow(forceRender = true) {
    if (syncInFlight) return syncInFlight;
    const statusEl = document.getElementById("sync-status");

    syncInFlight = (async () => {
      try {
        if (statusEl) statusEl.textContent = "Syncing Neon...";
        const res = await fetch("/api/state", { cache: "no-store" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const state = await res.json();
        const mapped = mapCloudState(state);

        if (typeof STORAGE_KEY !== "undefined") {
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(mapped)); } catch (_) {}
        }
        if (typeof entries !== "undefined" && Array.isArray(entries)) {
          entries.splice(0, entries.length, ...mapped);
        }
        try { localStorage.setItem("dembeleh_cloud_state", JSON.stringify(state)); } catch (_) {}

        if (forceRender && typeof render === "function") {
          await render();
        }
        const grid = document.getElementById("entries-grid");
        const empty = document.getElementById("empty-state");
        if (grid && empty) {
          empty.classList.toggle("hidden", grid.children.length > 0);
        }
        if (statusEl) statusEl.textContent = "Neon Synced (" + mapped.length + ")";
        window.dispatchEvent(new CustomEvent("dembeleh:synced", { detail: state }));
        return state;
      } catch (err) {
        console.warn("Neon sync error:", err);
        if (statusEl) statusEl.textContent = "Local Ready";
        return null;
      } finally {
        syncInFlight = null;
      }
    })();

    return syncInFlight;
  }

  window.__DEMBELEH_SYNC = syncNeonNow;

  // Re-sync after lock form submit or tab clicks
  document.addEventListener("submit", (e) => {
    if (e.target && e.target.id === "lock-form") {
      setTimeout(() => syncNeonNow(true), 120);
    }
    if (e.target && e.target.id === "entry-form") {
      setTimeout(async () => {
        try {
          const idVal = document.getElementById("entry-id")?.value;
          const latest =
            (typeof entries !== "undefined" && Array.isArray(entries)
              ? entries.find((x) => String(x.id) === String(idVal)) || entries[0]
              : null) || null;
          if (latest && latest.id && latest.title) {
            if (statusEl) statusEl.textContent = "Saving...";
            await fetch("/api/entries", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(latest),
            });
            await syncNeonNow(true);
          }
        } catch (_) {}
      }, 150);
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => syncNeonNow(true));
  } else {
    syncNeonNow(true);
  }
})();
