const STORAGE_KEY = "dembeleh_entries_v1";
const AUTH_KEY = "dembeleh_auth_v1";

// Ready to wire into your Neon + Prisma backend later
const API_CONFIG = { enabled: false, baseUrl: "/api" };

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

// Cross-device hydrate from Neon /api/state on startup
window.hydrateFromNeon = async function hydrateFromNeon() {
  try {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (!res.ok) return null;
    const state = await res.json();
    const hasCloudData =
      (state.goals?.length || 0) +
      (state.journal?.length || 0) +
      (state.secrets?.length || 0) +
      (state.inspirations?.length || 0) > 0;

    if (hasCloudData) {
      localStorage.setItem("dembeleh_cloud_state", JSON.stringify(state));
      window.dispatchEvent(new CustomEvent("dembeleh:synced", { detail: state }));
    }
    return state;
  } catch (err) {
    console.warn("Hydrate fallback to local:", err);
    return null;
  }
};

window.addEventListener("DOMContentLoaded", () => {
  window.hydrateFromNeon();
});


// DEMBELEH_UI_BRIDGE: hydrate UI from /api/state on phone & laptop
(function () {
  async function loadCloudIntoUI() {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) return;
      const state = await res.json();

      const mapped = [
        ...(state.goals || []).map((g) => ({
          id: g.id,
          type: "goal",
          title: g.title,
          body: g.notes || "",
          notes: g.notes || "",
          targetDate: g.targetDate || "",
          progress: g.progress ?? 0,
          pinned: Boolean(g.pinned),
          updatedAt: g.updatedAt,
        })),
        ...(state.journal || []).map((j) => ({
          id: j.id,
          type: "journal",
          title: j.title,
          body: j.notes || "",
          notes: j.notes || "",
          targetDate: j.targetDate || "",
          pinned: Boolean(j.pinned),
          updatedAt: j.updatedAt,
        })),
        ...(state.secrets || []).map((s) => ({
          id: s.id,
          type: "secret",
          title: s.title,
          cipher: s.cipher,
          iv: s.iv,
          pinned: Boolean(s.pinned),
          updatedAt: s.updatedAt,
        })),
        ...(state.inspirations || []).map((i) => ({
          id: i.id,
          type: "inspiration",
          title: i.title,
          body: i.notes || "",
          notes: i.notes || "",
          sourceUrl: i.sourceUrl || "",
          pinned: Boolean(i.pinned),
          updatedAt: i.updatedAt,
        })),
        ...(state.entries || []),
      ];

      if (!mapped.length) return;

      // Update common state globals if present
      if (Array.isArray(window.entries)) {
        window.entries.length = 0;
        window.entries.push(...mapped);
      }
      if (typeof window.state === "object" && window.state !== null) {
        window.state.entries = mapped;
        window.state.goals = state.goals || [];
        window.state.journal = state.journal || [];
        window.state.secrets = state.secrets || [];
        window.state.inspirations = state.inspirations || [];
      }

      // Trigger whichever render hook the app exposes
      for (const fnName of ["render", "renderEntries", "renderAll", "refreshUI", "init"]) {
        if (typeof window[fnName] === "function") {
          try { window[fnName](); } catch (_) {}
        }
      }

      // If still showing empty state, build a clean fallback list inside the main container
      const emptyBox = Array.from(document.querySelectorAll("div, section, main")).find((el) =>
        el.textContent && el.textContent.includes("Nothing here yet.") && el.children.length <= 4
      );
      if (emptyBox && !document.getElementById("dembeleh-neon-cards")) {
        const goals = state.goals || [];
        if (goals.length) {
          const wrap = document.createElement("div");
          wrap.id = "dembeleh-neon-cards";
          wrap.style.cssText = "display:grid;gap:12px;margin-top:12px;";
          wrap.innerHTML = goals
            .map(
              (g) => `
              <div style="border:1px solid #27272a;border-radius:12px;padding:14px;background:#111114;color:#f4f4f5;">
                <div style="font-weight:600;font-size:15px;">${g.title}</div>
                ${g.notes ? `<div style="color:#a1a1aa;font-size:13px;margin-top:6px;line-height:1.4;">${g.notes}</div>` : ""}
                ${g.targetDate ? `<div style="color:#71717a;font-size:12px;margin-top:8px;">Target: ${g.targetDate}</div>` : ""}
              </div>`
            )
            .join("");
          emptyBox.replaceWith(wrap);
        }
      }
    } catch (e) {
      console.warn("UI bridge error:", e);
    }
  }

  window.addEventListener("DOMContentLoaded", () => setTimeout(loadCloudIntoUI, 150));
  window.addEventListener("dembeleh:cloud-ready", loadCloudIntoUI);
})();
