# Tài Liệu Chuẩn Bị Demo & Bảo Vệ (20 Phút) — TravelBag API (NestJS)

Tài liệu gom trọn bộ nội dung thuyết trình, kịch bản thao tác, luồng nghiệp vụ chính, test/CI, phân tích tải k6, quyết định thiết kế, 3 việc ưu tiên tiếp theo và hỏi đáp theo đúng rubric đánh giá.

---

## 0. Checklist Chuẩn Bị Trước Giờ Demo (2 phút)

Chạy sẵn trên PowerShell tại `D:\code\travelbag-api`:

```powershell
docker compose up -d --wait
npm run seed
```

Mở sẵn 4 tab trên trình duyệt / editor:
1. **Demo UI tối giản**: `http://localhost:5003/demo`
2. **Swagger UI**: `http://localhost:5003/docs`
3. **GitHub Actions (CI xanh)**: `https://github.com/vietdung2811/travelbag-api/actions`
4. **Terminal** tại `D:\code\travelbag-api` (để chạy `npm test`, `npm run test:e2e`, `npm run demo`)

---

## 1. Luồng Chính Qua Swagger / Demo UI / Client Test (5 phút)

### 1.1 Kịch bản thao tác 5 phút

1. **Swagger (`/docs`) hoặc Demo UI (`/demo`) — 2.5 phút**:
   - Kiểm tra `/health` (`mongodb: "up"`) và `/health/kafka`.
   - Login `owner@travelbag.app` / `matkhau123` (1 click trên `/demo` hoặc `POST /v1/auth/login` trên `/docs`) → nhận JWT Bearer + cookie refresh.
   - Đọc `GET /v1/trips/seed-trip` → chỉ `version`, header `ETag: "1"`, cấu trúc `days[].places[]`.
   - Bấm sửa trip → `version` lên `2`; bấm **PATCH sai version** → `409 TRIP_VERSION_CONFLICT` kèm `currentVersion: 2`.
   - Đổi vai trò sang **Outsider** → đọc trip → **`404 TRIP_NOT_FOUND`** (chống dò ID); đổi sang **Member** → thêm stop → **`403 TRIP_EDIT_FORBIDDEN`**; đổi sang **Owner** → xoá thiếu `If-Match` → **`428 IF_MATCH_REQUIRED`**.
   - Tab **Media Worker** (trên `/demo`): chọn 1 ảnh `.jpg` → upload trực tiếp qua Presigned PUT lên RustFS → RabbitMQ → Worker `sharp` strip EXIF & tạo biến thể → hiện ảnh đã xử lý.
2. **Client Test tự động (`npm run demo`) — 2.5 phút**:
   ```powershell
   npm run demo
   ```
   Script [demo-client.mjs](file:///d:/code/travelbag-api/scripts/demo-client.mjs) chạy khép kín 8 chặng (Health → Auth 401 → Trip CRUD & 409 → Ma trận 404/403/400/409/428 → Memories & Notification fan-out → Media Worker async → Social publish/like/profile posts/block → Cleanup `204` + Prometheus `/metrics`), chứng minh hệ thống chạy thật từ đầu tới cuối không lỗi.

---

### 1.2 Sơ Đồ & Giải Thích Các Luồng Chính (P0 → P3 + Hardening)

#### Luồng A — Vòng Đời 1 HTTP Request & Phân Quyền Chống IDOR

```mermaid
flowchart LR
    Client["Mobile / Swagger / Demo UI"] --> Global["cookieParser + CORS + Prefix /v1"]
    Global --> JWT["JwtAuthGuard (Global APP_GUARD)"]
    JWT -->|"Thiếu / sai token"| E401["401 UNAUTHORIZED"]
    JWT -->|"@Public() hoặc hợp lệ"| TAG["TripAccessGuard (Route :tripId)"]
    TAG -->|"Không phải member"| E404["404 TRIP_NOT_FOUND"]
    TAG -->|"Sai @TripRoles"| E403["403 FORBIDDEN"]
    TAG --> RL["UserThrottlerGuard (@RateLimit)"]
    RL -->|"Vượt quota"| E429["429 RATE_LIMITED"]
    RL --> VP["ValidationPipe (whitelist + forbidNonWhitelisted)"]
    VP -->|"Sai DTO"| E400["400 VALIDATION_FAILED"]
    VP --> CTRL["Controller (mỏng)"] --> SVC["Service (nghiệp vụ)"] --> REPO["Repository (Mongoose)"]
    SVC -->|"ApiError / E11000"| FLT["ApiErrorFilter → JSON chuẩn / 409"]
    SVC --> INT["MetricsInterceptor + EtagInterceptor"] --> RES["HTTP Response + ETag"]
```

- **Mặc định đóng**: `JwtAuthGuard` là global guard; chỉ route gắn `@Public()` mới mở công khai.
- **Đọc DB 1 lần trong `TripAccessGuard`**: vừa kiểm tra membership (`404` nếu không thuộc trip để chống resource enumeration), vừa kiểm tra role (`403`), đồng thời gắn `request.trip` để Service dùng lại.
- **Error contract duy nhất (`ApiErrorFilter`)**: mọi lỗi (`ApiError`, `ValidationPipe`, `HttpException`, Mongo duplicate key `E11000` → `409 DUPLICATE_KEY`) đều trả cùng shape `{ code, message, errors?, currentVersion? }`.

#### Luồng B — Auth & Refresh Token Rotation (`src/modules/auth/`)
1. `POST /v1/auth/register` hoặc `/login`: chuẩn hóa email lowercase, hash/verify bằng `bcryptjs`, trả `accessToken` (JWT HS256, 15 phút) trong JSON và set `refreshToken` (7 ngày) trong HttpOnly cookie `travelbag_refresh`.
2. DB `refresh_sessions` **chỉ lưu `SHA-256(refreshToken)`** kèm TTL index `expiresAt` (không lưu raw token).
3. `POST /v1/auth/refresh`: verify refresh token → revoke session cũ (`revokedAt = now`) → cấp cặp token + session mới (**rotation**); dùng lại token cũ nhận `401 INVALID_REFRESH_TOKEN`.
4. `GET /v1/auth/google/config` trả `{ enabled: false }` (cắt OAuth, app RN tự ẩn nút Google không lỗi).

#### Luồng C — Trip CRUD, Optimistic Locking & Itinerary Tách Ngày (`src/modules/trips/`)

```mermaid
sequenceDiagram
    participant E1 as Editor A
    participant E2 as Editor B
    participant API as ItineraryService
    participant DB as MongoDB (itinerary_days)

    E1->>API: POST /days/day-1/places (expectedVersion: 1)
    E2->>API: POST /days/day-1/places (expectedVersion: 1)
    API->>DB: findOneAndUpdate({ tripId, dayId, version: 1 }, $inc version)
    DB-->>API: E1 thành công (version = 2)
    API-->>E1: 200 OK + ETag: "2"
    API->>DB: findOneAndUpdate({ tripId, dayId, version: 1 }, $inc version)
    DB-->>API: null (version đã là 2)
    API-->>E2: 409 ITINERARY_VERSION_CONFLICT + currentVersion: 2
```

- **Tách `itinerary_days`**: mỗi ngày có `version` riêng; sửa Ngày 1 và Ngày 2 song song không chặn nhau.
- **Ràng buộc chặt**: chặn trùng `place.id` xuyên suốt mọi ngày trong cùng trip (`409 PLACE_ALREADY_EXISTS`); `POST .../places/order` bắt buộc đủ tất cả stop đúng 1 lần (`400 PLACE_ORDER_MISMATCH`); `DELETE /v1/trips/:tripId` bắt buộc header `If-Match` (`428 IF_MATCH_REQUIRED`) và cascade xoá `itinerary_days` + `trip_memories`.

#### Luồng D — Media Bất Đồng Bộ: Presign + RabbitMQ + Sharp Worker (`src/modules/media/` + `src/worker.ts`)

```mermaid
sequenceDiagram
    participant C as Client
    participant API as MediaController / MediaService
    participant S3 as RustFS / R2 (S3)
    participant MQ as RabbitMQ
    participant W as Worker (src/worker.ts)

    C->>API: POST /v1/media/uploads (contentType, size <= 10MB)
    API-->>C: 201 { mediaId, uploadId, putUrl }
    C->>S3: PUT putUrl (upload binary trực tiếp, không qua API)
    C->>API: POST /v1/media/uploads/:mediaId/complete
    API->>S3: HeadObject (khớp size, contentType, ETag)
    API->>MQ: Publish job -> travelbag.media
    API-->>C: 200 { status: "pending" }
    MQ->>W: Consume job
    W->>S3: Download original (If-Match: ETag)
    W->>W: sharp strip EXIF GPS + tạo original, thumbnail.jpg (320px), feed.jpg (1280px)
    alt Thành công
        W->>S3: Upload 3 file sạch EXIF
        W->>MQ: ack (DB -> ready)
    else Lỗi tạm thời (lần 1..2)
        W->>MQ: Đẩy sang delay queue travelbag.media.retry + ack
    else Lỗi vĩnh viễn / quá 3 lần
        W->>MQ: Đẩy sang DLQ travelbag.media.failed + ack (DB -> failed)
    end
    C->>API: GET /v1/media/:mediaId (Signed GET URL TTL 5 phút)
```

- **Giảm tải cho API**: file ảnh không đi qua RAM/băng thông của NestJS API mà upload thẳng lên S3 bằng presigned URL.
- **An toàn quyền riêng tư**: `sharp` loại bỏ hoàn toàn EXIF (gồm tọa độ GPS) trên cả bản `original` lẫn 2 biến thể `thumbnail.jpg` và `feed.jpg`.

#### Luồng E — Friends, Memories, Notifications & Social (`friends`, `notifications`, `social`)
- **Friends**: lưu 1 document duy nhất cho mỗi cặp user với `pairId = SHA-256(sort(u1, u2))` chống trùng & crossed request; mọi thao tác accept/remove atomic theo `revision`.
- **Notifications**: collection `notifications` dùng `eventId` (SHA-256) chống tạo trùng khi retry; tự động fan-out từ friend request/accept, trip invitation, memory reaction, và social like/save/comment. Khi đọc inbox, service kiểm tra lại quyền truy cập trip/bạn bè/bài viết — nếu đã rời trip, huỷ kết bạn hoặc bài viết bị gỡ sẽ tự ẩn nội dung (`available: false`).
- **Social & Safety**: publish recap từ các `trip_memories` có ảnh `ready` (member chỉ đăng ảnh của mình, owner đăng được cả album); like/save/comment dùng optimistic retry + fan-out notification + best-effort phát event Kafka; `GET /v1/social/community/itineraries` gợi ý từ bạn bè và bài phổ biến (điểm `likes + 2*comments + 2*saves` trong 90 ngày); `PUT /v1/social/users/:id/block` ẩn bài tác giả bị chặn khỏi feed và phản ánh 1 chiều qua `isBlocked` ở `GET /v1/profiles/:id`; `POST /v1/social/events/batch` đẩy batch telemetry (`post_impression`, `post_open`, `post_dwell`) sang Kafka.

---

## 2. Chạy Test và CI (3 phút)

### 2.1 Unit Test & Test Xử Lý Bất Đồng Bộ (~1 phút)

```powershell
npm test
```
*(Muốn soi rõ riêng phần bất đồng bộ: `npx jest src/modules/media/media.processor.spec.ts src/modules/media/media.queue.spec.ts --verbose`)*

**Điểm nhấn khi nói với mentor:**
- **20 test suite / 230 unit test pass** (~5 giây, mock repository để ép được mọi nhánh lỗi khó tái hiện).
- **Test xử lý bất đồng bộ (Media Worker)**:
  - [media.processor.spec.ts](file:///d:/code/travelbag-api/src/modules/media/media.processor.spec.ts): tạo JPEG thật có nhúng **EXIF GPS** (`Make`, `GPSLatitudeRef`, `GPSLongitudeRef`) → chạy `sharp` thật → xác nhận cả 3 file (`original`, `thumbnail.jpg`, `feed.jpg`) đều **không còn EXIF** (`exif === undefined`) và trạng thái DB là `ready`. Test lỗi mạng tạm thời retry tới lần 3 → trả `'failed'` và đánh dấu `failed`; test mất lease và `SOURCE_CHANGED`/`INVALID_IMAGE`.
  - [media.queue.spec.ts](file:///d:/code/travelbag-api/src/modules/media/media.queue.spec.ts): xác nhận RabbitMQ channel `ack` khi `'done'`, đẩy `travelbag.media.retry` khi `'retry'`, đẩy DLQ `travelbag.media.failed` khi `'failed'`, và `nack` không requeue với JSON hỏng.
- **Test các module khác**: `itinerary` (optimistic lock, reorder, trùng `place.id` liên ngày), `profile`, `friends`, `trip-memories`, `places` (mock Google Places không gọi API thật trong CI), `notifications` (ẩn nội dung khi mất quyền/gỡ bài), `social` + `social-safety` + `behavior-events`, `ApiErrorFilter` (`E11000` → `409`), `UserThrottlerGuard` (`429`), `HealthService` & `MetricsService`.

### 2.2 E2E Test Phân Quyền Trên MongoDB Thật (~1 phút 15 giây)

```powershell
npm run test:e2e
```

**Điểm nhấn khi nói với mentor:**
- **2 suite / 44 test case pass** trong ~4 giây trên MongoDB thật ([setup-e2e.ts](file:///d:/code/travelbag-api/test/setup-e2e.ts) tự nạp `.env` khi chạy local và dùng env trên CI).
- [permissions.e2e-spec.ts](file:///d:/code/travelbag-api/test/permissions.e2e-spec.ts) (39 case map 1-1 bảng test của mentor):
  - **401** không token (20 route bảo vệ).
  - **404** người ngoài trip (đọc, sửa, xoá, member, stop, memory, invitation).
  - **403** `member` sửa trip/stop/start; `editor` xoá trip/đổi role/tạo link mời; `member` xoá memory người khác.
  - **409** hai request cùng version (trip, itinerary day, profile, friendship revision).
  - **400** reorder thiếu/trùng stop ID, validation profile (`INVALID_DISPLAY_NAME`, `INVALID_BIRTHDAY`).
  - **428** xoá trip thiếu `If-Match`; xoá đúng version → `204` và trip biến mất.
- [app.e2e-spec.ts](file:///d:/code/travelbag-api/test/app.e2e-spec.ts) (5 case): `/health`, `/health/kafka`, `/metrics`, auth flow, social feed, community itineraries, block user → `isBlocked: true`.

### 2.3 CI Xanh Trên GitHub Actions (~45 giây)

Mở [ci.yml](file:///d:/code/travelbag-api/.github/workflows/ci.yml) và tab Actions trên GitHub:
- Tự chạy khi `push` / `pull_request` trên Ubuntu + Node 22 + service container `mongo:7` (có healthcheck).
- Đủ 7 bước: `npm ci` → `npm run build` → `npx tsc --noEmit` → `npx eslint` → `npm test` → `npm run test:e2e` → `docker compose config -q`.

---

## 3. Số Liệu k6 và Điểm Nghẽn Tìm Được (4 phút)

### 3.1 Lệnh chạy lấy số liệu thật trên máy

```powershell
# Kịch bản 1: Ramp 50 -> 100 -> 200 VU gọi GET /v1/trips và /v1/trips/summaries
docker run --rm -i -v "${PWD}/load-test:/scripts" -e BASE_URL=http://host.docker.internal:5003 grafana/k6 run /scripts/trips-list.js

# Kịch bản 2: Ramp 50 -> 100 VU đọc itinerary của 1 trip lớn (14 ngày x 15 điểm dừng = 210 stops)
docker run --rm -i -v "${PWD}/load-test:/scripts" -e BASE_URL=http://host.docker.internal:5003 grafana/k6 run /scripts/itinerary-large-read.js

# Kịch bản 3: 10 editor ghi đồng thời vào cùng 1 itinerary day (kiểm chứng 409 + backoff/jitter)
docker run --rm -i -v "${PWD}/load-test:/scripts" -e BASE_URL=http://host.docker.internal:5003 grafana/k6 run /scripts/itinerary-concurrent-edit.js
```

### 3.2 Kết quả thực tế đã đo bằng k6 (`grafana/k6` trên Docker Compose local)

| Kịch bản | VU / Thời lượng | Tổng request & RPS | Error rate / Checks | Latency (`min / med / avg / p90 / p95 / max`) | Băng thông / Ghi chú |
| --- | --- | --- | --- | --- | --- |
| 1. `trips-list.js` (`GET /v1/trips` + `/summaries`, có index `members.userId`) | Ramp `50 → 100 → 200 VU` (`1m55.5s`) | **36,627 req** (**317.1 req/s**) | **0.00% lỗi**, **100% checks** (54,924/54,924) | `4.04ms` / `223.15ms` / `248.77ms` / `489.70ms` / **`522.43ms`** / `1.04s` | **258 MB** (~2.2 MB/s, ~14 KB/vòng) |
| 2a. `itinerary-large-read.js` (**Trước `.lean()`**, 14 ngày × 15 stops = 210 stops) | Ramp `50 → 100 VU` (`40.3s`) | **3,002 req** (**74.5 req/s**) | **0.00% lỗi**, **100% checks** (9,002/9,002) | `12.93ms` / `652.66ms` / `657.89ms` / `1.16s` / **`1.30s`** / `2.56s` | **312 MB** (`7.7 MB/s`, ~104 KB/req) |
| 2b. `itinerary-large-read.js` (**Sau `.lean()`**, cùng 210 stops) | Ramp `50 → 100 VU` (`40.4s`) | **4,283 req** (**106.0 req/s**, **+42.4%**) | **0.00% lỗi**, **100% checks** (12,845/12,845) | `9.39ms` / **`402.09ms`** / `426.28ms` / `861ms` / **`1.00s`** / `2.10s` | **444 MB** (`11 MB/s`); **-38.4% med**, **-23.1% p95** |
| 3a. `itinerary-concurrent-edit.js` (**Trước**: `sleep(0.02)` cố định) | `10 VU`, 50 shared iters (`4.0s`) | **475 req** (`119.6 req/s`) | **47/50 thành công** (3 VU starvation); **358 `409`** (~7.6/ghi) | `7.35ms` / `48.14ms` / `48.10ms` / `69.16ms` / **`73.43ms`** / `89.06ms` | Thundering herd do retry cùng nhịp |
| 3b. `itinerary-concurrent-edit.js` (**Sau**: Exponential Backoff + Jitter) | `10 VU`, 50 shared iters (`6.4s`) | **236 req** (`37.1 req/s`) | **50/50 thành công (✓ PASS)**; **116 `409`** (~2.3/ghi) | `5.77ms` / `20.22ms` / `28.99ms` / `69.05ms` / **`86.09ms`** / `154.19ms` | **-67.6% xung đột `409`**, **-50.3% request rác**, hết starvation |

### 3.3 Phân Tích Điểm Nghẽn Từ Số Liệu Thật (Cách Trình Bày Với Mentor)

> **Kết luận tổng quan:** Cả 2 kịch bản đều chứng minh hệ thống **ổn định (0 lỗi 500, 100% checks pass, 0 mất dữ liệu)**, đồng thời lộ rõ **2 điểm nghẽn điển hình thực tế** — một ở đường **đọc tải cao** và một ở đường **ghi tranh chấp cao**:

1. **Đường đọc tải cao (`trips-list.js`, 200 VU) — Payload lớn & Single-process Event Loop (`p95 = 522.43 ms` vs ngưỡng `500 ms`)**:
   - **Số liệu**: **36,627 req (317.1 req/s)**, **0% lỗi**, `min = 4.04 ms`, `med = 223.15 ms`, `p(90) = 489.7 ms`, nhưng `p(95) = 522.43 ms` vượt nhẹ `+22.4 ms` ở đỉnh 200 VU; tổng payload trả về **258 MB (~2.2 MB/s, ~14.1 KB/vòng lặp)**.
   - **Nguyên nhân**:
     - `GET /v1/trips` chạy 2 query (`trips` + toàn bộ `itinerary_days` theo `tripIds`) và serialize JSON lớn cho mọi trip.
     - 1 process Node.js duy nhất vừa verify JWT HS256 vừa hydrate đầy đủ Mongoose `Document` (kèm change-tracking) cho đường read-only làm bão hòa CPU event loop ở 200 VU.
   - **Hướng tối ưu**: dùng `.lean()` cho query read-only (`listForUser`, `findByTripIds`), bật HTTP `compression` (gzip), màn Home chỉ gọi `GET /v1/trips/summaries` + thêm phân trang cho `/v1/trips`, và scale ngang nhiều replica `api` khi lên production.
2. **Đọc itinerary lớn (`itinerary-large-read.js`, 14 ngày × 15 stops = 210 stops, 100 VU) — Subdocument Hydration & Payload 104 KB/req**:
   - **Thực nghiệm Before → After áp dụng `.lean()`** (chỉ bật cho đường đọc nóng `TripsRepository.listForUser/findVisible`, `ItineraryRepository.findByTrip/findByTripIds`, `SocialRepository.list/getFeedPosts/findCommunityByAuthors`):
     - Trước `.lean()`: **74.5 req/s** (`3,002` req), `med = 652.66 ms`, `avg = 657.89 ms`, `p(95) = 1.30 s` (`312 MB`, `7.7 MB/s`).
     - Sau `.lean()`: **106.0 req/s (+42.4% throughput, `4,283` req)**, `med = 402.09 ms` (**-38.4%**), `avg = 426.28 ms` (**-35.2%**), `p(95) = 1.00 s` (**-23.1%**), `0.00%` lỗi (`12,845/12,845` checks pass).
   - **Điểm nghẽn tầng tiếp theo**: sau khi cắt chi phí hydrate 210 subdocument, lưu lượng đạt **444 MB trong 40s (~11 MB/s, ~104 KB JSON chưa nén/req)** trên 1 container Node.js → bước tiếp theo ở production là bật `gzip/brotli` tại Reverse Proxy (nén ~104 KB → ~10 KB) + scale ngang nhiều replica API.
3. **Đường ghi tranh chấp cao (`itinerary-concurrent-edit.js`, 10 VU cùng 1 ngày) — Hot-Document Contention & Thundering Herd**:
   - **Số liệu**: độ trễ từng HTTP request rất thấp (`avg = 48.1 ms`, `p(95) = 73.43 ms`), **0 lỗi 500**, toàn bộ 358 phản hồi lỗi HTTP chính là **358 lần `409 ITINERARY_VERSION_CONFLICT`** (khớp đúng 1-1: `358 / 358`), **47/50 lần ghi thành công**, **0 lost updates**. Tuy nhiên 3/50 vòng lặp chạm giới hạn 25 lần retry và `iteration p(95)` tăng lên `1.70 s`.
   - **Nguyên nhân**:
     - Cả 10 VU cùng tranh ghi trên **1 document `itinerary_day` duy nhất** (hot document): mỗi phiên bản chỉ cho đúng 1 VU thắng, 9 VU còn lại nhận `409` → trung bình **~7.6 lần `409` cho mỗi lần ghi thành công**.
     - Client k6 retry với thời gian chờ cố định `sleep(0.02)` (20 ms, không có jitter) tạo hiệu ứng **thundering herd / livelock** khiến 3 VU bị đói lượt (starvation) vượt quá 25 lần thử.
   - **Thực nghiệm Before → After (`itinerary-concurrent-edit.js`, 10 VU cùng 1 ngày)**:

     | Chỉ số | Trước (`sleep(0.02)` cố định) | Sau (**Exponential Backoff + Jitter**) | Thay đổi |
     | --- | --- | --- | --- |
     | Ghi thành công | `47 / 50` (3 VU starvation) | **`50 / 50`** (**✓ 100% pass**) | Hết starvation |
     | Số lần xung đột `409` | `358` (~7.6 lần/ghi) | **`116`** (~2.3 lần/ghi) | **-67.6%** |
     | Tổng HTTP requests | `475` req | **`236`** req | **-50.3% request rác** |
     | HTTP latency (`med / avg / p95`) | `48.14ms / 48.10ms / 73.43ms` | **`20.22ms / 28.99ms / 86.09ms`** | **-58% median latency** |
     | Thời gian chạy tổng (wall-clock) | `4.0s` | `6.4s` | Trade-off giãn nhịp |

   - **Vì sao thêm độ trễ backoff + jitter lại giảm được 409 & HTTP request (nói với mentor)**:
     - Mỗi `version` của `itinerary_day` chỉ cho đúng 1 request thắng; khi retry với `sleep(0.02)` cố định, 9 VU còn lại cùng quay lại đúng 1 nhịp (thundering herd) nên liên tục đâm vào nhau tạo ra 358 lần `409` vô ích.
     - Với **exponential backoff + random jitter** (`Math.min(0.4, 0.015 * 1.6^attempt) * (0.5 + random)`), các VU tự tản ra nhiều mốc thời gian khác nhau nên khi quay lại xác suất ghi thành công ngay lần đầu tăng vọt → **đổi nhẹ thời gian chạy tổng (`4.0s → 6.4s`) để giảm 67.6% xung đột `409`, cắt một nửa request rác vào DB, hạ median latency 58% và đạt 50/50 ghi thành công**.
     - Phía backend: nhờ đã tách `itinerary_days` theo từng ngày nên sửa **khác ngày** không tranh chấp; nếu cần cộng tác mật độ cực cao trong cùng 1 ngày (kiểu Google Docs), chuyển từ replace mảng sang atomic `$push` hoặc CRDT/OT.
4. **Vai trò của index `members.userId`**:
   - Nhờ multikey index `members.userId` + `ownerId + updatedAt`, MongoDB dùng `IXSCAN` giữ được `317 req/s` và `0%` timeout ở 200 VU; nếu bỏ index này sẽ rơi về `COLLSCAN` làm p95 tăng vọt theo kích thước bảng.

### 3.4 Trade-off Của Các Cách Tối Ưu (Dùng Khi Mentor Hỏi Vặn)

| Cách tối ưu | Được gì | Trade-off (đánh đổi gì) |
| --- | --- | --- |
| **1. `.lean()` trên đường đọc** | Giảm 30–50% CPU & GC nhờ bỏ Mongoose Document hydration | Mất method Mongoose (`.save()`, virtuals, getters/defaults); chỉ dùng an toàn cho đường read-only và mapper phải xử lý field thiếu/`undefined` cẩn thận |
| **2. Bật HTTP `compression` (gzip/brotli)** | Giảm ~85–90% băng thông mạng (104 KB → ~10 KB), nhanh rõ rệt trên mạng 4G/mobile | Tốn thêm CPU nén trên API (hoặc tốt nhất đẩy lên Reverse Proxy/CDN như Nginx/Cloudflare thay vì nén trong Node.js event loop) |
| **3. Conditional GET (`If-None-Match` → `304`)** | 0 KB body khi lịch trình chưa đổi, giảm mạnh mạng & serialize | Server vẫn phải truy vấn DB để đọc `version` mới nhất (chưa giảm DB read nếu không kèm Redis cache), và client mobile phải tự quản lý local cache đi kèm `ETag` |
| **4. Lazy-load từng ngày (`GET .../days/:dayId`)** | Giảm payload lần mở đầu từ 104 KB xuống vài KB | Tăng số HTTP request (nhiều round-trip hơn khi user lướt qua nhiều ngày), UI mobile phức tạp hơn (loading từng tab ngày, mất tìm kiếm toàn trip phía client) |
| **5. Exponential Backoff + Random Jitter** | Giảm 67.6% xung đột `409`, giảm 50.3% request rác, hết starvation (`50/50`) | Tăng tổng thời gian hoàn thành (wall-clock `4.0s → 6.4s`, `iteration p95` tăng lên `3.93s`) vì client chủ động chờ giãn nhịp |
| **6. Thêm index (`members.userId`)** | Đọc danh sách trip chuyển từ `COLLSCAN` sang `IXSCAN`, giữ p95 ổn định ở 200 VU | Tốn thêm RAM/disk lưu index và chậm nhẹ mỗi thao tác ghi (`INSERT`/`UPDATE` mảng `members` phải cập nhật multikey index) |

---

## 4. Một Quyết Định Thiết Kế, Các Phương Án Đã Cân Nhắc và Lý Do Chọn (4 phút)

### 4.1 Quyết định trọng tâm để trình bày sâu (3 phút): **Tách collection `itinerary_days` + Optimistic Locking thủ công (`version` / `ETag` / `If-Match`)**

**Bối cảnh bài toán:**
TravelBag là app lên lịch trình nhóm — nhiều thành viên (`owner`, `editor`) cùng mở và chỉnh sửa một chuyến đi nhiều ngày song song trên mobile (mạng không ổn định, hay retry). Yêu cầu vừa phải giữ đúng HTTP contract (`version`, `ETag`, `If-Match`, `409 + currentVersion`) cho app React Native, vừa tránh ghi đè mất dữ liệu của nhau.

**Các phương án đã cân nhắc:**

| Phương án | Cách làm | Ưu điểm | Nhược điểm (vì sao loại / chọn) |
| --- | --- | --- | --- |
| **Phương án 1 (Loại)** | Nhúng toàn bộ `days[].places[]` vào 1 document `trips` dùng chung 1 `version` | Đọc trip chỉ cần 1 query Mongo | Hai người sửa **Ngày 1** và **Ngày 3** cùng lúc vẫn đạp `409` vào nhau; mỗi lần thêm 1 stop phải ghi đè cả document trip lớn; dễ chạm giới hạn kích thước document khi lịch trình dài |
| **Phương án 2 (Loại)** | Dùng `__v` mặc định của Mongoose hoặc Pessimistic Locking (khóa dòng / distributed lock) | Ít code hơn nếu dùng `__v` | `__v` của Mongoose không tăng nhất quán cho mọi kiểu update và không khớp contract `version`/`ETag` của app RN; còn Pessimistic Lock rất dễ kẹt khóa (deadlock/stale lock) khi client mobile rớt mạng giữa chừng |
| **Phương án 3 (Chọn)** | Tách `itinerary_days` theo `(tripId, dayId)` có `version` riêng; ghi atomic bằng `findOneAndUpdate({ tripId, dayId, version: expectedVersion }, { $set, $inc: { version: 1 } })`; `EtagInterceptor` + `@IfMatch()` tập trung | Giảm bán kính xung đột xuống mức **từng ngày**; đảm bảo atomic tại MongoDB (0 lost updates); giữ nguyên 100% JSON & header contract cho app RN; chứng minh trực tiếp bằng k6 | Đọc full trip cần thêm 1 batch query `findByTripIds` (đã bù bằng index `tripId + dayNumber` và endpoint `/v1/trips/summaries`) |

**Kết luận ngắn gọn chốt ý:**
> "Việc tách `itinerary_days` kết hợp optimistic locking thủ công giúp tối ưu trực tiếp cho kịch bản cộng tác nhóm — đổi một chi phí đọc rất nhỏ lấy khả năng chỉnh sửa song song theo ngày và đảm bảo toàn vẹn dữ liệu ở mức atomic."

---

### 4.2 Các quyết định phụ & Lý do cắt ngoài phạm vi (1 phút — dùng chốt ý & trả lời Q&A)

1. **Mongoose + Repository tự viết thay vì Prisma**:
   - Dữ liệu có nhiều subdocument lồng nhau (`places[]`, `comments[]`, `photos[]`, `reactions[]`) và cần `findOneAndUpdate` có điều kiện `version` + `$inc` atomic. Repository bọc `Model<T>` giúp Service hoàn toàn độc lập với Mongoose và dễ mock unit test.
2. **1 ứng dụng NestJS, 2 entrypoint (`src/main.ts` + `src/worker.ts`) thay vì Monorepo `apps/`**:
   - Dùng chung codebase, schema, config, `node_modules` nhưng vẫn chạy tách biệt thành 2 container `api` và `worker` trong `docker-compose.yml` (`node dist/main` và `node dist/worker`) mà không gánh độ phức tạp bảo trì monorepo khi mới có 1 consumer.
3. **404 cho người ngoài trip thay vì 403**:
   - Chống dò sự tồn tại của `tripId` (IDOR / resource enumeration), giữ đúng hợp đồng của backend v1.
4. **Vì sao cắt các phần ngoài phạm vi**:
   - **Bỏ Google OAuth** (chỉ giữ `GET /v1/auth/google/config` trả `{ enabled: false }`): app RN tự ẩn nút Google khi `enabled=false`, tiết kiệm thời gian cấu hình OAuth credentials mà không làm vỡ UI.
   - **Bỏ `/v1/photos` legacy**: app hiện chỉ dùng luồng presigned `/v1/media`, giữ 1 luồng upload duy nhất để kiến trúc sạch và rõ ràng.
   - **Không port `GET /v1/feed` & hạ tầng Kafka/ClickHouse**: đó là trách nhiệm của `FeedService` và `UserBehaviorService` tách biệt; repo này chỉ giữ đúng ranh giới bằng `POST /v1/social/posts/batch` (cho FeedService hydrate), Kafka producer (`POST /v1/social/events/batch`) và `/health/kafka`.

---

## 5. 3 Việc Ưu Tiên Tiếp Theo và Vì Sao (2 phút)

1. **Triển khai Push Notification Worker thật (FCM) thay cho stub `204`**:
   - **Hiện trạng**: đã có bảng `notifications` fan-out đầy đủ từ friends/trip/memories/social và endpoint `/v1/push-devices` trả `204` giữ contract.
   - **Vì sao ưu tiên #1**: tác động trực tiếp nhất tới trải nghiệm người dùng mobile — hiện user phải mở app mới thấy inbox; có FCM worker (tách queue riêng, retry có backoff, dọn token hết hạn) mới có thông báo realtime khi đóng app.
2. **Chuyển Rate Limiter & cache nóng sang Redis (Distributed Store)**:
   - **Hiện trạng**: `@nestjs/throttler` đang lưu counter trong RAM của từng process API.
   - **Vì sao ưu tiên #2**: khi deploy production chạy nhiều replica API phía sau Load Balancer, in-memory rate limit sẽ bị nhân quota theo số instance (`60/phút` × N instance). Dùng Redis storage đảm bảo quota `trip-sharing`/`photo-upload` nhất quán toàn cụm và có thể dùng chung để cache `google_place_cache` nóng giảm tải cho MongoDB.
3. **Nâng cấp Observability (OpenTelemetry Tracing + Cảnh báo DLQ + Grafana Dashboard)**:
   - **Hiện trạng**: đã có `/health`, `/health/kafka` và Prometheus `/metrics` (`travelbag_http_request_duration_seconds`, `travelbag_http_requests_total`, `travelbag_behavior_events_*`).
   - **Vì sao ưu tiên #3**: khi vận hành thật, cần `correlationId` / OpenTelemetry trace xuyên suốt từ HTTP request → RabbitMQ → Media Worker và cảnh báo tự động khi `travelbag.media.failed` (DLQ) có message tồn đọng hoặc p95 vượt ngưỡng, giúp phát hiện sự cố trước khi người dùng báo lỗi.

---

## 6. Bộ Hỏi Đáp Nhanh (2 phút) & Đối Chiếu 5 Tiêu Chí Đánh Giá

### Đối chiếu 5 tiêu chí mục 11

| Tiêu chí | Bằng chứng trong repo |
| --- | --- |
| 1. Clone về máy khác, `docker compose up` là lên không sửa tay | `docker-compose.yml` đủ 5 service (`mongo`, `rabbitmq`, `s3`, `api`, `worker`) có sẵn env mặc định + healthcheck; `R2Service` tự tạo bucket `travelbag-media` và dùng `R2_PUBLIC_ENDPOINT` (`http://localhost:9000`) |
| 2. Test phân quyền & test bất đồng bộ pass, CI xanh | 20 suite / 230 unit test (gồm EXIF GPS + retry + DLQ), 2 suite / 44 e2e test trên Mongo thật, `.github/workflows/ci.yml` xanh |
| 3. Có số liệu load test k6 & giải thích điểm nghẽn | `load-test/trips-list.js` (50→200 VU) & `load-test/itinerary-concurrent-edit.js` |
| 4. Code đúng cấu trúc NestJS, 0 comment, controller mỏng | 4 lớp `Controller → Service → Repository → Schema`, kiểm tra 0 comment trong toàn bộ `src/**/*.ts`, toàn bộ business logic nằm ở Service |
| 5. Giải thích được quyết định thiết kế & phần cắt phạm vi | Mục 4 ở trên |

### Câu hỏi dự phòng hay gặp
- **Hỏi: Nếu `worker` đang xử lý ảnh mà bị crash giữa chừng thì sao?**
  - *Đáp*: Job dùng cơ chế **lease có thời hạn** (`leaseId`, `leaseExpiresAt`) trong `media_assets` và manual `ack` của RabbitMQ. Nếu worker chết trước khi `ack`, RabbitMQ giao lại message và worker khác claim lại sau khi hết lease; kết quả ghi theo `processedPrefix` chứa `leaseId` nên không ghi đè chéo.
- **Hỏi: Nếu Kafka không chạy local thì like/comment bài viết có bị lỗi 500/503 không?**
  - *Đáp*: Không. Các thao tác nghiệp vụ social (`like`, `save`, `comment`, `block`, `report`) gọi `BehaviorEventsPublisher.publishBestEffort()` nên business action luôn thành công; chỉ endpoint telemetry chuyên dụng `POST /v1/social/events/batch` mới trả `503 EVENT_PUBLISH_UNAVAILABLE` để client retry đúng batch với cùng `eventId`.
- **Hỏi: Vì sao dùng RustFS thay cho MinIO trong `docker-compose.yml`?**
  - *Đáp*: MinIO đã gỡ image community mới khỏi Docker Hub; RustFS tương thích hoàn toàn chuẩn S3 API, dùng chung `@aws-sdk/client-s3` với Cloudflare R2 khi lên production mà không đổi dòng code nào.
