# Salin Link Drive

Website statis untuk menempel link folder Drive, memuat daftar file termasuk subfolder, memilih beberapa file dengan kotak centang, lalu menyalin link terpilih sekaligus. Tidak menggunakan backend atau database.

## Konfigurasi Google Cloud

Gunakan project Google Cloud yang sama untuk API key, OAuth client, dan nomor project.

1. Aktifkan **Google Picker API** dan **Google Drive API**.
2. Buat OAuth Client ID jenis **Web application**. Tambahkan origin website ke **Authorized JavaScript origins**, misalnya:
   - `http://localhost` untuk XAMPP default.
   - `https://NAMA-PROYEK.vercel.app` setelah deploy.
3. Di OAuth consent screen / **Data Access**, tambahkan scope:
   - `https://www.googleapis.com/auth/drive.file`
   - `https://www.googleapis.com/auth/drive.metadata.readonly`
   
   Tambahkan akun Google Anda sebagai test user jika aplikasi masih berstatus Testing.
4. Batasi API key dengan **Website restrictions** ke origin website dan `https://docs.google.com/*`. Pada **API restrictions**, pilih **Google Picker API**. Permintaan Google Drive API untuk membaca daftar folder menggunakan token OAuth dan tidak mengirim API key.
5. Isi `config.js`:

   ```js
   window.APP_CONFIG = {
     googleClientId: "CLIENT_ID_WEB_ANDA",
     googleApiKey: "API_KEY_ANDA",
     googleProjectNumber: "NOMOR_PROJECT_GOOGLE_CLOUD"
   };
   ```

Client ID dan API key di browser bersifat publik; batasi API key sesuai langkah di atas. Jangan masukkan client secret atau kredensial privat.

Pemilihan file lewat Google Picker meminta scope `drive.file`. Memuat daftar dari link folder meminta scope tambahan `drive.metadata.readonly` hanya saat tombol folder digunakan. Scope ini membaca metadata file di Drive, bukan isi file, dan termasuk restricted scope sehingga Google dapat meminta verifikasi OAuth untuk penggunaan publik. Untuk pengujian sendiri, tambahkan akun sebagai test user; Google dapat menampilkan peringatan aplikasi belum diverifikasi. Aplikasi tidak mengubah izin berbagi.

## Memilih beberapa file

1. Jalankan Apache melalui XAMPP lalu buka `http://localhost/All%20in%20one/`. Jangan membuka halaman sebagai `file://`.
2. Tempel link folder Drive dan tekan **Tampilkan file folder**.
3. Centang kotak pada beberapa file, atau tekan **Pilih semua**.
4. Tekan **Salin link terpilih** sekali.

Akun Google yang dipakai harus memiliki akses ke folder. API key perlu mengizinkan Google Picker API; Google Drive API harus aktif di project Google Cloud dan permintaan daftarnya menggunakan token OAuth.

## Instal sebagai PWA

Website dapat diinstal dari browser pada HTTPS atau `localhost`. Tekan **Pasang aplikasi** di bagian atas halaman; jika browser tidak menyediakan prompt otomatis, tombol akan menunjukkan cara memasangnya lewat menu browser. Service worker menyimpan halaman dan aset lokal agar app shell bisa dibuka saat offline; memilih atau memuat file Drive tetap memerlukan koneksi internet. Naikkan `CACHE_NAME` di `sw.js` setiap kali aset app shell diperbarui agar perangkat mengambil versi aset terbaru.

## Deploy ke Vercel

Website ini statis dan tidak memerlukan build command atau dependency install.

1. Deploy folder ini lewat Vercel Drop atau repository Git yang diimpor ke Vercel.
2. Jika diminta konfigurasi, pilih **Other**, kosongkan Build Command, dan gunakan `.` sebagai Output Directory.
3. Setelah mendapat domain, tambahkan origin Vercel ke OAuth Authorized JavaScript origins dan pembatasan website API key.

Vercel Hobby gratis untuk penggunaan personal sesuai batas dan ketentuannya. Google Workspace APIs memiliki Standard Tier tanpa biaya dengan kuota; penggunaan yang melampaui kuota dapat dibatasi. Periksa ketentuan terbaru sebelum pemakaian komersial.
