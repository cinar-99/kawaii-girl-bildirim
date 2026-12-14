// Hangi hatırlatmanın şimdi gönderileceğine karar veren saf fonksiyonlar (test edilebilir).
export const PENCERE = 45; // dk: cron gecikmelerine tolerans

export function yerelZaman(simdi, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(simdi).map(x => [x.type, x.value]));
  return { tarih: `${p.year}-${p.month}-${p.day}`, dk: (+p.hour) * 60 + (+p.minute) };
}
const dk = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const gunFark = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const pencerede = (simdi, hedef) => simdi >= hedef && simdi < hedef + PENCERE;

// k: users/{uid} belgesi. gonderilen: {anahtar: ms}
export function hatirlatmalar(k, simdiTarih = new Date()) {
  const H = k.hat || {}, d = k.durum || {}, gon = k.gonderilen || {};
  const { tarih, dk: an } = yerelZaman(simdiTarih, k.tz);
  const bugunMu = d.tarih === tarih; // kayıt bugüne mi ait
  const suMl = bugunMu ? (d.suMl || 0) : 0;
  const alinan = bugunMu ? (d.ilacAlinan || []) : [];
  const checkin = bugunMu ? !!d.checkin : false;
  const out = [];
  const ekle = (anahtar, title, body, link = '/', actions) => { if (!gon[anahtar]) out.push({ anahtar, title, body, link, ...(actions ? { actions } : {}) }); };

  // Su: aralıklı, hedefe ulaşınca durur
  if (H.su && (d.suHedef || 0) > 0 && suMl < d.suHedef) {
    const bas = dk(H.suBas || '09:00'), bit = dk(H.suBit || '22:00'), ara = Math.max(30, +H.suAralik || 90);
    if (an >= bas && an <= bit) {
      const dilim = Math.floor((an - bas) / ara);
      if (an - (bas + dilim * ara) < PENCERE)
        { const b = +d.bardak > 0 && +d.bardak <= 2000 ? +d.bardak : 250; ekle(`su-${tarih}-${dilim}`, 'Su vakti 💧', `Bugün ${suMl} / ${d.suHedef} ml içtin. Bir bardak içelim mi?`, '/#su', [{ action: `su-${b}`, title: `+${b} ml içtim` }]); }
    }
  }
  // İlaç / vitamin
  if (H.ilac) for (const x of d.ilaclar || []) {
    if (x.saat && !alinan.includes(x.id) && pencerede(an, dk(x.saat)))
      ekle(`ilac-${tarih}-${x.id}`, 'İlaç saati 💊', `${x.ad} zamanı geldi.`, '/#ilac');
  }
  // Döngü + stok: sabah 10:00
  if (H.dongu && pencerede(an, 600)) {
    if (d.sonraki) {
      const f = gunFark(tarih, d.sonraki);
      if (f === 2) ekle(`dongu-${tarih}`, 'Regl yaklaşıyor 🌸', 'Tahmine göre reglin 2 gün içinde başlayabilir. Çantana ped koymayı unutma.', '/#takvim');
      else if (f === 0 && !d.reglde) ekle(`dongu-${tarih}`, 'Regl bugün bekleniyor 🌸', 'Başladıysa uygulamaya işaretlemeyi unutma.', '/#bugun');
      else if (f === -3 && !d.reglde) ekle(`dongu-${tarih}`, 'Regl gecikti mi? 🤍', 'Tahminden 3 gün geçti. Başladıysa işaretle, tahminler güncellensin.', '/#bugun');
    }
    if (d.pmsBas && d.pmsBas === tarih) ekle(`pms-${tarih}`, 'PMS dönemi başlıyor 🍫', 'Önümüzdeki günlerde kendine nazik ol, bol su iç.', '/#bugun');
    const s = d.stok || {};
    if (s.takip && s.adet <= Math.max(s.esik || 0, 0)) ekle(`stok-${tarih}`, 'Stok azaldı 🛍️', `Elinde ${s.adet} tane kaldı. Bir sonraki regl için ${s.ihtiyac || ''} tane gerekebilir.`, '/#stok');
  }
  // Akşam check-in
  // Günlük kontrol: varsayılan 16:00, 19:00, 21:00, 00:00. İşaretlenmeyenleri sayar.
  // 00:00 gibi gece yarısından sonraki ilk saatler biten günü (dünü) kontrol eder.
  if (H.aksam) {
    const saatler = Array.isArray(H.kontrol) && H.kontrol.length ? H.kontrol : ['16:00', '19:00', '21:00', '00:00'];
    const dun = new Date(Date.parse(tarih) - 864e5).toISOString().slice(0, 10);
    for (const sa of saatler) {
      const hedef = dk(sa);
      if (!pencerede(an, hedef)) continue;
      const geceYarisi = hedef < 180; // 00:00-02:59 → dünün kontrolü
      const gun = geceYarisi ? dun : tarih;
      const kayitVar = d.tarih === gun;
      const tum = d.liste && d.liste.length ? d.liste : ['Su hedefi', 'Günlük kayıt', 'Uyku kaydı', 'Ruh hali'];
      const eksik = kayitVar ? (d.eksik || []) : tum;
      const anahtar = `kontrol-${tarih}-${sa}`;
      if (eksik.length) {
        const baslik = geceYarisi ? 'Gün bitti, eksikler kaldı 🌙' : 'Bugünü işaretleyelim ✨';
        ekle(anahtar, baslik, `${geceYarisi ? 'Dün' : 'Henüz'} işaretlenmedi: ${eksik.join(', ')}.`, '/#bugun');
      } else if (!Object.keys(gon).some(k => k.startsWith(`tamam-${gun}`))) {
        ekle(`tamam-${gun}`, 'Bugün her şey tamam 🎉', `Bütün kayıtlarını işaretledin. ${d.petAd || 'Minik dostun'} çok mutlu!`, '/#pet');
      }
    }
  }
  // Kişisel döngü uyarısı: sabah 09:00
  if (H.dongu && d.ipucu && d.ipucu.tarih === tarih && d.ipucu.metin && pencerede(an, 540))
    ekle(`ipucu-${tarih}`, 'Sana özel hatırlatma 🌸', d.ipucu.metin, '/#bugun');
  // Haftalık özet: pazar 20:00
  if (H.hafta !== false && d.hafta && new Date(Date.parse(tarih)).getUTCDay() === 0 && pencerede(an, 1200)) {
    const w = d.hafta, eski = gunFark(w.bitis || tarih, tarih) > 1;
    const p = [];
    if (!eski) {
      p.push(`Su hedefi: ${w.suGun}/7 gün`);
      if (w.uykuOrt) p.push(`ortalama uyku ${Math.floor(w.uykuOrt / 60)} sa ${String(w.uykuOrt % 60).padStart(2, '0')} dk`);
      if (w.ruhAd) p.push(`ruh hali çoğunlukla "${w.ruhAd.toLocaleLowerCase('tr-TR')}"`);
      if (w.alYuzde != null) p.push(`alışkanlıklar %${w.alYuzde}`);
      if (w.odakDk) p.push(`${w.odakDk} dk odak`);
    }
    ekle(`hafta-${tarih}`, 'Haftanın özeti ✨', eski ? 'Bu hafta pek kayıt yok. Yeni haftaya küçük bir adımla başlayalım mı?' : p.join(' · ') + '.', '/#analiz');
  }
  // Uyku
  if (H.uyku && d.uykuSaat && pencerede(an, dk(d.uykuSaat)))
    ekle(`uyku-${tarih}`, 'Yatma vakti yaklaşıyor 😴', `${d.petAd || 'Minik dostun'} uykulu. 30 dakika içinde ekranı bırakalım mı?`, '/#uyku');
  return { tarih, liste: out };
}

// Eski anahtarları at (sadece bugün ve dünkü kalsın)
export function temizle(gon, tarih) {
  const dun = new Date(Date.parse(tarih) - 864e5).toISOString().slice(0, 10);
  return Object.fromEntries(Object.entries(gon || {}).filter(([k]) => k.includes(tarih) || k.includes(dun)));
}
