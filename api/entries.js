import { PrismaClient } from "@prisma/client";
const prisma = globalThis.__prisma || new PrismaClient();
if (process.env.NODE_ENV !== "production") globalThis.__prisma = prisma;

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const rows = await prisma.entry.findMany({ orderBy: { updatedAt: "desc" } });
      return res.status(200).json(rows);
    }

    if (req.method === "POST") {
      const item = req.body || {};
      if (!item.id || !item.title) {
        return res.status(400).json({ error: "Missing id or title" });
      }
      const type = String(item.type || "goal");
      const saved = await prisma.entry.upsert({
        where: { id: String(item.id) },
        update: {
          type,
          title: String(item.title),
          body: String(item.body ?? item.notes ?? ""),
          cipher: item.cipher ?? null,
          iv: item.iv ?? null,
          targetDate: String(item.targetDate ?? ""),
          progress: Number(item.progress ?? 0),
          pinned: Boolean(item.pinned),
          version: { increment: 1 },
        },
        create: {
          id: String(item.id),
          type,
          title: String(item.title),
          body: String(item.body ?? item.notes ?? ""),
          cipher: item.cipher ?? null,
          iv: item.iv ?? null,
          targetDate: String(item.targetDate ?? ""),
          progress: Number(item.progress ?? 0),
          pinned: Boolean(item.pinned),
          version: 1,
        },
      });

      const id = String(item.id);
      const title = String(item.title);
      const notes = String(item.body ?? item.notes ?? "");
      const targetDate = String(item.targetDate ?? "");
      const progress = Number(item.progress ?? 0);
      const pinned = Boolean(item.pinned);

      if (type === "goal" || type === "2027 Goal") {
        await prisma.goal.upsert({
          where: { id },
          update: { title, notes, targetDate, progress, pinned, updatedAt: new Date() },
          create: { id, title, notes, targetDate, progress, pinned },
        });
      } else if (type === "journal") {
        await prisma.journalEntry.upsert({
          where: { id },
          update: { title, notes, targetDate, pinned, updatedAt: new Date() },
          create: { id, title, notes, targetDate, pinned },
        });
      } else if (type === "secret" && item.cipher && item.iv) {
        await prisma.secretVault.upsert({
          where: { id },
          update: { title, cipher: String(item.cipher), iv: String(item.iv), pinned, updatedAt: new Date() },
          create: { id, title, cipher: String(item.cipher), iv: String(item.iv), pinned },
        });
      } else if (type === "inspiration") {
        await prisma.inspiration.upsert({
          where: { id },
          update: { title, notes, sourceUrl: String(item.sourceUrl ?? ""), pinned, updatedAt: new Date() },
          create: { id, title, notes, sourceUrl: String(item.sourceUrl ?? ""), pinned },
        });
      }

      return res.status(200).json(saved);
    }

    if (req.method === "DELETE") {
      const id = String(req.query?.id || req.body?.id || "");
      if (!id) return res.status(400).json({ error: "Missing id" });
      await Promise.all([
        prisma.entry.deleteMany({ where: { id } }),
        prisma.goal.deleteMany({ where: { id } }),
        prisma.journalEntry.deleteMany({ where: { id } }),
        prisma.secretVault.deleteMany({ where: { id } }),
        prisma.inspiration.deleteMany({ where: { id } }),
      ]);
      return res.status(200).json({ ok: true, id });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("api/entries error:", err);
    return res.status(500).json({ error: err.message });
  }
}
