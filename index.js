import "dotenv/config";
import fs from "fs";
import path from "path";
import express from "express";
import cors from "cors";
import { PrismaClient } from "@prisma/client";

const app = express();
const prisma = globalThis.__prisma || new PrismaClient();
if (!globalThis.__prisma) globalThis.__prisma = prisma;

const PORT = process.env.PORT || 8080;
const pub = path.join(process.cwd(), "public");

app.use(cors());
app.use(express.json({ limit: "2mb" }));

// Serve UI files directly (works on Vercel serverless & local)
const sendStatic = (file, mime) => (_req, res) => {
  try {
    res.setHeader("Content-Type", mime);
    res.send(fs.readFileSync(path.join(pub, file)));
  } catch (e) {
    res.status(404).send("Not found: " + file);
  }
};

app.get("/", sendStatic("index.html", "text/html; charset=utf-8"));
app.get("/index.html", sendStatic("index.html", "text/html; charset=utf-8"));
app.get("/styles.css", sendStatic("styles.css", "text/css; charset=utf-8"));
app.get("/app.js", sendStatic("app.js", "application/javascript; charset=utf-8"));
app.get("/crypto.js", sendStatic("crypto.js", "application/javascript; charset=utf-8"));
app.get("/neon-client.js", sendStatic("neon-client.js", "application/javascript; charset=utf-8"));

// API routes
app.get("/api/auth", async (_req, res) => {
  try {
    const auth = await prisma.vaultAuth.findUnique({ where: { id: 1 } });
    res.json(auth ? { salt: auth.salt, hash: auth.hash } : null);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/auth", async (req, res) => {
  try {
    const { salt, hash } = req.body || {};
    if (!salt || !hash) return res.status(400).json({ error: "Missing salt or hash" });
    const existing = await prisma.vaultAuth.findUnique({ where: { id: 1 } });
    if (existing) return res.json({ salt: existing.salt, hash: existing.hash, locked: true });
    const auth = await prisma.vaultAuth.create({ data: { id: 1, salt, hash } });
    res.json({ salt: auth.salt, hash: auth.hash, locked: false });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/auth", async (req, res) => {
  try {
    const { salt, hash } = req.body || {};
    if (!salt || !hash) return res.status(400).json({ error: "Missing salt or hash" });
    const auth = await prisma.vaultAuth.upsert({
      where: { id: 1 },
      update: { salt, hash },
      create: { id: 1, salt, hash },
    });
    res.json({ salt: auth.salt, hash: auth.hash });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


app.get("/api/state", async (_req, res) => {
  try {
    const [entries, goals, journal, secrets, inspirations, auth] = await Promise.all([
      prisma.entry.findMany({ orderBy: { updatedAt: "desc" } }).catch(() => []),
      prisma.goal.findMany({ orderBy: { updatedAt: "desc" } }).catch(() => []),
      prisma.journalEntry.findMany({ orderBy: { updatedAt: "desc" } }).catch(() => []),
      prisma.secretVault.findMany({ orderBy: { updatedAt: "desc" } }).catch(() => []),
      prisma.inspiration.findMany({ orderBy: { updatedAt: "desc" } }).catch(() => []),
      prisma.vaultAuth.findUnique({ where: { id: 1 } }).catch(() => null),
    ]);
    res.json({
      entries,
      goals,
      journal,
      secrets,
      inspirations,
      auth: auth ? { salt: auth.salt, hash: auth.hash } : null,
    });
  } catch (err) {
    console.error("GET /api/state error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/entries", async (_req, res) => {
  try {
    const rows = await prisma.entry.findMany({ orderBy: { updatedAt: "desc" } });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/entries", async (req, res) => {
  try {
    const item = req.body || {};
    const existing = await prisma.entry.findUnique({ where: { id: item.id } });
    const saved = await prisma.entry.upsert({
      where: { id: item.id },
      update: {
        type: item.type,
        title: item.title,
        body: item.body || "",
        cipher: item.cipher || null,
        iv: item.iv || null,
        targetDate: item.targetDate || "",
        progress: Number(item.progress || 0),
        pinned: Boolean(item.pinned),
        version: (existing?.version || 0) + 1,
      },
      create: {
        id: item.id,
        type: item.type,
        title: item.title,
        body: item.body || "",
        cipher: item.cipher || null,
        iv: item.iv || null,
        targetDate: item.targetDate || "",
        progress: Number(item.progress || 0),
        pinned: Boolean(item.pinned),
        version: 1,
      },
    });
    if (item.type === "goal" || item.type === "2027 Goal") {
      await prisma.goal.upsert({
        where: { id: String(item.id) },
        update: { title: item.title, notes: item.body || "", targetDate: item.targetDate || "", progress: Number(item.progress || 0), pinned: Boolean(item.pinned), updatedAt: new Date() },
        create: { id: String(item.id), title: item.title, notes: item.body || "", targetDate: item.targetDate || "", progress: Number(item.progress || 0), pinned: Boolean(item.pinned) }
      });
    } else if (item.type === "journal") {
      await prisma.journalEntry.upsert({
        where: { id: String(item.id) },
        update: { title: item.title, notes: item.body || "", targetDate: item.targetDate || "", pinned: Boolean(item.pinned), updatedAt: new Date() },
        create: { id: String(item.id), title: item.title, notes: item.body || "", targetDate: item.targetDate || "", pinned: Boolean(item.pinned) }
      });
    } else if (item.type === "secret") {
      await prisma.secretVault.upsert({
        where: { id: String(item.id) },
        update: { title: item.title, cipher: item.cipher || "", iv: item.iv || "", pinned: Boolean(item.pinned), updatedAt: new Date() },
        create: { id: String(item.id), title: item.title, cipher: item.cipher || "", iv: item.iv || "", pinned: Boolean(item.pinned) }
      });
    } else if (item.type === "inspiration") {
      await prisma.inspiration.upsert({
        where: { id: String(item.id) },
        update: { title: item.title, notes: item.body || "", sourceUrl: item.sourceUrl || "", pinned: Boolean(item.pinned), updatedAt: new Date() },
        create: { id: String(item.id), title: item.title, notes: item.body || "", sourceUrl: item.sourceUrl || "", pinned: Boolean(item.pinned) }
      });
    }
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/entries/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const sid = String(id);
    await Promise.all([
      prisma.entry.deleteMany({ where: { id: sid } }),
      prisma.goal.deleteMany({ where: { id: sid } }),
      prisma.journalEntry.deleteMany({ where: { id: sid } }),
      prisma.secretVault.deleteMany({ where: { id: sid } }),
      prisma.inspiration.deleteMany({ where: { id: sid } }),
    ]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log(`DEMBELEH running at http://localhost:${PORT}`));
}

export default app;
