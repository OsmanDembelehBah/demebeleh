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




// DEMBELEH_UI_BRIDGE_V2: non-destructive Neon render + tab filtering + direct POST /api/entries
(function () {
  let activeTab = "goals";
  let cachedState = { goals: [], journal: [], secrets: [], inspirations: [], entries: [] };

  function tabKeyFromText(txt) {
    const t = String(txt || "").trim().toLowerCase();
    if (t.startsWith("journal")) return "journal";
    if (t.startsWith("secret")) return "secrets";
    if (t.startsWith("insp")) return "inspirations";
    return "goals";
  }

  function currentItems() {
    if (activeTab === "journal") return cachedState.journal || [];
    if (activeTab === "secrets") return cachedState.secrets || [];
    if (activeTab === "inspirations") return cachedState.inspirations || [];
    return cachedState.goals || [];
  }

  function renderCards() {
    const existing = document.getElementById("dembeleh-neon-shell");
    const items = currentItems();
    const q = (document.querySelector('input[placeholder*="Search"]')?.value || "").trim().toLowerCase();
    const filtered = q
      ? items.filter((x) => (x.title || "").toLowerCase().includes(q) || (x.notes || x.body || "").toLowerCase().includes(q))
      : items;

    const host =
      existing ||
      (() => {
        const anchor =
          Array.from(document.querySelectorAll("div, section, main")).find(
            (el) => el.textContent && el.textContent.includes("Nothing here yet.") && el.children.length <= 4
          ) || document.querySelector("main") || document.body;

        const shell = document.createElement("div");
        shell.id = "dembeleh-neon-shell";
        shell.style.cssText = "display:grid;gap:12px;margin-top:12px;";
        if (anchor && anchor !== document.body && anchor.textContent?.includes("Nothing here yet.")) {
          anchor.replaceWith(shell);
        } else {
          document.body.appendChild(shell);
        }
        return shell;
      })();

    if (!filtered.length) {
      host.innerHTML =
        '<div style="border:1px dashed #27272a;border-radius:12px;padding:28px;text-align:center;color:#a1a1aa;">Nothing here yet in ' +
        activeTab +
        ".</div>";
      return;
    }

    host.innerHTML = filtered
      .map((item) => {
        const bodyText =
          activeTab === "secrets"
            ? item.cipher
              ? "Encrypted vault record (AES/GCM)"
              : item.notes || ""
            : item.notes || item.body || "";
        const meta = item.sourceUrl
          ? "Source: " + item.sourceUrl
          : item.targetDate
          ? "Target: " + item.targetDate
          : "";
        return (
          '<div style="border:1px solid #27272a;border-radius:12px;padding:14px 16px;background:#111114;color:#f4f4f5;">' +
          '<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;">' +
          '<div style="font-weight:600;font-size:15px;">' +
          escapeHtml(item.title || "Untitled") +
          "</div>" +
          '<button data-del-id="' +
          escapeHtml(item.id) +
          '" style="background:transparent;border:1px solid #3f3f46;color:#a1a1aa;border-radius:8px;padding:4px 8px;font-size:12px;cursor:pointer;">Delete</button>' +
          "</div>" +
          (bodyText
            ? '<div style="color:#a1a1aa;font-size:13px;margin-top:6px;line-height:1.45;">' + escapeHtml(bodyText) + "</div>"
            : "") +
          (meta ? '<div style="color:#71717a;font-size:12px;margin-top:8px;">' + escapeHtml(meta) + "</div>" : "") +
          "</div>"
        );
      })
      .join("");

    host.querySelectorAll("[data-del-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-del-id");
        await fetch("/api/entries?id=" + encodeURIComponent(id), { method: "DELETE" });
        await loadCloudIntoUI();
      });
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  async function loadCloudIntoUI() {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (!res.ok) return;
    cachedState = await res.json();
    renderCards();
  }

  // Hook bottom/nav tabs
  document.addEventListener("click", (e) => {
    const el = e.target.closest("button, a, [role=tab]");
    if (!el) return;
    const txt = (el.textContent || "").trim().toLowerCase();
    if (["goals", "journal", "secrets", "inspire", "inspirations"].includes(txt)) {
      activeTab = tabKeyFromText(txt);
      renderCards();
    }
    if (txt.includes("+ new entry") || txt === "create your first entry") {
      e.preventDefault();
      e.stopPropagation();
      openQuickCreate();
    }
  }, true);

  function openQuickCreate() {
    const title = prompt("Title for " + activeTab + ":");
    if (!title) return;
    const body = prompt("Notes / details (optional):") || "";
    const typeMap = { goals: "goal", journal: "journal", secrets: "secret", inspirations: "inspiration" };
    fetch("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: activeTab.slice(0, 4) + "-" + Date.now(),
        type: typeMap[activeTab] || "goal",
        title,
        body,
        notes: body,
        targetDate: "",
        progress: 0,
        pinned: false,
      }),
    }).then(() => loadCloudIntoUI());
  }

  document.addEventListener("input", (e) => {
    if (e.target?.matches('input[placeholder*="Search"]')) renderCards();
  });

  window.addEventListener("DOMContentLoaded", () => setTimeout(loadCloudIntoUI, 150));
  window.addEventListener("dembeleh:cloud-ready", loadCloudIntoUI);
})();
