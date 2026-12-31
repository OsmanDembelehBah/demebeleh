import { PrismaClient } from "@prisma/client";
const prisma = globalThis.__prisma || new PrismaClient();
if (!globalThis.__prisma) globalThis.__prisma = prisma;

export default async function handler(req, res) {
  if (req.method === "GET") {
    const rows = await prisma.entry.findMany({ orderBy: { updatedAt: "desc" } });
    return res.status(200).json(rows);
  }
  if (req.method === "POST") {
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
    return res.status(200).json(saved);
  }
  return res.status(405).json({ error: "Method not allowed" });
}
