import { PrismaClient } from "@prisma/client";
const prisma = globalThis.__prisma || new PrismaClient();
if (process.env.NODE_ENV !== "production") globalThis.__prisma = prisma;

export default async function handler(_req, res) {
  try {
    const [entries, goals, journal, secrets, inspirations, auth] = await Promise.all([
      prisma.entry.findMany({ orderBy: { updatedAt: "desc" } }).catch(() => []),
      prisma.goal.findMany({ orderBy: { updatedAt: "desc" } }).catch(() => []),
      prisma.journalEntry.findMany({ orderBy: { updatedAt: "desc" } }).catch(() => []),
      prisma.secretVault.findMany({ orderBy: { updatedAt: "desc" } }).catch(() => []),
      prisma.inspiration.findMany({ orderBy: { updatedAt: "desc" } }).catch(() => []),
      prisma.vaultAuth.findUnique({ where: { id: 1 } }).catch(() => null),
    ]);
    res.status(200).json({
      entries,
      goals,
      journal,
      secrets,
      inspirations,
      auth: auth ? { salt: auth.salt, hash: auth.hash } : null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}
