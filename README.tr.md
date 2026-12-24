# Quiz Night

**Arkadaşların için canlı quiz gecesi. Geceyi sen yönetirsin; herkes aynı anda, kendi ekranından cevaplar.**

[Tarayıcıda bir tur dene](https://ardattoprak.github.io/quiz-night/) · [Kendine kur](#kurulum) · [English](README.md)

![Sunucu ekranı: soru, canlı oylar ve sıralama](docs/img/tr/host-question.webp)

- **Metin, görsel ve video.** YouTube linkini yapıştır, sorulacak anı izlerken seç. Klip bütün ekranlarda aynı anda başlar, bitince şıklar açılır.
- **Hızlı ve doğru olan kazanır.** Doğru cevap, hızına göre 500 ile 1.000 puan arası getirir.
- **Kanıt sahnesi.** Cevaptan sonra tartışmayı bitiren sahneyi oynat.
- **Tek tek ya da takımla.** Takım, üyelerinin ortalamasını alır; kalabalık takımın avantajı olmaz.
- **Eller serbest.** Otomatik mod geceyi kendi ilerletir; yanlış düğmeye basarsan bir adım geri dönersin.
- **Oyuncuya hesap gerekmez.** Altı haneli PIN'i yazar, ad ve avatar seçer (ya da fotoğraf ekler).
- **Türkçe ve İngilizce**, açık ve koyu tema, telefon ve bilgisayar.

Bu bir hobi projesi. Ortak bir sunucu ya da ortak bir oyun yok: kendi kopyanı kendi ücretsiz hesaplarına kurarsın, soruların ve oyuncuların da orada kalır.

## Önce bilgisayarında dene

[Node.js](https://nodejs.org) 20.9 ya da daha yenisi yeterli. Hesap açman gerekmez.

```bash
git clone https://github.com/ardattoprak/quiz-night.git
cd quiz-night
npm install
npm run demo
```

Adres ve sunucu girişi terminalde yazar. Oyuncu sayfasını birkaç sekmede daha açıp kendine karşı oyna. Hiçbir şey saklanmaz; durdurunca hepsi silinir.

## Kurulum

Ücretsiz birer [GitHub](https://github.com), [Supabase](https://supabase.com) (veritabanı) ve [Vercel](https://vercel.com) (site) hesabı gerekir.

**1. Supabase projesi aç.** Adı fark etmez; bölge olarak arkadaşlarına en yakın olanı seç. Veritabanı şifresi için *Generate a password*'e bas; oyun bu şifreyi hiç kullanmaz. Diğer ayarlar olduğu gibi kalabilir.

**2. Kendini sunucu olarak ekle.** [Authentication → Users](https://supabase.com/dashboard/project/_/auth/users) → *Add user* → *Create new user*. Oyuna bu e-posta ve şifreyle gireceksin. Bunu 4. adımdan önce yap: kurulum, bulduğu tek hesabı sunucu yapar.

**3. Oyunculara kapıyı aç.** [Authentication → Sign In / Providers](https://supabase.com/dashboard/project/_/auth/providers) → *Allow anonymous sign-ins* seçeneğini aç → *Save changes*. Yanında çıkan turuncu uyarı normaldir; oyuncuların neyi görebileceğini sonraki adımdaki dosya sınırlar.

**4. Veritabanını kur.** [`supabase/setup.sql`](supabase/setup.sql) dosyasının tamamını kopyala, [SQL Editor](https://supabase.com/dashboard/project/_/sql/new)'a yapıştır, *Run*'a bas. Supabase onay isterse kabul et. Sonuçta `Ready. Host: e-postan` yazmalı. *there is no host yet* yazıyorsa 2. adımı yap, sonra yeni bir sorguda `select private.add_host('e-postan');` çalıştır.

**5. Siteyi yayınla.**

[![Vercel ile yayınla](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fardattoprak%2Fquiz-night&project-name=quiz-night&repository-name=quiz-night&env=NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY&envDescription=From%20the%20Connect%20window%20of%20your%20Supabase%20project&envLink=https%3A%2F%2Fgithub.com%2Fardattoprak%2Fquiz-night%23put-it-online)

Açılan sayfada *GitHub*'ı seç. Vercel'i ilk kez bağlıyorsan *Select Git Scope* → *Add GitHub Scope* ile izin ver. *Create*'e basınca Vercel bu deponun sana ait gizli bir kopyasını çıkarır ve iki değer sorar. İkisi de Supabase projendeki [*Connect*](https://supabase.com/dashboard/project/_?showConnect=true) penceresinde, `.env.local` başlığının altında aynı adlarla yazar. Yapıştır ve *Deploy*'a bas:

| Ad | Neye benzer |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://abcdefgh.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |

> Buraya asla *secret* anahtarı yazma. Uygulamanın ona ihtiyacı yok; yazarsan ziyaretçiler okuyabilir.

**6. Kontrol et ve oyna.** Yeni adresinde `/setup` sayfasını aç. Bütün bunları canlı kontrol eder, eksik kalanı söyler. Dört yeşil tik gördüysen `/admin`'den gir, örnek quiz'i ekle ve oyunu aç.

## Oyun gecesi

1. Oyunu aç. Bir PIN ve bir karekod çıkar; birini arkadaşlarına gönder.
2. Herkes kendi telefonundan ya da bilgisayarından katılır. Yanında bir görüntülü görüşme, işin yarı keyfi.
3. *Oyunu başlat*'a bas. Sonrası tek büyük düğme; istersen otomatik modu aç, *Oyuncu ekranını yeni sekmede aç* ile sen de katıl. Oyunu ilerleten sunucu sekmesi olduğu için o açık kalsın.

## Bilmende fayda var

- **Proje uykuya geçtiyse.** Supabase, ücretsiz projeleri yaklaşık bir hafta kullanılmayınca durdurur ve önce e-posta atar. Projeyi panelde açıp *Restore*'a bas.
- **Herkes aynı Wi-Fi'daysa.** Supabase, aynı adresten saatte 30 yeni oyuncuya izin verir. Aynı odada daha kalabalıksanız *Authentication → Rate Limits* altından yükselt.
- **Sekmeyi kapatma.** Sayfayı yenileyen kaldığı yerden devam eder; sekmeyi kapatıp yeniden açan, oyuna yeni bir oyuncu olarak girer.
- **İkinci bir sunucu.** Kullanıcıyı 2. adımdaki gibi ekle, sonra SQL Editor'da `select private.add_host('arkadas@example.com');` çalıştır.
- **Quiz'lerin dosya olarak.** Her quiz'i JSON olarak indirip başka yere aktarabilirsin. Biçimi [`public/samples/quiz.tr.json`](public/samples/quiz.tr.json) gösterir.
- **Eklediğin görsel, müzik ve klipler** senin sorumluluğunda: kullanma hakkın olanları ekle. Yüklediğin bir dosyayı, rastgele üretilen adresini bilen herkes açabilir.

## Nasıl çalışıyor?

| | |
| --- | --- |
| **Uygulama** | Next.js 16, React 19, Tailwind CSS 4, TypeScript |
| **Veri, giriş, canlı güncelleme** | Supabase: Postgres, Auth, Realtime, Storage |
| **Oyunun kuralları** | Tek dosyada Postgres fonksiyonları: [`supabase/setup.sql`](supabase/setup.sql) |

- **Tek saat.** Her cihaz, veritabanı saatiyle arasındaki farkı ölçer; soru, klip ve geri sayım birlikte başlar. Puan, oyuncunun değil veritabanının saatine göre hesaplanır.
- **Kopya çekilecek bir şey yok.** Sunucu açıklamadan önce doğru cevap oyuncunun tarayıcısına hiç gitmez. Kimin neyi okuyabileceğine satır düzeyinde güvenlik karar verir; testler bunu kırmayı dener.
- **Kaldığı yerden devam eder.** Bağlantı kopsa, sayfa yenilense, telefon kilitlense bile oyuncu doğru soruya, doğru puanla döner.

## Geliştirme

```bash
npm run demo       # geçici, yerel bir veritabanıyla oyun
npm run dev        # kendi Supabase projenle oyun (.env.example dosyasını .env.local olarak kopyala)
npm test           # kurallar, izinler ve çeviriler; bellekte gerçek bir Postgres üzerinde
npm run test:e2e   # Chrome'da baştan sona bir oyun: bir sunucu, üç oyuncu
```

Koddaki bütün cümleler İngilizce yazılır; Türkçeleri [`src/core/tr.ts`](src/core/tr.ts) dosyasındadır. Avatarları, çıkartmaları ve müziği [`scripts/`](scripts) içindeki betikler üretir.

## Lisans

[MIT](LICENSE). Kullan, değiştir, paylaş.

Örnek quiz, YouTube'dan *Big Buck Bunny* filminin birkaç saniyesini oynatır: © Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
