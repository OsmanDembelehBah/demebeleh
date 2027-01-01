import fs from "fs";

let code = fs.readFileSync("index.js", "utf8");

// Ensure /api/auth reads/writes id=1 consistently and returns 404/null cleanly
if (!code.includes('app.post("/api/auth"')) {
  code = code.replace(
    'app.put("/api/auth"',
    `app.post("/api/auth", async (req, res) => {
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

app.put("/api/auth"`
  );
}

fs.writeFileSync("index.js", code);
