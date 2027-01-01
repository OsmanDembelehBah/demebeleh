import fs from "fs";

let code = fs.readFileSync("index.js", "utf8");

// Make POST /api/entries also mirror into the dedicated Neon tables
if (!code.includes("prisma.goal.upsert")) {
  code = code.replace(
    "res.json(saved);",
    `if (item.type === "goal" || item.type === "2027 Goal") {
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
    res.json(saved);`
  );
}

// Make DELETE /api/entries/:id also remove from the dedicated tables
if (!code.includes("prisma.goal.deleteMany")) {
  code = code.replace(
    'await prisma.entry.deleteMany({ where: { id: String(id) } });',
    `const sid = String(id);
    await Promise.all([
      prisma.entry.deleteMany({ where: { id: sid } }),
      prisma.goal.deleteMany({ where: { id: sid } }),
      prisma.journalEntry.deleteMany({ where: { id: sid } }),
      prisma.secretVault.deleteMany({ where: { id: sid } }),
      prisma.inspiration.deleteMany({ where: { id: sid } }),
    ]);`
  );
}

fs.writeFileSync("index.js", code);
