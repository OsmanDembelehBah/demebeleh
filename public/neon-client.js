(function () {
  const SEED_GOALS = [
    { id: "goal-q1-10k-prop", title: "Hit $10,000 USD in Forex Prop Firm Payouts (Q1 2027)", notes: "Trade strictly prop firms from January through March 2027, focusing on EUR/USD and XAU/USD on MT5 and TradingView.", targetDate: "2027-03-31", progress: 0, pinned: true },
    { id: "goal-equity-edge-pass", title: "Pass Equity Edge Prop Firm Evaluation", notes: "Pass all Equity Edge evaluation phases before the end of January 2027 with full rule compliance.", targetDate: "2027-02-28", progress: 0, pinned: true },
    { id: "goal-equity-edge-payout", title: "Receive First Equity Edge Payout in January", notes: "Once funded with Equity Edge, trade conservatively and withdraw first payout before January 31, 2027.", targetDate: "2027-01-31", progress: 0, pinned: false },
    { id: "goal-master-js", title: "Master JavaScript (Q1 2027)", notes: "Core fundamentals, async/await, DOM, APIs, ES6+, and backend workflows.", targetDate: "2027-03-31", progress: 0, pinned: false },
    { id: "goal-njaix-ai", title: "Build and Train Njaix AI (Q1 2027)", notes: "Architecture, datasets, training, evaluation, and prototype deployment.", targetDate: "2027-03-31", progress: 0, pinned: false }
  ];

  const api = {
    async getState() {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (!r.ok) throw new Error("GET /api/state failed " + r.status);
      return r.json();
    },
    async syncAll(payload) {
      const r = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "POST /api/sync failed");
      return data;
    }
  };

  window.DEMBELEH_NEON = api;

  async function bootSync() {
    try {
      const state = await api.getState();
      const total =
        (state.goals?.length || 0) +
        (state.journal?.length || 0) +
        (state.secrets?.length || 0) +
        (state.inspirations?.length || 0);

      if (total === 0) {
        await api.syncAll({ goals: SEED_GOALS, journal: [], secrets: [], inspirations: [] });
        const fresh = await api.getState();
        localStorage.setItem("dembeleh_cloud_state", JSON.stringify(fresh));
        window.dispatchEvent(new CustomEvent("dembeleh:cloud-ready", { detail: fresh }));
        return;
      }

      localStorage.setItem("dembeleh_cloud_state", JSON.stringify(state));
      const all = [
        ...(state.goals || []).map(x => ({ ...x, type: "goal", body: x.notes })),
        ...(state.journal || []).map(x => ({ ...x, type: "journal", body: x.notes })),
        ...(state.secrets || []).map(x => ({ ...x, type: "secret" })),
        ...(state.inspirations || []).map(x => ({ ...x, type: "inspiration", body: x.notes }))
      ];
      localStorage.setItem("dembeleh_entries", JSON.stringify(all));
      window.dispatchEvent(new CustomEvent("dembeleh:cloud-ready", { detail: state }));
    } catch (e) {
      console.warn("Neon bootSync error:", e);
    }
  }

  window.addEventListener("DOMContentLoaded", bootSync);
})();
