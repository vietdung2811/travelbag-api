# Kịch bản Demo 20 phút — TravelBag API (NestJS)

Tài liệu chuẩn bị sẵn cho buổi review cuối kỳ theo đúng 6 mục của rubric.

---

## Chuẩn bị trước buổi demo (2 phút trước giờ)

```powershell
cd D:\code\travelbag-api
docker compose up -d --wait
npm run seed
```

Mở sẵn 3 tab:
1. Swagger UI: `http://localhost:5003/docs`
2. Terminal tại `D:\code\travelbag-api`
3. File `docs/demo.http` (hoặc GitHub Actions tab để show CI xanh)

---

## 1. Luồng chính qua Swagger + Client test (5 phút)

### Cách demo mượt nhất (kết hợp Swagger + Client test)

1. **Swagger (`/docs`) — 2 phút (trực quan cho mentor thấy contract + Auth + ETag):**
   - Gọi `GET /health` → `200 { status: "ok", checks: { mongodb: "up" } }`.
   - Gọi `POST /v1/auth/login` với `owner@travelbag.app` / `matkhau123` → copy `accessToken`, bấm **Authorize** (Bearer).
   - Gọi `GET /v1/trips/seed-trip` → chỉ ra cấu trúc `days[].places[]`, `version`, và header `ETag`.
2. **Client test tự động (`npm run demo`) — 3 phút (chạy trọn luồng 4 user không lo gõ nhầm):**
   ```powershell
   npm run demo
   ```
   Script `scripts/demo-client.mjs` sẽ tự chạy và in kết quả PASS cho toàn bộ luồng:
   - `401 UNAUTHORIZED` khi thiếu token.
   - Tạo trip (`201`) → sửa v1→v2 (`200`) → gửi lại v1 cũ → `409 TRIP_VERSION_CONFLICT` kèm `currentVersion: 2`.
   - Ma trận phân quyền: outsider đọc trip → `404 TRIP_NOT_FOUND` (không lộ tồn tại); member thêm stop → `403 TRIP_EDIT_FORBIDDEN`; editor thêm stop → `200`; trùng `place.id` ở ngày khác → `409 PLACE_ALREADY_EXISTS`; reorder thiếu stop → `400 PLACE_ORDER_MISMATCH`; editor xoá trip → `403 TRIP_OWNER_REQUIRED`; owner xoá thiếu `If-Match` → `428 IF_MATCH_REQUIRED`.
   - Member tạo memory + owner thả reaction → member nhận notification (`unreadCount >= 1`).
   - Media async pipeline: presign PUT → upload ảnh thật lên RustFS → `complete` đẩy RabbitMQ → `worker` dùng `sharp` strip EXIF & tạo `thumbnail.jpg`/`feed.jpg` → poll `ready`.
   - Social: publish bài viết từ ảnh ready → like → đọc `GET /v1/profiles/:id/posts` → block user → `isBlocked: true`.
   - Xoá trip với `If-Match: "2"` → `204` + kiểm tra `GET /metrics` (Prometheus).

*(Nếu muốn bấm từng request rời thay vì chạy script một lèo, mở `docs/demo.http` bằng extension REST Client trong VS Code hoặc import sang Postman.)*

---

## 2. Chạy test và CI (3 phút)

Chạy ngay trên terminal:

```powershell
npm run lint
npm test
```

Điểm nhấn cần chỉ vào:
- **20 test suite / 230 unit test pass**:
  - `src/modules/media/media.processor.spec.ts` + `media.queue.spec.ts`: test xử lý bất đồng bộ — ảnh có EXIF GPS được strip sạch EXIF và chuyển `ready`; lỗi tạm thời retry delay qua `travelbag.media.retry` tối đa 3 lần rồi đẩy vào DLQ `travelbag.media.failed` và đánh dấu `failed`.
  - `src/modules/trips/itinerary.service.spec.ts`: test optimistic locking, reorder mismatch, chặn trùng `place.id` liên ngày.
  - `src/common/errors/api-error.filter.spec.ts` & `user-throttler.guard.spec.ts`: map Mongo `E11000` → `409`, rate limit `429`.
- **E2E phân quyền**: `test/permissions.e2e-spec.ts` (39 case map 1-1 với bảng test mentor: 401, 404 outsider, 403 role, 409 version conflict, 400 validation/reorder, 428 If-Match, memories) + `test/app.e2e-spec.ts`:
  ```powershell
  Get-Content .env | ForEach-Object { if ($_ -match '^\s*([^#=]+)=(.*)$') { Set-Item -Path "env:$($matches[1].Trim())" -Value $matches[2].Trim() } }
  npm run test:e2e
  ```
- **CI (`.github/workflows/ci.yml`)**: tự động chạy `npm ci` → `build` → `tsc --noEmit` → `eslint` → `npm test` → `npm run test:e2e` (với service container `mongo:7`) → `docker compose config -q`.

---

## 3. Số liệu k6 và điểm nghẽn tìm được (4 phút)

### Cách chạy trước buổi demo để lấy số liệu thật trên máy của bạn

```powershell
# Kịch bản 1: Ramp 50 -> 200 VU đọc danh sách trip
k6 run load-test/trips-list.js

# Kịch bản 2: 10 editor sửa đồng thời cùng 1 itinerary day
k6 run load-test/itinerary-concurrent-edit.js
```

### So sánh & điểm nghẽn để phân tích với mentor

1. **Index `members.userId` trên `trips` (`GET /v1/trips` 50→200 VU)**:
   - Truy vấn `find({ $or: [{ ownerId }, { 'members.userId': userId }] })`: khi có compound/multikey index (`members.userId`, `ownerId + updatedAt`), MongoDB dùng IXSCAN; nếu drop index (`db.trips.dropIndex('members.userId_1')`), chuyển thành COLLSCAN làm p95 tăng mạnh khi dữ liệu và VU tăng từ 50 → 200.
2. **Payload & N+1 query giữa `/v1/trips` và `/v1/trips/summaries`**:
   - `GET /v1/trips` phải join thêm toàn bộ `itinerary_days` theo `tripIds`, payload lớn hơn nhiều so với `GET /v1/trips/summaries` (dùng cho màn Home).
3. **Tranh chấp ghi cùng một ngày (`itinerary-concurrent-edit.js`)**:
   - Nhờ tách `itinerary_days` khỏi `trips` và cấp `version` riêng cho từng ngày, nhiều người sửa **khác ngày** không bao giờ xung đột.
   - Khi 10 VU sửa **cùng 1 ngày** đồng thời, `itinerary_version_conflicts` (`409 ITINERARY_VERSION_CONFLICT` kèm `currentVersion`) tăng lên, client retry với `currentVersion` mới → **0 mất dữ liệu (no lost updates)**, đổi lại độ trễ tail (p95) tăng theo mức độ cạnh tranh trên cùng document.
4. **Đọc signed URL ảnh/avatar (I/O bound)**:
   - Khi hydrate feed social (`SocialService.hydrateList`), tác giả trùng nhau được gom cache theo `authorId` trong phạm vi request và batch query `users.findManyByIds` + `places.findValidPlaces` thay vì N+1 query.

---

## 4. Một quyết định thiết kế, các phương án đã cân nhắc & lý do chọn (4 phút)

### Gợi ý chọn trình bày sâu: **Tách `itinerary_days` với optimistic locking thủ công (`version` + `If-Match`) thay vì nhúng tất cả vào `trips` hoặc dùng `__v` của Mongoose**

- **Phương án 1 (đã loại): Giữ toàn bộ `days[].places[]` nhúng trong 1 document `trips` với 1 `version` chung.**
  - Nhược điểm: Hai editor sửa Ngày 1 và Ngày 3 cùng lúc sẽ đạp `409` vào nhau; mỗi lần sửa 1 stop phải ghi đè toàn bộ document trip lớn.
- **Phương án 2 (đã loại): Dùng `__v` mặc định của Mongoose hoặc lock bi quan (pessimistic lock).**
  - Nhược điểm: `__v` của Mongoose chỉ tự tăng trên một số thao tác mảng, không trả ra chuẩn HTTP `ETag`/`If-Match` mà app React Native đang dùng; còn pessimistic lock phức tạp khi mobile mất mạng giữa chừng.
- **Phương án 3 (đã chọn): Tách collection `itinerary_days` (`tripId + dayId` + `version` riêng) + `findOneAndUpdate({ tripId, dayId, version: expectedVersion }, { $inc: { version: 1 } })` + `EtagInterceptor`/`@IfMatch()`.**
  - Lý do: Giữ nguyên JSON contract cho app RN, giảm xung đột ghi giữa các ngày, tránh lost update an toàn ở mức atomic MongoDB, và kiểm chứng được trực tiếp bằng kịch bản k6 `itinerary-concurrent-edit.js`.

### Các quyết định phụ (sẵn sàng khi mentor hỏi)
- **Mongoose + Repository pattern vs Prisma**: Schema có subdocument nhiều tầng (`places[]`, `comments[]`, `photos[]`), Mongoose giữ được atomic `findOneAndUpdate` theo điều kiện version và index sạch hơn.
- **1 app, 2 entrypoint (`main.ts` + `worker.ts`) vs monorepo `apps/`**: Chung codebase & schema, tách process rõ khi chạy Docker (`api` và `worker`) mà không phải gánh cấu trúc monorepo khi mới có 1 worker.
- **Cắt ngoài phạm vi**: Bỏ Google OAuth (giữ `/v1/auth/google/config` trả `{ enabled: false }` để app tự ẩn nút), bỏ `/v1/photos` legacy (chỉ dùng presign `/v1/media`), không port `GET /v1/feed` (FeedService riêng), không dựng hạ tầng Kafka/ClickHouse trong repo này (chỉ port producer + `/health/kafka`).

---

## 5. 3 việc ưu tiên tiếp theo và vì sao (2 phút)

1. **Triển khai Push Notification worker thật (FCM) thay stub `204`**:
   - Hiện `/v1/push-devices` đã sẵn contract stub `204` và bảng `notifications` đã fan-out đầy đủ; bước tiếp theo là thêm worker đọc pending push gửi FCM có retry/backoff để user nhận thông báo realtime khi đóng app.
2. **Chuyển Rate Limiter & cache nóng sang Redis (distributed storage)**:
   - Hiện `@nestjs/throttler` dùng in-memory storage, phù hợp 1 instance; khi scale ngang nhiều replica API phía sau Load Balancer cần Redis store để quota `trip-sharing`/`photo-upload` nhất quán toàn cụm.
3. **Hoàn thiện Observability (OpenTelemetry tracing + cảnh báo DLQ `travelbag.media.failed`)**:
   - Đã có Prometheus `/metrics` và `/health`; cần gắn `requestId`/trace xuyên suốt HTTP → RabbitMQ → Worker và alert khi DLQ có message để vận hành production chủ động.

---

## 6. Hỏi đáp nhanh (2 phút)

- **Vì sao người ngoài trip nhận `404` còn sai vai trò nhận `403`?**
  - Tránh resource enumeration (không để người ngoài dò biết `tripId` có tồn tại hay không). `TripAccessGuard` đọc trip đúng 1 lần, kiểm tra membership trước (`404`), rồi mới so `@TripRoles(...)` (`403`).
- **Controller có mỏng không? Có comment trong code không?**
  - Controller chỉ bind DTO, lấy `@CurrentUser()`, gọi service và đặt status/header; toàn bộ luật nghiệp vụ nằm trong `*.service.ts`, query Mongoose nằm trong `*.repository.ts`, và toàn bộ `src/` không chứa comment.
- **Clone sang máy khác chạy `docker compose up` có cần sửa tay gì không?**
  - Không: `docker-compose.yml` có sẵn giá trị mặc định cho mọi biến môi trường, healthcheck cho `mongo`/`rabbitmq`/`s3`/`api`, `R2Service` tự tạo bucket `travelbag-media` và ký presigned URL theo `R2_PUBLIC_ENDPOINT` (`http://localhost:9000`) để client ngoài host upload được ngay.
