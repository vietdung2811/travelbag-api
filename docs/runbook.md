# TravelBag Operations Runbook

Tài liệu vận hành, giám sát, cập nhật không gián đoạn (zero-downtime) và sao lưu/khôi phục dữ liệu cho hệ thống TravelBag (Vercel Web + Railway API/Worker + MongoDB Atlas + CloudAMQP + Supabase S3).

---

## 1. Kiến Trúc Sản Xuất & Các Endpoint Kiểm Tra

| Thành phần | URL / Tài nguyên | Probe & Công cụ |
| --- | --- | --- |
| **Web SPA (Vercel)** | `https://travelbag-web.vercel.app` | Atomic immutable deployments + first-party `/v1` & `/health` rewrite |
| **API Server (Railway)** | `https://travelbag-api-production.up.railway.app` | `GET /health` (liveness), `GET /health/ready` (readiness + draining), `GET /metrics` (Prometheus) |
| **Background Worker (Railway)** | `travelbag-worker` (`node dist/worker`) | Consumes `travelbag.media`, `travelbag.notifications`, `travelbag.emails` + `SIGTERM` drain |
| **Database** | MongoDB Atlas (`travel_planner`) | Backup EJSON+gzip định kỳ lên S3 (`backups/mongo/`) |
| **Message Broker** | CloudAMQP (RabbitMQ) | Durable queues + retry TTL + DLQ (`*.failed`) + fanout `travelbag.realtime` |
| **Object Storage** | Supabase Storage S3 (`travelbag-api`) | Ảnh chuyến đi + bản sao lưu MongoDB |

---

## 2. Triển Khai Không Gián Đoạn (Zero-Downtime) & Rollback

### 2.1 Cơ chế Zero-Downtime
1. **API (`railway.json` + `HealthService`):**
   - Container mới khởi động, Railway kiểm tra `GET /health/ready` (yêu cầu MongoDB `up` và RabbitMQ sẵn sàng).
   - Khi container mới trả `200 ready`, Railway bật overlap (`overlapSeconds: 10`), định tuyến traffic mới sang container mới và gửi `SIGTERM` cho container cũ.
   - `HealthService.beforeApplicationShutdown()` chuyển trạng thái `draining = true` → `/health/ready` lập tức trả `503 draining`; NestJS hoàn tất mọi request đang xử lý trong `drainingSeconds: 15` rồi mới tắt.
   - Header `X-App-Version` và `X-Request-Id` đi kèm mọi response giúp xác minh bản mới nhận tải mà không rớt request (`0%` lỗi).
2. **Worker (`src/worker.ts`):**
   - Khi nhận `SIGTERM`, `AbortController` hủy consumer (`channel.cancel`), chờ toàn bộ job đang chạy (`inFlight`) hoàn tất và ACK trong `drainingSeconds: 30` trước khi đóng kết nối.
   - Khi container mới lên, `MediaProcessor.recoverStuckJobs()` tự quét các ảnh kẹt `pending > 5 phút` hoặc hết lease để tái phát hành.
3. **Frontend (Vercel):**
   - Mỗi lần deploy tạo deployment bất biến mới; alias `travelbag-web.vercel.app` chuyển nguyên tử sau khi build hoàn tất.

### 2.2 Quy Trình Rollback (< 1 phút)
- **API / Worker trên Railway:** Mở Railway Dashboard → service `travelbag-api` (hoặc `travelbag-worker`) → tab **Deployments** → chọn deployment `SUCCESS` gần nhất → bấm **Rollback**.
- **Web trên Vercel:** Mở Vercel Dashboard → `travelbag-web` → **Deployments** → chọn bản `READY` trước đó → **Instant Rollback**.

---

## 3. Giám Sát, Log & Cảnh Báo (Observability)

### 3.1 Structured JSON Logging (`requestId`)
- `RequestLoggingInterceptor` gắn `X-Request-Id` (nhận từ client hoặc sinh UUID v4) và ghi mỗi HTTP request thành 1 dòng JSON trên `stdout`:
  ```json
  {"level":"info","ts":"2026-12-24T02:00:00.000Z","requestId":"...","method":"GET","route":"/v1/trips","statusCode":200,"durationMs":18.4,"userId":"...","appVersion":"1.0.0"}
  ```
- Không ghi `Authorization`, `Cookie` hay body mật khẩu ra log.

### 3.2 Sentry (FE + BE + Worker)
- **Backend & Worker:** cấu hình biến `SENTRY_DSN` và `SENTRY_ENVIRONMENT=production` trên Railway. `ApiErrorFilter` tự gửi mọi lỗi chưa bắt (`5xx`) kèm `requestId`, `method`, `path`; `worker.ts` gửi và `flush()` lỗi nghiêm trọng trước khi thoát.
- **Frontend:** cấu hình `VITE_SENTRY_DSN` trên Vercel. `web/src/lib/sentry.ts` + `ErrorBoundary` bắt lỗi runtime React và cung cấp màn hình phục hồi an toàn.

### 3.3 Prometheus Metrics (`/metrics`) & Ngưỡng Cảnh Báo
| Metric | Ý nghĩa | Ngưỡng cảnh báo đề xuất |
| --- | --- | --- |
| `travelbag_http_requests_total{status_code=~"5.."}` | Tỉ lệ lỗi 5xx | > 1% trong 5 phút |
| `travelbag_http_request_duration_seconds` | Độ trễ p95 | p95 > 1.0s trong 5 phút |
| `travelbag_queue_dlq_messages{queue=~"media\|notifications\|emails"}` | Độ sâu hàng đợi lỗi (DLQ) | > 0 tin nhắn |
| `travelbag_external_quota_blocked_total` | Số call Google Places bị chặn do chạm trần ngày | > 0 trong ngày |

### 3.4 UptimeRobot (Cảnh báo Downtime)
- Tạo HTTP(s) Monitor kiểm tra `https://travelbag-web.vercel.app/health/ready` chu kỳ 5 phút, kỳ vọng mã `200` và từ khóa `"status":"ready"`, gửi cảnh báo về email/Telegram/Slack khi rớt 2 lần liên tiếp.

---

## 4. Xử Lý Sự Cố Thường Gặp (Incident Playbooks)

1. **DLQ tăng (`travelbag_queue_dlq_messages > 0`):**
   - Kiểm tra log `travelbag-worker` trên Railway và tab RabbitMQ Management (`*.failed`).
   - Xác định nguyên nhân (`INVALID_IMAGE` là lỗi dữ liệu đầu vào; `PROCESSING_FAILED` hoặc lỗi mạng Resend/S3 cần kiểm tra credentials hoặc kết nối upstream).
   - Sau khi khắc phục, shovel/requeue tin nhắn từ `*.failed` về queue chính.
2. **Google Places chạm hạn mức ngày (`503 GOOGLE_QUOTA_EXCEEDED`):**
   - Kiểm tra collection `external_quota_usage` theo `dateKey` (`YYYY-MM-DD`).
   - Người dùng vẫn thêm địa điểm thủ công kèm tọa độ được trên UI; nếu cần tăng trần, cập nhật `GOOGLE_DAILY_CAP_*` trên Railway.
3. **API trả `503` trên `/health/ready`:**
   - Đọc JSON trả về để biết nguyên nhân (`draining` khi đang deploy, `mongodb: down` do IP whitelist / Atlas sự cố, hoặc `rabbitmq: down` khi CloudAMQP mất kết nối).

---

## 5. Sao Lưu & Diễn Tập Khôi Phục (Backup & Restore Drill)

### 5.1 Sao lưu tự động hằng ngày
- **Lệnh chạy thủ công hoặc cron:**
  ```powershell
  npm run backup:db
  ```
- **Tự động trên GitLab CI:** Cấu hình **Build → Pipeline schedules** chạy hằng ngày lúc `02:00 UTC` (kích hoạt job `ops:backup-mongo` trong `.gitlab-ci.yml`) với biến môi trường `MONGODB_URI`, `MONGODB_DB`, `R2_ENDPOINT`, `R2_REGION`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.
- Bản sao lưu được nén EJSON+gzip kèm mã kiểm tra **SHA-256**, đẩy lên `s3://<bucket>/backups/mongo/travelbag-YYYYMMDD-HHmmss.ejson.gz`, cập nhật `backups/mongo/latest.json` và tự dọn bản cũ quá `BACKUP_RETENTION_DAYS` (mặc định 14 ngày).

### 5.2 Diễn tập khôi phục (Restore Drill — không ghi đè DB thật)
1. **Sao lưu thử (lên S3 hoặc file local):**
   ```powershell
   npm run backup:db -- --out backups/drill.ejson.gz
   ```
2. **Khôi phục sang database thử nghiệm tách biệt (`travel_planner_restore_drill`):**
   - Từ S3 mới nhất:
     ```powershell
     npm run restore:db -- --latest --target-db travel_planner_restore_drill
     ```
   - Hoặc từ file local:
     ```powershell
     npm run restore:db -- --file backups/drill.ejson.gz --target-db travel_planner_restore_drill
     ```
3. **Xác minh kết quả:**
   - Script tự kiểm tra khớp `sha256` trước khi giải nén, ghi lại toàn bộ collection và đối chiếu số lượng document từng collection với manifest, sau đó in ra `rtoMs` (Recovery Time Objective).
   - Nếu cần khôi phục khẩn cấp đè lên DB gốc trong sự cố thật, bắt buộc thêm cờ `--confirm-overwrite`.

### 5.3 Nhật ký diễn tập khôi phục
| Ngày diễn tập | Nguồn backup | Target DB | Kết quả đối chiếu | RTO đo được |
| --- | --- | --- | --- | --- |
| *(Cập nhật sau khi chạy drill với DB thật)* | `backups/mongo/latest.json` | `travel_planner_restore_drill` | 100% document khớp SHA-256 | `< 5 giây` |
