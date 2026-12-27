import { randomInt } from "node:crypto";

const K = ["Minik protein barı","Zenci ERDEN","ÇAY","Sarı Faruk KÖSE","Melicardi KOCABAŞ","LORD Cihat Ümmet AKSOY"];
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(...komut) {
  const r = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(komut) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || r.status);
  return j.result;
}

function eslestir() {
  const a = K.map((_, i) => i);
  do {
    for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  } while (a.some((x, i) => x === i));
  return a;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ hata: "Geçersiz istek." });
  if (!URL_ || !TOKEN || !process.env.ADMIN_SIFRE) return res.status(500).json({ hata: "Sunucu ayarları eksik." });
  const { islem, i, cihaz, sifre, sifirla } = req.body || {};
  const red = (kod, hata) => res.status(kod).json({ hata });
  try {
    if (islem === "durum") {
      return res.json({ cekenler: (await redis("HKEYS", "cekilis:kim")).map(Number) });
    }
    if (islem === "cek") {
      if (!Number.isInteger(i) || !K[i] || typeof cihaz !== "string" || cihaz.length < 16 || cihaz.length > 64) return red(400, "Geçersiz istek.");
      await redis("SET", "cekilis:es", JSON.stringify(eslestir()), "NX");
      const es = JSON.parse(await redis("GET", "cekilis:es"));
      // Bir cihaz tek isim, bir isim tek cihaz
      await redis("HSETNX", "cekilis:cihaz", cihaz, i);
      if (Number(await redis("HGET", "cekilis:cihaz", cihaz)) !== i) return red(403, "Bu cihazda başka bir isimle çekiliş yapıldı.");
      await redis("HSETNX", "cekilis:kim", i, cihaz);
      if ((await redis("HGET", "cekilis:kim", i)) !== cihaz) {
        await redis("HDEL", "cekilis:cihaz", cihaz);
        return red(403, "Bu isim için çekiliş zaten yapıldı.");
      }
      return res.json({ alici: K[es[i]] });
    }
    if (islem === "admin") {
      const sayac = "cekilis:deneme:" + String(req.headers["x-forwarded-for"] || "yok").split(",")[0];
      const deneme = await redis("INCR", sayac);
      if (deneme === 1) await redis("EXPIRE", sayac, 900);
      if (deneme > 5) return red(429, "Çok fazla deneme. 15 dakika sonra tekrar deneyin.");
      if (sifre !== process.env.ADMIN_SIFRE) return red(401, "Şifre yanlış.");
      await redis("DEL", sayac);
      if (sifirla) await redis("DEL", "cekilis:es", "cekilis:kim", "cekilis:cihaz");
      const ham = await redis("GET", "cekilis:es");
      if (!ham) return res.json({ liste: ["Henüz çekiliş yapılmadı."] });
      const es = JSON.parse(ham);
      const bakan = await redis("HKEYS", "cekilis:kim");
      return res.json({ liste: K.map((ad, n) => `${ad}: ${K[es[n]]}${bakan.includes(String(n)) ? " (baktı)" : ""}`) });
    }
    return red(400, "Geçersiz istek.");
  } catch (e) {
    console.error(e);
    return red(500, "Sunucuya ulaşılamadı. Tekrar deneyin.");
  }
}
