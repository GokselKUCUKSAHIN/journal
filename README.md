# Sesli Günlük

Tarayıcıda çalışan sesli günlük. Konuşma kaydedilir, Whisper ile ham metne çevrilir ve ham transkript olduğu gibi saklanır.

Mimari kararlar: [ARCHITECTURE.md](ARCHITECTURE.md)

## Faz 1

Tamamen statik, backend’siz uygulama.

- Arayüz: React + Vite + TypeScript; sade, minimal, responsive
- Motor: Transformers.js, WebGPU yoksa WebAssembly
- Model: `onnx-community/whisper-small`
- Kayıt: MediaRecorder, saklanan format WebM/Opus
- Ham transkript: olduğu gibi saklanır; journal üretimi yok
- Ses: IndexedDB; SQLite yalnızca `audio_path` tutar
- SQLite (`sql.js`): metadata, ham transkript, ses yolu
- Takvim: güne tıklayınca o günün ham transkriptleri
- Paylaşım: tek kayıt TXT/ZIP ve tarih aralığı TXT/Markdown dışa aktarma

## Çalıştırma

Gereksinimler: Node.js 20+ ve Chrome.

```bash
# nvm kullanıyorsanız
nvm use 24

cd /Users/gokselkucuksahin/journal
npm install
npm run dev
```

Tarayıcıda `http://localhost:5173` adresini Chrome ile açın. Mikrofon izni isteyecektir.

İlk kayıtta Whisper small modeli Hugging Face’ten iner. İndirme sırasında **Model yükleniyor X/Y** ilerleme çubuğu görünür. Sonraki kayıtlarda model önbellekten gelir.

Üretim derlemesi:

```bash
npm run build
npm run preview
```

GitHub Pages derlemesi `/journal/` base path kullanır. Repo adı farklıysa:

```bash
VITE_BASE=/yeni-repo-adi/ npm run build
```

Yerel önizlemede Pages çıktısını görmek için `http://localhost:4173/journal/` açılır.

## Kullanım

1. **Kaydı başlat** ile konuşun.
2. **Kaydı durdur** deyin.
3. Uygulama sesi IndexedDB’ye yazar ve ham metni olduğu gibi saklar.
4. Takvimden güne tıklayınca o günün ham transkriptleri listelenir.
5. Tek kayıt için **TXT** veya **ZIP**, aralık için başlangıç/bitiş tarihi seçip **Transkriptleri indir**.

## GitHub Pages

Canlıya alma sizin tarafınızda. Repo açılıp kod push edildikten sonra:

### GitHub Actions ile

1. GitHub’da repoyu açın.
2. **Settings → Pages** bölümüne gidin.
3. **Source** olarak **GitHub Actions** seçin.
4. `main` dalına push, `.github/workflows/pages.yml` dosyasını çalıştırır.
5. Yayın adresi: `https://<kullanici>.github.io/<repo>/`

Workflow, base path’i repo adına göre ayarlar.

### Branch deploy ile

1. Yerelde derleyin:

```bash
npm run build
```

2. `dist` klasörünü `gh-pages` dalına koyun.
3. **Settings → Pages → Source** olarak **Deploy from a branch** seçin.
4. Branch: `gh-pages`, folder: `/ (root)`.

Repo adı `journal` değilse önce `VITE_BASE=/repo-adi/ npm run build` çalıştırın.

`dist/404.html` GitHub Pages’te bilinmeyen yolları uygulamaya geri gönderir. `dist/.nojekyll` Jekyll işlemesini kapatır.

## Deferred

- Faz 2: cihazlar arası senkronizasyon için backend. Bu sürümde kodlanmadı.
- Yerel `whisper.cpp` sunucusu
