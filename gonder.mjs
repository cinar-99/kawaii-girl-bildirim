import admin from 'firebase-admin';
import { hatirlatmalar, temizle } from './kurallar.mjs';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.error('FIREBASE_SA gizli anahtarı eksik'); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore(), fcm = admin.messaging();
const GECERSIZ = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument']);

const snap = await db.collection('users').where('bildirimAktif', '==', true).get();
let toplam = 0;
for (const belge of snap.docs) {
  const k = belge.data();
  const tokens = (k.tokens || []).filter(Boolean);
  if (!tokens.length) continue;
  const { tarih, liste } = hatirlatmalar(k);
  const gon = temizle(k.gonderilen, tarih);
  const sil = new Set();
  for (const h of liste) {
    const r = await fcm.sendEachForMulticast({
      tokens,
      webpush: {
        notification: { title: h.title, body: h.body, icon: '/icon-192.png', badge: '/icon-192.png', tag: h.anahtar.replace(/-\d+$/, ''), ...(h.actions ? { actions: h.actions } : {}) },
        fcmOptions: { link: h.link }
      }
    });
    r.responses.forEach((x, i) => { if (!x.success && GECERSIZ.has(x.error?.code)) sil.add(tokens[i]); });
    gon[h.anahtar] = Date.now(); toplam += r.successCount;
    console.log(belge.id.slice(0, 6), h.anahtar, `${r.successCount}/${tokens.length}`);
  }
  const g = { gonderilen: gon };
  if (sil.size) g.tokens = tokens.filter(t => !sil.has(t));
  if (liste.length || sil.size || Object.keys(gon).length !== Object.keys(k.gonderilen || {}).length) await belge.ref.update(g);
}
console.log(`Bitti. ${snap.size} kullanıcı, ${toplam} bildirim.`);
process.exit(0);
