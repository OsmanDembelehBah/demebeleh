import "dotenv/config";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import cors from "cors";
import { PrismaClient } from "@prisma/client";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, "public");

const app = express();
const prisma = globalThis.__prisma || new PrismaClient();
if (!globalThis.__prisma) globalThis.__prisma = prisma;

const PORT = process.env.PORT || 8080;

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.static(publicDir));

app.get("/api/auth", async (_req, res) => {
  try {
    const auth = await prisma.vaultAuth.findUnique({ where: { id: 1 } });
    res.json(auth ? { salt: auth.salt, hash: auth.hash } : null);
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
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/entries/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.entry.deleteMany({ where: { id: String(id) } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log(`DEMBELEH running at http://localhost:${PORT}`));
}

export default app;
