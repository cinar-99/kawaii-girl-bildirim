import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hatirlatmalar, temizle, yerelZaman } from '../kurallar.mjs';

// 2026-12-15 Istanbul saati = UTC+3
const t = (saat) => new Date(`2026-12-15T${saat}:00+03:00`);
const temel = (ek = {}) => ({ tz: 'Europe/Istanbul', hat: { su: true, suBas: '09:00', suBit: '22:00', suAralik: 90, ilac: true, dongu: true, aksam: true, aksamSaat: '21:00', uyku: true },
  durum: { tarih: '2026-12-15', suMl: 500, suHedef: 2000, sonraki: '2026-12-17', pmsBas: '2026-12-12', reglde: false, ilaclar: [{ id: 'a', ad: 'Demir', saat: '09:00' }], ilacAlinan: [], stok: { takip: true, adet: 3, esik: 5, ihtiyac: 20 }, checkin: false, liste: ['Su hedefi','Günlük kayıt','Uyku kaydı','Ruh hali'], eksik: ['Su hedefi','Ruh hali'], uykuSaat: '22:30', petAd: 'Pamuk' }, ...ek });
const anahtarlar = (k, z) => hatirlatmalar(k, t(z)).liste.map(x => x.anahtar);

test('yerel zaman', () => { assert.deepEqual(yerelZaman(t('09:10'), 'Europe/Istanbul'), { tarih: '2026-12-15', dk: 550 }); });
test('09:10: su + ilaç', () => { assert.deepEqual(anahtarlar(temel(), '09:10'), ['su-2026-12-15-0', 'ilac-2026-12-15-a']); });
test('su dilimin ortasında gönderilmez', () => { assert.ok(!anahtarlar(temel(), '10:00').some(a => a.startsWith('su'))); });
test('su hedefe ulaşınca durur', () => { const k = temel(); k.durum.suMl = 2000; assert.ok(!anahtarlar(k, '09:10').some(a => a.startsWith('su'))); });
test('ilaç alındıysa yok', () => { const k = temel(); k.durum.ilacAlinan = ['a']; assert.ok(!anahtarlar(k, '09:10').some(a => a.startsWith('ilac'))); });
test('10:05: regl 2 gün kaldı + stok', () => { const a = anahtarlar(temel(), '10:05'); assert.ok(a.includes('dongu-2026-12-15')); assert.ok(a.includes('stok-2026-12-15')); });
test('uyku', () => { assert.ok(anahtarlar(temel(), '22:35').includes('uyku-2026-12-15')); });
const kontrol = (k, z) => hatirlatmalar(k, t(z)).liste.filter(x => /^(kontrol|tamam)/.test(x.anahtar));
test('kontrol 16, 19, 21de gelir, 17de gelmez', () => { for (const z of ['16:05', '19:10', '21:20']) assert.equal(kontrol(temel(), z).length, 1, z); assert.equal(kontrol(temel(), '17:30').length, 0); });
test('kontrol eksikleri sayar', () => { assert.match(kontrol(temel(), '16:05')[0].body, /Su hedefi, Ruh hali/); });
test('00:00 dünü kontrol eder', () => { const k = temel(); k.durum.tarih = '2026-12-14'; const l = hatirlatmalar(k, new Date('2026-12-15T00:10:00+03:00')).liste; assert.equal(l.length, 1); assert.equal(l[0].anahtar, 'kontrol-2026-12-15-00:00'); assert.match(l[0].body, /^Dün işaretlenmedi: Su hedefi, Ruh hali/); });
test('her şey tamamsa tebrik günde bir kez', () => { const k = temel(); k.durum.eksik = []; assert.equal(kontrol(k, '16:05')[0].anahtar, 'tamam-2026-12-15'); k.gonderilen = { 'tamam-2026-12-15': 1 }; assert.equal(kontrol(k, '19:05').length, 0); });
test('uygulama bugün açılmadıysa bütün liste eksik', () => { const k = temel(); k.durum.tarih = '2026-12-14'; assert.match(kontrol(k, '21:05')[0].body, /Su hedefi, Günlük kayıt, Uyku kaydı, Ruh hali/); });
test('saatler değiştirilebilir', () => { const k = temel(); k.hat.kontrol = ['12:00']; assert.equal(kontrol(k, '12:05').length, 1); assert.equal(kontrol(k, '16:05').length, 0); });
test('dünkü durum: su sıfırdan sayılır', () => { const k = temel(); k.durum.tarih = '2026-12-14'; k.durum.suMl = 3000; assert.ok(anahtarlar(k, '09:10').includes('su-2026-12-15-0')); });
test('gönderilen tekrar gönderilmez', () => { const k = temel({ gonderilen: { 'ilac-2026-12-15-a': 1 } }); assert.ok(!anahtarlar(k, '09:20').includes('ilac-2026-12-15-a')); });
test('kapalı hatırlatma gönderilmez', () => { const k = temel(); k.hat.ilac = false; k.hat.su = false; assert.deepEqual(anahtarlar(k, '09:10'), []); });
test('gece yarısı hiçbir şey', () => { assert.deepEqual(anahtarlar(temel(), '03:00'), []); });
test('temizle eski anahtarları atar', () => { assert.deepEqual(Object.keys(temizle({ 'su-2026-12-15-0': 1, 'su-2026-12-14-3': 1, 'su-2026-12-10-1': 1 }, '2026-12-15')), ['su-2026-12-15-0', 'su-2026-12-14-3']); });
