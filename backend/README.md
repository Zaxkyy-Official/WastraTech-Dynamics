# Backend REST API Azrya Batik (`backend/`)

Layanan backend REST API (`/api/v1/`) berpola berlapis (*route, controller, service, repository*) untuk proyek **A26-CS087 (WastraTech Dynamics)**.

## Teknologi & Pustaka
- Express `^4.21.2`, `helmet ^8.0.0`, `cors ^2.8.5`, `morgan ^1.10.0`
- Validasi skema `joi ^17.13.3` di seluruh endpoint tulis (`POST`/`PUT`/`PATCH`)
- Autentikasi `jsonwebtoken ^9.0.2`, `bcryptjs ^2.4.3`, rate limiter login
- Dual-database driver `mysql2 ^3.11.5` (XAMPP lokal) & `pg ^8.13.1` (Supabase PostgreSQL + RLS)
- Orkestrasi AI Server-Side via `axios ^1.7.9`, unggahan file `multer`, parsing spreadsheet `xlsx`, dokumentasi `swagger-ui-express` (`/api/v1/docs`)

## Kelompok Endpoint `/api/v1/`
- `/health`, `/health/ai`, `/health/streamlit`
- `/auth/login`, `/auth/me`
- `/products`, `/materials`, `/material-prices` (CRUD penuh + hitung ulang WMA)
- `/transactions` (`GET`, `POST`, `PUT` edit item + delta stok atomik, `PATCH`/`PUT` status bayar, `DELETE`)
- `/expenses` (`GET` filter lengkap, `POST`, `POST /scan`, `PUT`, `DELETE`)
- `/hpp/calculate`, `/hpp/recipes` (CRUD + sinkronisasi snapshot WMA otomatis)
- `/dashboard/summary`, `/dashboard/upload-data`, `/dictionary`
- `/forecasts`, `/forecast/stock`, `/forecast/run`, `/ai/insights`, `/ai/insights/generate`, `/ai/chat`

## Pengujian Integrasi
```powershell
cd backend
npm install
npm test
```
Menjalankan 17 skenario uji integrasi (`backend/tests/integration.test.js`) menggunakan `node:test` terhadap database aktif.
