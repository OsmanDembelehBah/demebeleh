import { PrismaClient } from "@prisma/client";
const prisma = globalThis.__prisma || new PrismaClient();
if (!globalThis.__prisma) globalThis.__prisma = prisma;

export default async function handler(req, res) {
  if (req.method === "GET") {
    const auth = await prisma.vaultAuth.findUnique({ where: { id: 1 } });
    return res.status(200).json(auth ? { salt: auth.salt, hash: auth.hash } : null);
  }
  if (req.method === "PUT") {
    const { salt, hash } = req.body || {};
    if (!salt || !hash) return res.status(400).json({ error: "Missing salt or hash" });
    const auth = await prisma.vaultAuth.upsert({
      where: { id: 1 },
      update: { salt, hash },
      create: { id: 1, salt, hash },
    });
    return res.status(200).json({ salt: auth.salt, hash: auth.hash });
  }
  return res.status(405).json({ error: "Method not allowed" });
}
