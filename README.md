# Salin Link Drive

Website statis untuk memilih beberapa file melalui Google Picker, termasuk dengan membuka folder dari link Drive. Pengguna memilih file sekaligus di Picker dan mengonfirmasi satu kali, lalu dapat menyalin semua link terpilih. Tidak ada backend atau akses otomatis ke seluruh isi Drive.

## Konfigurasi Google Cloud

Gunakan project Google Cloud yang sama untuk API key, OAuth client, dan nomor project.

1. Aktifkan **Google Picker API**.
2. Buat OAuth Client ID jenis **Web application**. Tambahkan origin website ke **Authorized JavaScript origins**, misalnya:
   - `http://localhost` untuk XAMPP default.
   - `https://NAMA-PROYEK.vercel.app` setelah deploy.
3. Pastikan OAuth consent screen memakai scope `https://www.googleapis.com/auth/drive.file`. Untuk pengujian saat status aplikasi masih Testing, tambahkan akun Google Anda sebagai test user.
4. Batasi API key dengan **Website restrictions** ke origin website dan `https://docs.google.com/*`. Pada **API restrictions**, pilih **Google Picker API**.
5. Isi `config.js`:

   ```js
   window.APP_CONFIG = {
     googleClientId: "CLIENT_ID_WEB_ANDA",
     googleApiKey: "API_KEY_ANDA",
     googleProjectNumber: "NOMOR_PROJECT_GOOGLE_CLOUD"
   };
   ```

Client ID dan API key di browser bersifat publik; batasi API key sesuai langkah di atas. Jangan masukkan client secret atau kredensial privat. Jika sebelumnya menambahkan scope `drive.metadata.readonly`, aplikasi ini tidak memakainya lagi; izin tersebut dapat dihapus dari konfigurasi consent screen. **Google Drive API tidak diperlukan** karena file dipilih langsung melalui Google Picker.

## Memilih file dari link folder

Jalankan Apache melalui XAMPP lalu buka `http://localhost/All%20in%20one/`. Tempel link folder Drive di kolom **Pilih banyak file dari folder**. Picker akan terbuka pada folder tersebut; tandai beberapa file sekaligus lalu konfirmasi satu kali. Untuk memilih dari subfolder, buka subfolder di Picker. Setelah file masuk ke daftar, tekan **Salin semua link**.

Jangan buka `index.html` sebagai `file://`; Google OAuth perlu origin web. Akun Google yang dipakai harus dapat mengakses folder dan file yang dipilih. Pemilihan file meminta izin `drive.file` untuk file yang dipilih saja dan tidak mengubah izin berbagi.

## Deploy ke Vercel

Website ini statis dan tidak memerlukan build command, backend, atau dependency install.

1. Deploy folder ini sebagai static site melalui Vercel Drop atau repository Git yang diimpor ke Vercel.
2. Jika diminta konfigurasi, pilih **Other**, kosongkan Build Command, dan gunakan `.` sebagai Output Directory.
3. Setelah mendapat domain, tambahkan origin Vercel ke OAuth Authorized JavaScript origins dan pembatasan website API key. Pastikan API key mengizinkan Google Picker API.

Vercel Hobby gratis untuk penggunaan personal sesuai batas dan ketentuannya. Paket gratis dan ketentuan Vercel dapat berubah; periksa aturan terbaru sebelum penggunaan komersial.
