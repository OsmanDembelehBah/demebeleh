(function () {
  const api = {
    async getState() {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (!r.ok) throw new Error(`GET /api/state failed (${r.status})`);
      return r.json();
    },
    async syncAll(payload) {
      const r = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || `POST /api/sync failed (${r.status})`);
      return data;
    },
    async getAuth() {
      const r = await fetch("/api/auth", { cache: "no-store" });
      if (!r.ok) throw new Error(`GET /api/auth failed (${r.status})`);
      return r.json();
    },
    async setAuthOnce(salt, hash) {
      const r = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ salt, hash }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || `POST /api/auth failed (${r.status})`);
      return data;
    },
    async saveEntry(entry) {
      const r = await fetch("/api/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || `POST /api/entries failed (${r.status})`);
      return data;
    },
    async deleteEntry(id) {
      const r = await fetch(`/api/entries/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!r.ok) throw new Error(`DELETE /api/entries failed (${r.status})`);
      return r.json();
    },
  };

  window.DEMBELEH_NEON = api;

  // Expose a one-command push from whatever is currently on the laptop screen/storage
  window.pushAllToNeon = async function pushAllToNeon(extraEntries = []) {
    const buckets = { goals: [], journal: [], secrets: [], inspirations: [] };
    const seen = new Set();

    const addItem = (item) => {
      if (!item || !item.title) return;
      const id = String(item.id || `${item.title}`.toLowerCase().replace(/\W+/g, "-"));
      if (seen.has(id)) return;
      seen.add(id);

      const type = String(item.type || item.category || "").toLowerCase();
      const record = {
        id,
        title: String(item.title),
        notes: String(item.notes ?? item.body ?? ""),
        targetDate: String(item.targetDate ?? ""),
        progress: Number(item.progress ?? 0),
        pinned: Boolean(item.pinned),
        cipher: item.cipher || null,
        iv: item.iv || null,
        sourceUrl: item.sourceUrl || "",
      };

      if (type.includes("secret") || record.cipher) buckets.secrets.push(record);
      else if (type.includes("journal")) buckets.journal.push(record);
      else if (type.includes("insp")) buckets.inspirations.push(record);
      else buckets.goals.push(record);
    };

    for (const k of Object.keys(localStorage)) {
      if (k === "dembeleh_cloud_state") continue;
      try {
        const raw = JSON.parse(localStorage.getItem(k));
        const list = Array.isArray(raw)
          ? raw
          : Array.isArray(raw?.entries)
          ? raw.entries
          : [
              ...(raw?.goals || []),
              ...(raw?.journal || []),
              ...(raw?.secrets || []),
              ...(raw?.inspirations || []),
            ];
        list.forEach(addItem);
      } catch (_) {}
    }

    for (const item of extraEntries) addItem(item);

    const result = await api.syncAll(buckets);
    return { result, buckets };
  };
})();

// Auto-load cloud state on phone/laptop without blocking on a code prompt
(async function autoCloudBoot() {
  try {
    const state = await window.DEMBELEH_NEON.getState();
    const all = [
      ...(state.goals || []).map(x => ({ ...x, type: "goal", body: x.notes })),
      ...(state.journal || []).map(x => ({ ...x, type: "journal", body: x.notes })),
      ...(state.secrets || []).map(x => ({ ...x, type: "secret" })),
      ...(state.inspirations || []).map(x => ({ ...x, type: "inspiration", body: x.notes })),
    ];
    if (all.length) {
      localStorage.setItem("dembeleh_cloud_entries", JSON.stringify(all));
      window.dispatchEvent(new CustomEvent("dembeleh:cloud-ready", { detail: { state, all } }));
    }
  } catch (e) {
    console.warn("Cloud boot skipped:", e.message);
  }
})();
