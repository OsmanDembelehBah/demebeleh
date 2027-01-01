import { PrismaClient } from "@prisma/client";
const prisma = globalThis.__prisma || new PrismaClient();
if (process.env.NODE_ENV !== "production") globalThis.__prisma = prisma;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  try {
    const { goals = [], journal = [], secrets = [], inspirations = [] } = req.body || {};

    for (const g of goals) {
      if (!g?.id || !g?.title) continue;
      await prisma.goal.upsert({
        where: { id: String(g.id) },
        update: {
          title: String(g.title),
          notes: String(g.notes ?? g.body ?? ""),
          targetDate: String(g.targetDate ?? ""),
          progress: Number(g.progress ?? 0),
          pinned: Boolean(g.pinned),
          updatedAt: new Date(),
        },
        create: {
          id: String(g.id),
          title: String(g.title),
          notes: String(g.notes ?? g.body ?? ""),
          targetDate: String(g.targetDate ?? ""),
          progress: Number(g.progress ?? 0),
          pinned: Boolean(g.pinned),
        },
      });
    }

    for (const j of journal) {
      if (!j?.id || !j?.title) continue;
      await prisma.journalEntry.upsert({
        where: { id: String(j.id) },
        update: {
          title: String(j.title),
          notes: String(j.notes ?? j.body ?? ""),
          targetDate: String(j.targetDate ?? ""),
          pinned: Boolean(j.pinned),
          updatedAt: new Date(),
        },
        create: {
          id: String(j.id),
          title: String(j.title),
          notes: String(j.notes ?? j.body ?? ""),
          targetDate: String(j.targetDate ?? ""),
          pinned: Boolean(j.pinned),
        },
      });
    }

    for (const s of secrets) {
      if (!s?.id || !s?.title || !s?.cipher || !s?.iv) continue;
      await prisma.secretVault.upsert({
        where: { id: String(s.id) },
        update: {
          title: String(s.title),
          cipher: String(s.cipher),
          iv: String(s.iv),
          pinned: Boolean(s.pinned),
          updatedAt: new Date(),
        },
        create: {
          id: String(s.id),
          title: String(s.title),
          cipher: String(s.cipher),
          iv: String(s.iv),
          pinned: Boolean(s.pinned),
        },
      });
    }

    for (const i of inspirations) {
      if (!i?.id || !i?.title) continue;
      await prisma.inspiration.upsert({
        where: { id: String(i.id) },
        update: {
          title: String(i.title),
          notes: String(i.notes ?? i.body ?? ""),
          sourceUrl: String(i.sourceUrl ?? ""),
          pinned: Boolean(i.pinned),
          updatedAt: new Date(),
        },
        create: {
          id: String(i.id),
          title: String(i.title),
          notes: String(i.notes ?? i.body ?? ""),
          sourceUrl: String(i.sourceUrl ?? ""),
          pinned: Boolean(i.pinned),
        },
      });
    }

    res.status(200).json({
      ok: true,
      counts: {
        goals: goals.length,
        journal: journal.length,
        secrets: secrets.length,
        inspirations: inspirations.length,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}
