# Hướng Dẫn Deploy Production (100% Free / Trial PaaS — ~30 Phút)

Kiến trúc triển khai không cần thuê VPS, vẫn đạt đầy đủ HTTPS, zero-downtime deploy, durable RabbitMQ worker, S3 presigned upload và giám sát lỗi.

| Thành phần | Dịch vụ | Chi phí | Ghi chú |
| --- | --- | --- | --- |
| **Frontend (`web/`)** | **Vercel** | 0 VND | Deploy atomic zero-downtime mặc định, HTTPS sẵn, nối trực tiếp GitLab |
| **Backend API + Worker** | **Railway** (hoặc **Fly.io**) | Trial $5 / Free | 2 service chung 1 repo: `api` (`node dist/main` + healthcheck `/health`) và `worker` (`node dist/worker`) |
| **MongoDB** | **MongoDB Atlas (M0)** | 0 VND | Replica set 3 node, 512 MB miễn phí vĩnh viễn |
| **RabbitMQ** | **CloudAMQP (Little Lemur)** | 0 VND | 1M message/tháng miễn phí, hỗ trợ durable queue + DLQ |
| **Object Storage (S3)** | **Cloudflare R2** hoặc **Supabase Storage S3** | 0 VND | Supabase Storage S3 không yêu cầu thẻ Visa; R2 miễn phí 10 GB + 0 egress |
| **Email quên mật khẩu** | **Resend** | 0 VND | 3.000 email/tháng miễn phí |
| **Giám sát & Alert** | **Sentry** + **UptimeRobot** | 0 VND | Ping `/health` mỗi 5 phút, báo ngay qua Telegram/Email |

---

## Bước 1 — Tạo 4 dịch vụ hạ tầng (10 phút)

1. **MongoDB Atlas (`cloud.mongodb.com`):**
   - Tạo cluster **M0 Free** (region Singapore `ap-southeast-1`).
   - Tạo Database User + mở Network Access `0.0.0.0/0` (vì PaaS dùng IP động).
   - Copy connection string → `MONGODB_URI`.
2. **CloudAMQP (`cloudamqp.com`):**
   - Tạo instance **Little Lemur (Free)** (region Singapore).
   - Copy `AMQP URL` (`amqps://...`) → `RABBITMQ_URL`.
3. **Object Storage S3 (chọn 1 trong 2):**
   - **Supabase Storage S3** (không cần thẻ): tạo project → Storage → tạo bucket `travelbag-media` (Private) → vào *Storage Settings → S3 Access Keys* tạo key → lấy `R2_ENDPOINT`, `R2_PUBLIC_ENDPOINT` (giống endpoint), `R2_REGION` (ví dụ `ap-southeast-1`), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.
   - **Cloudflare R2**: tạo bucket `travelbag-media`, cấu hình CORS cho phép `GET, PUT, HEAD` từ domain Vercel, tạo R2 API Token với `R2_REGION=auto`.
4. **Resend (`resend.com`):**
   - Tạo API key → `RESEND_API_KEY`. (Ở chế độ chưa gắn domain riêng, dùng `MAIL_FROM=TravelBag <onboarding@resend.dev>` để gửi thử tới email chính chủ.)

---

## Bước 2 — Deploy Backend API & Worker trên Railway (10 phút)

1. Đăng nhập `railway.com` → **New Project → Deploy from GitLab repo** (hoặc connect mirror GitHub) chọn repo `travelbag`.
2. **Service 1 (`travelbag-api`):**
   - Railway tự đọc [railway.json](../railway.json) (`Dockerfile`, healthcheck `/health` → tự động **zero-downtime rolling deploy**: đợi container mới trả `200 /health` trước khi chuyển traffic và gửi `SIGTERM` để NestJS drain kết nối cũ nhờ `app.enableShutdownHooks()`).
   - Cấu hình **Variables**:
     ```env
     PORT=5003
     MONGODB_URI=<từ Atlas>
     MONGODB_DB=travel_planner
     JWT_ISSUER=travelbag-api
     JWT_AUDIENCE=travelbag-app
     JWT_SIGNING_KEY=<chuỗi ngẫu nhiên >= 32 ký tự>
     COOKIE_SECURE=true
     COOKIE_SAME_SITE=lax
     CORS_ORIGIN=https://<domain-vercel-cua-ban>
     APP_BASE_URL=https://<domain-vercel-cua-ban>
     RABBITMQ_URL=<từ CloudAMQP>
     R2_ENDPOINT=<endpoint S3>
     R2_PUBLIC_ENDPOINT=<endpoint S3>
     R2_REGION=<region S3>
     R2_BUCKET=travelbag-media
     R2_ACCESS_KEY_ID=<key>
     R2_SECRET_ACCESS_KEY=<secret>
     GOOGLE_PLACES_API_KEY=<key Google Places>
     GOOGLE_DAILY_CAP_AUTOCOMPLETE=500
     GOOGLE_DAILY_CAP_DETAILS=300
     GOOGLE_DAILY_CAP_NEARBY=200
     GOOGLE_DAILY_CAP_PHOTO=300
     RESEND_API_KEY=<từ Resend>
     MAIL_FROM=TravelBag <onboarding@resend.dev>
     ```
   - Vào **Settings → Networking → Generate Domain** để lấy URL backend, ví dụ `https://travelbag-api-production.up.railway.app`.
   - Kiểm tra `GET https://<url-railway>/health` trả `{"status":"ok","checks":{"mongodb":"up"}}`.
3. **Service 2 (`travelbag-worker`):**
   - Trong cùng project Railway, bấm **+ New → GitLab Repo** (chọn lại cùng repo).
   - Vào **Settings → Deploy → Custom Start Command**: `node dist/worker` (xoá healthcheck HTTP trên service worker, không mở Public Domain).
   - Copy cùng nhóm biến `MONGODB_*`, `JWT_*`, `RABBITMQ_URL`, `R2_*`, `RESEND_API_KEY`, `MAIL_FROM`.

---

## Bước 3 — Deploy Frontend ReactJS trên Vercel (5 phút)

1. Đăng nhập `vercel.com` → **Add New Project** → import repo `travelbag`.
2. Thiết lập **Root Directory** = `web` (Vercel tự nhận Vite).
3. Để cookie `travelbag_refresh` (`HttpOnly`, `SameSite=Lax`) hoạt động ổn định **first-party trên mọi trình duyệt kể cả Safari/iOS**, thêm rule proxy `/v1/:path*` vào [web/vercel.json](../web/vercel.json) trỏ sang domain Railway vừa tạo:
   ```json
   {
     "rewrites": [
       {
         "source": "/v1/:path*",
         "destination": "https://<url-railway>/v1/:path*"
       },
       {
         "source": "/health",
         "destination": "https://<url-railway>/health"
       },
       {
         "source": "/(.*)",
         "destination": "/index.html"
       }
     ]
   }
   ```
   *(Giữ `VITE_API_BASE_URL` rỗng để trình duyệt gọi cùng origin qua Vercel rewrite. Nếu không dùng rewrite mà gọi trực tiếp domain Railway, đặt `VITE_API_BASE_URL=https://<url-railway>` và đặt `COOKIE_SAME_SITE=none` trên Railway.)*
4. Bấm **Deploy** → nhận URL HTTPS, ví dụ `https://travelbag-web.vercel.app`.
5. Cập nhật lại `CORS_ORIGIN` và `APP_BASE_URL` trên Railway bằng đúng URL Vercel vừa nhận.

---

## Bước 4 — Bật Uptime Monitoring (3 phút)

1. Tạo tài khoản `uptimerobot.com` (Free).
2. Thêm 2 HTTP monitor (5 phút/lần):
   - `https://<url-railway>/health`
   - `https://<url-vercel>/`
3. Gắn kênh cảnh báo Email / Telegram / Discord.
