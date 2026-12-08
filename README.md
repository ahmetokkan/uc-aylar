# Üç Aylar — Zinciri Kırma

Recep, Şaban ve Ramazan için günlük/haftalık ibadet takibi. Sunucu yok; tüm veriler telefonun kendisinde (localStorage) saklanır.

## iPhone ana ekrana ekleme
1. Sayfayı **Safari** ile aç.
2. Paylaş düğmesi → **Ana Ekrana Ekle**.
3. Uygulamayı artık ana ekrandaki ikondan aç (veriler o ikona ait olur).

## Tarihler
Kandil ve ay başlangıç tarihleri tahminidir. Düzeltmek için `app.js` dosyasının en üstündeki `CONFIG` bölümünü değiştir.

## Güncelleme yaparken
Dosyaları değiştirdikten sonra `sw.js` içindeki `CACHE` sürümünü artır (`ucaylar-v2` gibi), yoksa telefon eski sürümü göstermeye devam edebilir.
