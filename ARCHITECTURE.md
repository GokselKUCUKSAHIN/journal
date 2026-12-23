# Sesli Günlük — Web Mimarisi

Tarih: 23 Aralık 2026  
Hedef makine: Apple M1, 16 GB, macOS Sequoia 15.8.3, Chrome 159  
Kapsam: tamamen tarayıcıda çalışan sesli günlük. Ses, ham transkript ve journal bu cihazda kalır.

## Karar

Ana mimari tamamen tarayıcı içidir. İki faz vardır.

### Faz 1 — şimdiki kapsam

Tamamen statik, backend’siz uygulama:

- Arayüz: React + Vite + TypeScript
- Kayıt: `MediaRecorder`
- Saklanan ses: WebM/Opus (`.webm`)
- Konuşmadan metne: Transformers.js ile Whisper. Chrome’da WebGPU, yoksa WebAssembly
- Journal: tarayıcıda, ham metinden ayrı üretilir
- Ses dosyaları: IndexedDB
- SQLite (`sql.js`): metadata, ham transkripsiyon, journal ve `audio_path`
- Görünüm: takvim, gün listesi, dışa aktarma
- Tasarım: sade, minimal, performans öncelikli, telefon ve masaüstünde tek arayüz

İlk sürümün hedef tarayıcısı Chrome’dur. Safari desteği şimdilik öncelik değildir.

Sesler uygulamada tekrar dinlenmez. Kayıt, journal’ın kaynağı olarak saklanır.

### Faz 2 — deferred

Cihazlar arası senkronizasyon ve kayıtların tek yerde toplanması **ertelenmiştir**. Bu fazda backend yazılmaz, API tasarlanmaz, senkron kodu eklenmez. Ayrıntı aşağıdaki deferred bölümündedir.

Yerel `whisper.cpp` sunucusu da ertelenmiştir.

## Deferred: Faz 2 senkronizasyon

İleride bir backend eklenebilir. Amaç, telefon ve masaüstündeki kayıtları tek yerde toplamak ve cihazlar arasında senkron tutmaktır.

Bu not yalnızca kapsamı işaretler. Faz 1’de:

- backend kurulmaz
- hesap / oturum eklenmez
- kayıtlar sunucuya yüklenmez
- senkron protokolü yazılmaz

Faz 1 kayıtları kullanıcının tarayıcısında kalır. Dışa aktarma, paylaşımın yoludur.

## Deferred: yerel whisper.cpp sunucusu

Bu yol M1’de Metal ile daha hızlıdır. Karşılığında yerel kurulum ve ayrı bir süreç gerekir. Faz 1 statik web uygulaması olarak kalır; çıkarım tarayıcıda yapılır.

## Whisper motoru

Transformers.js birincil motordur.

- Chrome’da WebGPU varsa GPU kullanılır
- WebGPU yoksa aynı kütüphane WebAssembly’ye düşer
- Varsayılan model: çok dilli `onnx-community/whisper-small`
- WebGPU: `fp16`; WebAssembly yedek: `q8`
- Daha büyük `medium` / `large-v3-turbo` tarayıcı indirmesi ve WASM yedek için ağır kalır
- Dil: Türkçe (`language: "turkish"`)

`whisper.cpp` WASM portu tarayıcı içi yedek motordur.

Yayımlanmış ölçümler (M1 Pro, Chrome 157, 34,36 sn ses; EarScribe, 17 Kasım 2026):

| Model | WASM q8 | WebGPU fp32 |
| --- | --- | --- |
| base | 8,1 sn | 3,3 sn |
| small | 28,1 sn | 6,0 sn |

Varsayılan artık `small`. WebGPU yolu `fp16` kullanır; WASM yedek `q8` kalır.

## Akış

1. Kullanıcı mikrofon izni verir (`getUserMedia`). Sayfa `localhost` veya HTTPS olmalıdır.
2. `MediaRecorder` konuşmayı `audio/webm;codecs=opus` ile kaydeder.
3. Kayıt için bir `id` üretilir. Ses dosyası yerel depoya `audio/{id}.webm` yoluyla yazılır.
4. Tarayıcı kayıt blob’unu `decodeAudioData` ile 16 kHz mono PCM’e çevirir. Bu PCM yalnızca Whisper içindir; ayrıca WAV olarak saklanmaz.
5. Transformers.js ham metni üretir. Bu metin olduğu gibi saklanır: kısaltma, özet, yazım düzeltmesi yok.
6. Ayrı bir journal üretici, ham metinden kronolojik adımlar çıkarır. Ham kayıt değişmez.
7. `sql.js` satırına metadata, ham metin, journal ve `audio_path` yazılır.
8. Takvim, SQLite’tan güne göre journal’ları okur.

## Journal biçimi

Ham metin ayrı kalır. Journal, paylaşılabilir Markdown olur:

```markdown
# 23 Aralık 2026 — 18:47

1. Önce ...
2. Sonra ...
3. Ardından ...
```

Kurallar:

- Sıra, konuşma sırasıdır. Whisper zaman damgası varsa o kullanılır.
- Her adım bir olay veya konu tutar.
- Ham transkript journal için yeniden yazılabilir; ham metin olduğu gibi durur.
- Uydurma olay eklenmez.

Üretim tarayıcıda, modelsiz bir düzenleyici ile yapılır.

## Ses formatı

Saklanan dosya M4A değildir. İlk sürüm **WebM/Opus** kullanır.

### Chrome MediaRecorder desteği

Bu M1’deki Chrome 159 üzerinde `MediaRecorder.isTypeSupported` sonucu:

| MIME | Destek |
| --- | --- |
| `audio/webm` | evet |
| `audio/webm;codecs=opus` | evet |
| `audio/webm;codecs=pcm` | evet |
| `audio/mp4` | evet |
| `audio/mp4;codecs=mp4a.40.2` (AAC, M4A) | evet |
| `audio/mp4;codecs=opus` | evet |
| `audio/ogg;codecs=opus` | hayır |
| `audio/wav` | hayır |
| `audio/mpeg` | hayır |

Chrome 126’dan beri MP4 kaydı vardır. MIME verilmezse Chrome yine WebM/Opus seçer. WAV ve MP3 MediaRecorder ile yazılmaz.

Kayıt ayarı:

```js
new MediaRecorder(stream, {
  mimeType: "audio/webm;codecs=opus",
  audioBitsPerSecond: 48000,
});
```

### Whisper girdisi

Tarayıcıdaki Whisper sıkıştırılmış dosyayı doğrudan modele vermez. Hem Transformers.js hem `whisper.cpp` WASM, tarayıcının çözebildiği kabı `decodeAudioData` ile açar ve 16 kHz mono `Float32Array` ister.

- WebM/Opus: Chrome çözer
- M4A/AAC: Chrome çözer
- WAV dosyası olarak saklamak gerekmez
- Native `whisper-cli` 16-bit WAV ister; bu yol tarayıcı uygulamasında kullanılmaz

Yani WebM de M4A da Whisper’a gider. Fark, saklama ve paylaşım tarafındadır.

### M4A/AAC ve WebM/Opus

| Konu | WebM/Opus | M4A/AAC |
| --- | --- | --- |
| Konuşma kalitesi | Düşük bit hızında daha temiz | Aynı kalite için genelde daha yüksek bit hızı gerekir |
| Boyut | 32–48 kbps konuşma için yeter | Benzer kalite için çoğu zaman 64 kbps civarı |
| Chrome kaydı | Varsayılan ve olgun | Chrome 126+ ile mümkün |
| macOS / iPhone’da açma | QuickTime her zaman açmaz | Daha yaygın açılır |
| Whisper | Tarayıcıda çözülür | Tarayıcıda çözülür |

Yaklaşık konuşma boyutları: Opus 32 kbps mono ~0,24 MB/dk; AAC 64 kbps mono ~0,48 MB/dk; 16 kHz 16-bit WAV ~1,9 MB/dk.

### Öneri ve dönüşüm hattı

1. Kaydet: `audio/webm;codecs=opus`, 48 kbps, dosya `audio/{id}.webm`
2. Yerel depoya bu WebM yazılır; SQLite `audio_path` ve `audio_mime` tutar
3. Whisper için aynı blob tarayıcıda 16 kHz mono PCM’e çevrilir
4. PCM bellekte kalır; WAV arşivi tutulmaz
5. Dışa aktarmada ZIP içine `.webm` konur

M4A, Chrome’da kaydedilebilir bir seçenektir. İlk sürümde varsayılan değildir. İleride dosyanın QuickTime veya iPhone’da doğrudan açılması istenirse dışa aktarma sırasında M4A üretilebilir.

## Saklama

İki ayrı yer vardır.

| Depo | Ne tutar |
| --- | --- |
| Yerel dosya deposu | ses dosyasının kendisi |
| `sql.js` SQLite | metadata, ham transkript, journal, `audio_path` |

SQLite içinde ses blob’u yoktur. Journal ile kaynak ses arasındaki bağ yoldur.

### Ses dosyaları

Sesler yerel dosya deposunda tutulur. Yol biçimi:

```text
audio/{id}.webm
```

`localStorage` API yaklaşık 5 MiB metin tutar. Ses dosyası bu API’ye yazılmaz. Faz 1 deposu IndexedDB’dir: anahtar `audio_path`, değer ses dosyasıdır. Anlık indirme ayrıca durur.

### SQLite: sql.js

`sql.js`, SQLite’ın WASM derlemesidir ve Chrome’da çalışır. Yalnızca metin, metadata ve yol tuttuğu için veritabanı küçük kalır. Takvim sorguları yeterince hızlıdır.

`sql.js` bellekte çalışır. Kalıcılık için `db.export()` ile SQLite dosyası yazılır. Bu kopya da yerel depoda `journal.sqlite` olarak durur; sayfa açılınca yeniden yüklenir.

`localStorage` yalnızca küçük ayarları tutar: model, dil, son açık takvim ayı.

### Yol ilişkisi

```text
SQLite entries.audio_path  =  "audio/2026-12-23T18-47-12Z_a1b2.webm"
Yerel depo anahtarı        =  "audio/2026-12-23T18-47-12Z_a1b2.webm"
```

Bir journal satırı okununca kaynak ses, `audio_path` ile bulunur. Dışa aktarmada ZIP, aynı yolu kullanarak ses dosyasını ekler.

## Şema

```sql
CREATE TABLE entries (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  date TEXT NOT NULL,              -- YYYY-MM-DD
  duration_ms INTEGER NOT NULL,
  audio_path TEXT NOT NULL,        -- örn. audio/{id}.webm
  audio_mime TEXT NOT NULL,        -- audio/webm;codecs=opus
  raw_transcript TEXT NOT NULL,    -- Whisper çıktısı, olduğu gibi
  journal_markdown TEXT NOT NULL,
  model TEXT NOT NULL,
  language TEXT NOT NULL
);

CREATE INDEX idx_entries_date_created
  ON entries (date, created_at);
```

Takvim sorguları:

```sql
SELECT date, COUNT(*) AS n
FROM entries
WHERE date BETWEEN ? AND ?
GROUP BY date;

SELECT id, created_at, journal_markdown, raw_transcript, audio_path
FROM entries
WHERE date = ?
ORDER BY created_at;
```

## Takvim

- Ay görünümü
- Her günün altında o güne ait kayıt sayısı
- Güne tıklanınca o günün bütün journal’ları tek ekranda, saat sırasıyla açılır
- Aynı ekrandan ham transkript de açılabilir
- Varsayılan görünüm journal’dır

## Dışa aktarma

- Tek journal: `.md`
- Tek kayıt paketi: ZIP içinde ses + `transcript.txt` + `journal.md`
- Bir gün: o günün journal’ları tek Markdown veya ZIP
- Tüm arşiv: ZIP + `manifest.json`

ZIP üretilirken ses, SQLite’taki `audio_path` ile yerel depodan okunur. Markdown herhangi bir metin düzenleyicide açılır.

## Arayüz

Frontend **React + Vite + TypeScript** olarak kesinleşmiştir. Next.js ve Vue elenmiştir.

Uygulama tamamen tarayıcıda çalışır. Sayfalar kayıt, takvim, gün ve detaydır. Sunucu render’ı, API route ve oturum yoktur.

### Tasarım

Arayüz sade ve minimaldir. Performans önceliklidir.

- Tek sütun düzen; gereksiz animasyon, gölge ve süs yok
- Sistem yazı tipi, yüksek kontrast, büyük dokunma alanları
- Kayıt düğmesi her zaman görünür
- Whisper yükleme ve çözüm durumu kısa metinle gösterilir
- Ağır UI kütüphanesi eklenmez

### Responsive

Telefon ve masaüstü aynı arayüzü kullanır.

- Dar ekranda takvim, gün listesi ve kayıt alt alta akar
- Geniş ekranda takvim ile gün listesi yan yana durabilir
- Dokunmatik hedefler en az 44 px olur
- Mikrofon izni ve kayıt akışı telefonda da aynıdır

### GitHub Pages ve Cloudflare Pages

Vite `dist/` üretir.

- Cloudflare Pages kök dizinde yayınlar; `base: '/'` yeter
- GitHub Pages proje sitesi `https://<user>.github.io/<repo>/` altındadır; Vite `base: '/<repo>/'` ister
- SPA yolu için GitHub Pages’te `404.html` kopyası veya hash routing gerekir
- Cloudflare Pages SPA için `/* /index.html 200` yönlendirmesi yeter

Hash routing (`#/takvim/2026-12-23`) GitHub Pages’te 404 ayarı istemez. Faz 1 için sade yoldur.

## Dağıtım

Uygulama statik dosyalardan oluşur. Sunucu tarafı çıkarım yoktur. Mikrofon için HTTPS gerekir; `localhost` ve GitHub Pages HTTPS bunu karşılar.

### GitHub Pages

GitHub Pages bu uygulamayı çalıştırabilir. Kritik nokta başlıklardır.

- GitHub Pages HTTPS sunar.
- Özel HTTP başlığı verilemez. `Cross-Origin-Opener-Policy` ve `Cross-Origin-Embedder-Policy` Pages üzerinden ayarlanamaz.
- Bu başlıklar yoksa `SharedArrayBuffer` açılmaz; WebAssembly çok iş parçacıklı çalışmaz.
- Transformers.js bu durumda tek iş parçacıklı WASM’e düşer. Uygulama yine çalışır, yedek yol daha yavaştır.
- Chrome’daki WebGPU yolu `SharedArrayBuffer` istemez. Bu M1 + Chrome için ana hız yolu GitHub Pages’te de kullanılabilir.

`coi-serviceworker` GitHub Pages’te COOP/COEP’i taklit edebilir. İlk açılışta sayfayı yeniler ve Hugging Face / CDN kaynaklarında COEP uyumu ister. İlk sürüm buna bağlanmaz.

### Model ve dosya limitleri

Whisper ağırlıkları Git deposuna konmaz.

| Kaynak | Limit |
| --- | --- |
| GitHub tek dosya | 100 MiB üstü engellenir; 50 MiB üstü uyarı |
| Yayınlanan Pages sitesi | 1 GB |
| Aylık Pages trafiği | 100 GB yumuşak limit |

Önceki ölçümlere göre base WebGPU yaklaşık 291 MB, small WebGPU yaklaşık 968 MB’dir. Bu dosyalar GitHub’ın 100 MiB sınırını aşar. Doğru yol: uygulama GitHub Pages’te durur, model ilk açılışta Hugging Face CDN’den iner ve tarayıcı önbelleğine alınır. Hugging Face CORS verdiği için bu indirme statik siteden yapılabilir.

`whisper.cpp` WASM modeli de aynı kurala uyar: `ggml-base.bin` yaklaşık 142 MB’dir, repoya konmaz.

Cloudflare Pages tek dosyada 25 MiB sınırlar. Orada da model self-host edilmez.

### Statik hosting’de tarayıcı API’leri

Bunlar sunucu kodu istemez; GitHub Pages gibi statik host’ta çalışır:

- `MediaRecorder` ve `getUserMedia`: HTTPS gerekir
- IndexedDB: ses dosyaları ve `journal.sqlite` kopyası
- `sql.js`: WASM dosyası siteden yüklenir
- `decodeAudioData`: kayıt çözümü
- File System Access: kullanıcı hareketi ister, host’tan bağımsızdır

Kayıtlar kullanıcının tarayıcısında kalır. Host’a ses veya journal yüklenmez.

### Alternatif host’lar

COOP/COEP gereken çok iş parçacıklı WASM için özel başlık veren ücretsiz statik host’lar:

| Host | Başlık | Not |
| --- | --- | --- |
| Cloudflare Pages | `_headers` | En pratik alternatif |
| Netlify | `_headers` veya `netlify.toml` | Aynı iş |
| Vercel | `vercel.json` | Aynı iş |
| GitHub Pages | yok | Çalışır; WASM tek iş parçacığı |

Cloudflare Pages `_headers` örneği:

```text
/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
```

COEP açılınca dış model ve WASM dosyaları CORS veya `Cross-Origin-Resource-Policy` ister. Hugging Face genelde CORS verir. ONNX WASM dosyalarını sitenin kendi içinden vermek daha güvenlidir.

### Öneri

İlk deploy için GitHub Pages yeterlidir. Bu M1’de Chrome + WebGPU ana yoldur; COOP/COEP olmadan da kayıt, transkripsiyon, SQLite ve takvim çalışır.

WASM yedek yolunun daha hızlı olması istenirse Cloudflare Pages’e geçilir. Model her iki host’ta da Hugging Face’ten yüklenir.

## Ekranlar

1. Kayıt: başlat / durdur, model seçimi, işlem durumu
2. Takvim: aylık görünüm ve günlük sayılar
3. Gün: o günün journal listesi
4. Kayıt detayı: ham metin, journal, indir / dışa aktar

Aynı dört ekran telefon ve masaüstünde kullanılır.

## Bilinçli sınırlar

- Faz 1 tarayıcı içi Whisper kullanır. Yerel `whisper.cpp` sunucusu ertelenmiştir.
- Faz 2 senkron backend’i ertelenmiştir; şimdi yazılmaz.
- Safari ilk sürümün hedefi değildir.
- Ses dosyaları SQLite içinde tutulmaz; IndexedDB’de durur.
- Saklanan ses WebM/Opus’tur. M4A ilk sürümün varsayılanı değildir.
- `sql.js` metadata, ham transkript, journal ve `audio_path` tutar.
- Journal, ham metnin yerine geçmez. İkisi ayrı saklanır.
- GitHub Pages özel COOP/COEP başlığı vermez. İlk deploy yine GitHub Pages olabilir; çok iş parçacıklı WASM için Cloudflare Pages kullanılır.
- Whisper model dosyaları GitHub veya Cloudflare Pages’e konmaz; Hugging Face CDN’den yüklenir.
- Arayüz React + Vite + TypeScript’tir. Next.js ve Vue kullanılmaz.
