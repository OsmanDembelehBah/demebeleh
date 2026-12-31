import "dotenv/config";
import express from "express";
import cors from "cors";
import { PrismaClient } from "@prisma/client";

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PORT || 8080;

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.static("public"));

const clients = new Set();
function broadcast(event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) res.write(msg);
}

app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  clients.add(res);
  req.on("close", () => clients.delete(res));
});

app.get("/api/auth", async (_req, res) => {
  const auth = await prisma.vaultAuth.findUnique({ where: { id: 1 } });
  res.json(auth ? { salt: auth.salt, hash: auth.hash } : null);
});

app.put("/api/auth", async (req, res) => {
  const { salt, hash } = req.body;
  if (!salt || !hash) return res.status(400).json({ error: "Missing salt or hash" });
  const auth = await prisma.vaultAuth.upsert({
    where: { id: 1 },
    update: { salt, hash },
    create: { id: 1, salt, hash },
  });
  res.json({ salt: auth.salt, hash: auth.hash });
});

app.get("/api/entries", async (_req, res) => {
  const rows = await prisma.entry.findMany({ orderBy: { updatedAt: "desc" } });
  res.json(rows);
});

app.post("/api/entries", async (req, res) => {
  const item = req.body;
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
  broadcast("entry_saved", saved);
  res.json(saved);
});

app.delete("/api/entries/:id", async (req, res) => {
  const { id } = req.params;
  await prisma.entry.deleteMany({ where: { id } });
  broadcast("entry_deleted", { id });
  res.json({ ok: true });
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log(`DEMBELEH running at http://localhost:${PORT}`));
}

export default app;
