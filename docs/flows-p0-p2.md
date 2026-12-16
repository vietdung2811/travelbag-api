# Luồng hoạt động chi tiết Backend TravelBag (P0 → P2)

Tài liệu mô tả đầy đủ kiến trúc, luồng xử lý và cơ chế đảm bảo dữ liệu cho toàn bộ các tính năng đã triển khai từ **P0 → P2** trong `travelbag-api` (NestJS + TypeScript + MongoDB + RabbitMQ + R2/RustFS + Google Places).

---

## 1. Kiến trúc tổng thể & Request Lifecycle

Ứng dụng dùng mô hình **1 codebase, 2 entrypoint**:
- **API HTTP (`src/main.ts`)**: nhận request dưới prefix `/v1`, phục vụ Swagger tại `/docs`.
- **Media Worker (`src/worker.ts`)**: chạy độc lập qua `NestFactory.createApplicationContext(AppModule)`, chỉ lắng nghe RabbitMQ để xử lý ảnh nền.

Mọi module nghiệp vụ tuân theo kiến trúc 4 lớp: `Controller (mỏng) → Service (nghiệp vụ) → Repository (Mongoose) → Schema`.

```mermaid
flowchart LR
    Client["Client / Swagger / Mobile RN"] --> MW["cookieParser + CORS"]
    MW --> JWT["JwtAuthGuard (Global)"]
    JWT -->|"Thiếu/sai token"| E401["401 UNAUTHORIZED"]
    JWT -->|"@Public() hoặc hợp lệ"| TAG["TripAccessGuard (Route trip)"]
    TAG -->|"Không phải thành viên"| E404["404 TRIP_NOT_FOUND (Chống IDOR)"]
    TAG -->|"Sai @TripRoles"| E403["403 TRIP_OWNER_REQUIRED / TRIP_EDIT_FORBIDDEN"]
    TAG -->|"Hợp lệ (gắn request.trip)"| VP["ValidationPipe (Global)"]
    VP -->|"Sai DTO"| E400["400 VALIDATION_FAILED"]
    VP --> CTRL["Controller"]
    CTRL --> SVC["Service"]
    SVC --> REPO["Repository → MongoDB / S3 / RabbitMQ / Google"]
    SVC -->|"Ném ApiError"| FILTER["ApiErrorFilter (JSON lỗi thống nhất)"]
    SVC --> ETAG["EtagInterceptor (gắn header ETag theo version)"]
    ETAG --> RES["HTTP Response"]
```

### Quy ước xuyên suốt
- **Global Auth mặc định đóng**: `JwtAuthGuard` đăng ký qua `APP_GUARD`; chỉ route gắn `@Public()` mới truy cập ẩn danh.
- **Validation nghiêm ngặt**: `ValidationPipe` bật `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`.
- **Format lỗi duy nhất (`ApiErrorFilter`)**: `{ code, message, errors?, currentVersion? }`.
- **ETag tự động (`EtagInterceptor`)**: response nào có trường `version > 0` sẽ tự động được gắn header `ETag: "<version>"`.

---

## 2. Phase P0 — Nền tảng, Auth, Trip, Phân quyền & Itinerary

### 2.1 Auth & Refresh Token Rotation (`src/modules/auth/`)

```mermaid
sequenceDiagram
    participant C as Client
    participant A as AuthController / AuthService
    participant DB as MongoDB (users, refresh_sessions)

    C->>A: POST /v1/auth/register hoặc /login (email, password)
    A->>DB: Chuẩn hóa email lowercase, hash/so khớp bcrypt (salt 10)
    A->>DB: Lưu session với SHA-256(refreshToken) + expiresAt (7 ngày)
    A-->>C: JSON { user, accessToken (15p) } + HttpOnly Cookie travelbag_refresh

    C->>A: POST /v1/auth/refresh (gửi cookie travelbag_refresh)
    A->>DB: Verify JWT (type=refresh) & tìm tokenHash chưa revoked, chưa hết hạn
    A->>DB: Revoke session cũ (revokedAt = now) + tạo session mới (Rotate)
    A-->>C: Cặp accessToken + refresh cookie mới

    C->>A: POST /v1/auth/logout
    A->>DB: Đánh dấu revokedAt = now cho tokenHash hiện tại
    A-->>C: 204 No Content + xóa cookie
```

- **Chống lộ token trong DB**: `refresh_sessions` chỉ lưu `SHA-256(refreshToken)`, không lưu raw token.
- **Rotation**: mỗi lần refresh đều hủy session cũ; nếu token cũ bị dùng lại sẽ nhận `401 INVALID_REFRESH_TOKEN`.
- **Google OAuth**: đã cắt khỏi phạm vi; `GET /v1/auth/google/config` trả `{ enabled: false }` để app mobile tự ẩn nút đăng nhập Google.

---

### 2.2 Phân quyền theo Trip & Chống IDOR (`TripAccessGuard`)

1. Guard đọc `userId` từ `request.user` và `tripId` từ route params.
2. Truy vấn `TripsRepository.findVisible(userId, tripId)` theo điều kiện `{ id: tripId, $or: [{ ownerId: userId }, { 'members.userId': userId }] }` (dùng index `ownerId` và `members.userId`).
3. **Không tìm thấy** (trip không tồn tại hoặc user không thuộc trip) → trả **`404 TRIP_NOT_FOUND`** để kẻ xấu không dò được ID trip tồn tại.
4. **Tìm thấy** → gắn `request.trip = trip` để Service tái sử dụng (chỉ đọc DB 1 lần).
5. Kiểm tra metadata `@TripRoles(...)`:
   - Route chỉ cho Owner mà Editor/Member gọi → **`403 TRIP_OWNER_REQUIRED`**.
   - Route cho Owner/Editor mà Member gọi → **`403 TRIP_EDIT_FORBIDDEN`**.

---

### 2.3 Trip CRUD, Lifecycle & Optimistic Concurrency (`src/modules/trips/`)

- **Tạo trip (`POST /v1/trips`)**: Client tự sinh `id`, server validate danh sách ngày, khởi tạo `status: "draft"`, `version: 1`, tạo document `trips` và ghi các ngày tương ứng vào collection `itinerary_days`.
- **Sửa trip (`PATCH /v1/trips/:tripId`)**:
  - Trip đã `completed` bị khóa sửa (`403 TRIP_EDIT_FORBIDDEN`).
  - `Editor` không được đổi tên, ngày đi, số ngày hoặc điểm đến (`403 TRIP_DETAILS_OWNER_ONLY`).
  - Update atomic bằng `findOneAndUpdate({ id, version: expectedVersion }, { $set, $inc: { version: 1 } })`. Nếu lệch version → **`409 TRIP_VERSION_CONFLICT`** kèm `currentVersion`.
- **Vòng đời (`draft → active → completed`)**:
  - `POST /v1/trips/:tripId/start`: chỉ chạy từ `draft`; hỗ trợ `shiftToToday` để dời `startDate` và toàn bộ `date` của các ngày trong `itinerary_days`.
  - `POST /v1/trips/:tripId/complete`: chỉ chạy từ `active`.
- **Xóa trip (`DELETE /v1/trips/:tripId`)**:
  - Chỉ `Owner`; bắt buộc gửi header `If-Match: "<version>"` (thiếu trả **`428 IF_MATCH_REQUIRED`**).
  - Xóa atomic theo `{ id, ownerId, version }` rồi xóa cascade toàn bộ `itinerary_days` và `trip_memories` thuộc trip.

---

### 2.4 Thành viên & Link mời (`trip-sharing.service.ts`)

- **Mời bằng email (`POST /v1/trips/:tripId/members`)**: chỉ Owner, kiểm tra tài khoản tồn tại (`404 USER_NOT_FOUND`), chống trùng (`409 MEMBER_ALREADY_EXISTS`), giới hạn 100 người/trip (`409 TRIP_FULL`).
- **Đổi vai trò (`PATCH /v1/trips/:tripId/members/:memberId`)**: chỉ Owner, đổi giữa `editor` và `member`.
- **Xóa thành viên / Tự rời trip (`DELETE /v1/trips/:tripId/members/:memberId`)**:
  - Owner không thể tự rời (`400 OWNER_CANNOT_LEAVE`).
  - Thành viên chỉ tự rời được chính mình; Owner xóa được mọi thành viên và **tự động thu hồi link mời đang hoạt động** để người bị xóa không dùng link cũ vào lại.
- **Link mời 7 ngày (`POST/DELETE /v1/trips/:tripId/invitation`, `GET /v1/invitations/:token`, `POST /v1/invitations/:token/join`)**:
  - Sinh token 32 byte ngẫu nhiên (hex 64 ký tự), chỉ lưu `SHA-256(token)` + `expiresAt` vào `trip.invitation`.
  - Mọi cập nhật thành viên/link mời đều đi qua `updateWithVersion` để tránh ghi đè đồng thời.

---

### 2.5 Itinerary theo ngày & Sửa đồng thời (`itinerary.service.ts`)

```mermaid
sequenceDiagram
    participant U1 as User A (Editor)
    participant U2 as User B (Owner)
    participant API as ItineraryService
    participant DB as MongoDB (itinerary_days)

    Note over DB: Day 1 đang ở version = 1
    U1->>API: Reorder/Add stop (expectedVersion: 1)
    U2->>API: Reorder/Add stop (expectedVersion: 1)
    API->>DB: findOneAndUpdate({ tripId, dayId, version: 1 }, { $set: { places }, $inc: { version: 1 } })
    DB-->>API: User A khớp → cập nhật thành công (version = 2)
    API-->>U1: 200 OK (version: 2)
    API->>DB: findOneAndUpdate({ tripId, dayId, version: 1 }, ...)
    DB-->>API: User B không khớp (hiện tại là 2) → null
    API-->>U2: 409 ITINERARY_VERSION_CONFLICT { currentVersion: 2 }
```

- **Tách collection `itinerary_days`** với unique index `(tripId, dayId)`: mỗi ngày có `version` riêng → 2 người sửa **2 ngày khác nhau** hoàn toàn không xung đột.
- **Thêm / Sửa / Xóa điểm dừng**: kiểm tra trip chưa `completed`, validate khoảng giờ `startTime < endTime`, tự đánh lại `position` từ `0` khi xóa.
- **Sắp xếp lại (`POST /v1/trips/:tripId/days/:dayId/places/order`)**: đối chiếu tập `placeIds` gửi lên với tập stop hiện có của ngày; nếu thiếu, thừa hoặc trùng → chặn ngay **`400 PLACE_ORDER_MISMATCH`** kèm danh sách ID sai.

---

## 3. Phase P1 — Profile, Friends, Trip Invitations & Memories

### 3.1 Profile (`src/modules/profile/`)
- **Private (`GET /v1/profile`)** vs **Public (`GET /v1/profiles/:id`)**: bản công khai ẩn hoàn toàn `email`, `birthday`, `version`, `hometownPlaceId`.
- **Cập nhật (`PUT /v1/profile`)**:
  - Validate `displayName` (1–60 ký tự, không ký tự điều khiển → `400 INVALID_DISPLAY_NAME`), `bio` ≤ 300, `hometown` ≤ 100, `birthday` `YYYY-MM-DD` từ `1900-01-01` tới hôm nay (`400 INVALID_BIRTHDAY`).
  - Optimistic lock bằng `profileVersion` (`findOneAndUpdate({ _id, profileVersion }) + $inc`) → lệch trả **`409 PROFILE_CONFLICT`**.
  - **Tích hợp P2**: xác thực `avatarPhotoId` qua `MediaService.read` (chỉ gắn được ảnh đã `ready` thuộc chính user) và xác thực `hometownSelection.providerPlaceId` qua `PlacesService.resolveHometown`. Khi đọc profile, tự ký `avatarUrl` và resolve nhãn quê quán + cờ `hometownRequiresGoogleAttribution`.

### 3.2 Friends (`src/modules/friends/`)
- **Chống trùng & crossed request**: collection `friendships` dùng khóa duy nhất `pairId = SHA-256(sort(userA, userB))`. Nếu A và B gửi lời mời cho nhau cùng lúc, chỉ tồn tại đúng 1 document.
- **Tìm kiếm (`GET /v1/friends/search?email=`)**: khớp chính xác email, loại chính mình, **không trả email** trong response (chỉ trả `displayName` hoặc phần trước `@`).
- **Concurrency bằng `revision`**: mọi thao tác `POST /accept` (chỉ người nhận mới được accept → `403 FRIEND_RECIPIENT_REQUIRED`) và `DELETE` (hủy/từ chối/xóa bạn) đều so khớp atomic theo `revision`, sai trả **`409 FRIEND_CHANGED`**.
- **Tích hợp P2**: `GET /v1/friends/:otherId/avatar` trả signed avatar URL; tạo/chấp nhận lời mời tự fan-out thông báo sang `NotificationsService`.

### 3.3 Friend Trip Invitations (`friend-trip-invitations.service.ts`)
- Chỉ **Owner** gửi được (`POST /v1/trips/:tripId/friend-invitations/:recipientId`), và người nhận phải là **bạn bè đã `accepted`** (`403 FRIEND_REQUIRED`).
- `id = SHA-256([tripId, senderId, recipientId])` + trường `round`:
  - Gửi lại khi lời mời đang chờ chỉ gia hạn thêm 7 ngày và giữ nguyên `round` (không spam thông báo trùng).
  - Gửi lại sau khi hết hạn/bị xóa sẽ tạo `round` mới và phát thông báo mới.
- **Accept (`POST /v1/trip-invitations/:id/accept`)**: kiểm tra còn hạn, chưa đầy 100 người (`409 TRIP_FULL`), cập nhật danh sách thành viên atomic theo `trip.version`, rồi đánh dấu `accepted: true` (nếu đã là thành viên thì idempotent trả `{ tripId }`).

### 3.4 Memories / Check-ins (`trip-memories.service.ts`)
- Tách collection `trip_memories` (index `tripId + createdAt`, `authorId`), giới hạn 1.000 memory/trip (`400 ALBUM_FULL`).
- **Hỗ trợ 4 chế độ check-in**: không gắn địa điểm (`note`/`photo`), gắn `stopId` trong lịch trình, gắn `place.providerPlaceId` từ Places cache (`400 PLACE_UNAVAILABLE` nếu không có trong cache), hoặc chỉ gắn `location`.
- **Idempotency & chống trùng**:
  - `id` do client sinh: gửi lại cùng `id` + cùng nội dung trả về bản ghi cũ; khác nội dung trả **`409 MEMORY_ID_CONFLICT`**.
  - Quick check-in (không ảnh) tại cùng 1 `stopId` của cùng user chỉ tạo 1 bản ghi.
- **Tính `onSite`**: đo khoảng cách Haversine giữa vị trí chụp và tọa độ stop/cached place; `onSite = true` nếu ≤ `max(150 m, accuracyMeters)`.
- **Reactions & Quyền xóa**:
  - `PUT /:memoryId/reaction` hỗ trợ `❤️`, `😂`, `😍` (hoặc `null` để bỏ), phân trang danh sách người thả reaction theo cursor (tối đa 50/trang), tự fan-out `memory_reaction` cho tác giả memory.
  - `DELETE /:memoryId`: chỉ tác giả hoặc Owner của trip (`403 MEMORY_DELETE_FORBIDDEN`).

---

## 4. Phase P2 — Media, Places & Notifications

### 4.1 Media Pipeline, RabbitMQ Worker & Sharp (`src/modules/media/`, `src/worker.ts`)

```mermaid
sequenceDiagram
    participant C as Client
    participant API as MediaController / MediaService
    participant S3 as Cloudflare R2 / RustFS
    participant DB as MongoDB (media_uploads)
    participant RMQ as RabbitMQ (media / retry / dlq)
    participant W as Worker (MediaProcessor + Sharp)

    C->>API: POST /v1/media/uploads (contentType, size)
    API->>API: Validate MIME (JPEG/PNG/WebP) & size ≤ 10MB
    API->>S3: Tạo Presigned PUT URL (TTL 10 phút)
    API->>DB: Tạo record status = uploading
    API-->>C: { mediaId, uploadId, putUrl, requiredHeaders }

    C->>S3: PUT file ảnh trực tiếp lên Storage
    C->>API: POST /v1/media/uploads/:mediaId/complete (uploadId)
    API->>S3: HeadObject kiểm tra tồn tại, đúng size, contentType, ETag
    API->>DB: Chuyển status = pending + lưu sourceETag
    API->>RMQ: Publish { mediaId, ownerId } → travelbag.media
    API-->>C: { mediaId, status: pending }

    RMQ->>W: Consume message (prefetch 1, noAck: false)
    W->>DB: claim() atomic bằng leaseId (2p) + $inc attempts
    W->>S3: Download ảnh gốc với IfMatch: sourceETag
    W->>W: Sharp rotate() + strip toàn bộ EXIF/GPS + sinh original, thumbnail (320px), feed (1280px)
    W->>S3: Upload 3 file dưới photos/<ownerHash>/<mediaId>/processed/<leaseId>/
    W->>DB: markReady(width, height, processedPrefix)
    W->>RMQ: channel.ack(message)

    C->>API: GET /v1/media/:mediaId
    API->>S3: Ký Signed GET URL (TTL 5 phút) cho original, thumbnail, feed
    API-->>C: { id, url, thumbnailUrl, feedUrl, expiresAt, processingStatus: ready }
```

#### Cơ chế Retry có delay & Dead-Letter Queue (DLQ)
- **Lỗi không thể phục hồi** (`InvalidImageError` ảnh hỏng/quá 40MP, hoặc `StoredObjectChangedError` file bị đổi sau complete): đánh dấu `status = failed` ngay, đẩy vào `travelbag.media.failed` và `ack`.
- **Lỗi tạm thời** (mạng/S3 gián đoạn):
  - Nếu `attempts < 3`: gọi `release(mediaId, leaseId)` trả về `pending`, đẩy message sang queue delay **`travelbag.media.retry`** (`x-message-ttl: 5000ms`, `x-dead-letter-routing-key: travelbag.media`) rồi `ack` bản gốc → sau 5 giây RabbitMQ tự chuyển lại về queue chính để thử lại.
  - Nếu `attempts >= 3`: đánh dấu `status = failed` (`PROCESSING_FAILED`), đẩy sang **`travelbag.media.failed`** (DLQ) rồi `ack`.
- **Xóa ảnh (`DELETE /v1/media/:mediaId`)**: đánh dấu `deleted` trong DB và xóa cả `uploadKey` gốc lẫn `original`, `thumbnail.jpg`, `feed.jpg` dưới `processedPrefix`.

---

### 4.2 Google Places Proxy, Cache TTL & Suggestions (`src/modules/places/`)

```mermaid
flowchart TD
    REQ["Client Request (/v1/places/*)"] --> KEY{"Có GOOGLE_PLACES_API_KEY?"}
    KEY -->|"Không (cho các route gọi live)"| E503["503 GOOGLE_PLACES_UNAVAILABLE"]
    REQ --> DET["POST /details"]
    DET --> HIT{"google_place_cache còn hạn & isDetailed?"}
    HIT -->|"Cache Hit"| RET["Trả response ngay (không tốn quota Google)"]
    HIT -->|"Cache Miss"| GDET["Gọi Google Place Details v1 (kèm addressComponents)"]
    GDET --> UPS["Upsert google_place_cache (TTL 29 ngày, chống ghi đè stale)"] --> RET

    REQ --> NEAR["POST /nearby (lat, lng)"]
    NEAR --> SNEAR["Google searchNearby (r=150m, max 5 POI)"]
    SNEAR -->|"Có POI"| BUP["upsertBasicPlace (không ghi đè cache isDetailed)"] --> RNEAR["Trả items (kind: poi)"]
    SNEAR -->|"Rỗng"| GEO["Fallback Google Reverse Geocoding"] -->|"Có khu vực"| BUP2["upsertBasicPlace"] --> RAREA["Trả 1 item (kind: area)"]

    REQ --> SUG["GET /trips/:tripId/place-suggestions"]
    SUG -->|"Có anchorPlaceIds (1-5 stop)"| SCACHE{"place_suggestion_cache (tọa độ làm tròn 100m, TTL 6h)?"}
    SCACHE -->|"Hit"| FILT["Loại stop đã có trong trip, lọc ≤ radiusKm, reasons: ['distance']"]
    SCACHE -->|"Miss"| GNEAR["Google searchNearby (POPULARITY, NEARBY_SUGGESTION_TYPES)"] --> SAVE["Lưu suggestion cache + basic place cache"] --> FILT
    SUG -->|"Không có anchor"| GEN["Lọc trending từ google_place_cache theo viewport điểm đến"]
```

#### Tóm tắt 9 endpoint của module Places
| Endpoint | Chức năng chính | Cache / Lưu ý |
| --- | --- | --- |
| `POST /v1/places/autocomplete` | Gợi ý địa điểm theo `input`, `sessionToken`, `locationBias` | Giấu `X-Goog-Api-Key` ở backend; trả `requiresGoogleAttribution: true` |
| `POST /v1/places/area-autocomplete` | Tìm khu vực `city / province / country / region` | Hỗ trợ `scope: "hometown"` (loại `region` chung chung) |
| `POST /v1/places/details` | Chi tiết địa điểm + tọa độ + viewport + rating + `countryCode` | Cache TTL **29 ngày** trong `google_place_cache` |
| `POST /v1/places/hometown-details` | Resolve quê quán cho Profile (`city / province / country`) | Chỉ xin `id,formattedAddress,types`, **không ghi POI cache** |
| `POST /v1/places/nearby` | Tìm POI bán kính 150m quanh tọa độ check-in | Rỗng thì fallback reverse geocoding; lưu cache không ghi đè bản `isDetailed` |
| `GET /v1/places/:providerPlaceId/photo` | Proxy binary ảnh Google (`image/jpeg`/`png`/`webp`) | Lấy `photoResourceName` từ cache/details, không lộ API key |
| `GET /v1/places/trending` | Top địa điểm phổ biến (`?limit=&countryCode=`) | Đọc trực tiếp từ `google_place_cache` còn hạn |
| `GET /v1/place-activities` | Catalog tĩnh 11 hoạt động (`sightseeing`, `dining`, ...) | Header `Cache-Control: private, max-age=86400` |
| `GET /v1/trips/:tripId/place-suggestions` | Gợi ý địa điểm cho trip (bảo vệ bởi `TripAccessGuard`) | Hỗ trợ anchor mode (`place_suggestion_cache` TTL 6 giờ) & general viewport mode |

---

### 4.3 Notifications Inbox, Fan-out & Push Devices (`src/modules/notifications/`)

```mermaid
flowchart LR
    F1["FriendsService (send / accept)"] -->|"dispatch()"| NS["NotificationsService"]
    F2["FriendTripInvitationsService (send)"] -->|"dispatch()"| NS
    F3["TripMemoriesService (react)"] -->|"dispatch()"| NS
    NS --> SELF{"recipientId == actorId?"}
    SELF -->|"Có"| SKIP["Bỏ qua (không tự thông báo)"]
    SELF -->|"Không"| INS["insertOnce với eventId = SHA-256(...)"]
    INS --> DB[("MongoDB: notifications")]

    C["Client GET /v1/notifications?cursor="] --> READ["Đọc trang 20 item theo index (recipientId, order, _id)"]
    READ --> CHK{"Kiểm tra lại quyền trip / bạn bè"}
    CHK -->|"Còn quyền"| SHOW["available: true + message do server dựng"]
    CHK -->|"Mất quyền / trip đã xóa"| MASK["available: false, ẩn actor/title/tripId, message ẩn danh"]
```

- **Chống trùng khi retry (`eventId`)**: `eventId = SHA-256([recipientId, actorId, kind, tripId, postId, dedupeKey])` với unique index + `$setOnInsert` → gọi lại nhiều lần không tạo bản ghi lặp và không reset trạng thái `readAt`.
- **Phân trang Cursor**: tối đa 20 item/trang dựa trên ObjectId cursor + cặp `(order, _id)`. Cursor sai định dạng → `400 INVALID_CURSOR`; cursor không thuộc user hiện tại → trả danh sách rỗng (chống lộ dữ liệu người khác).
- **Bảo vệ quyền riêng tư sau khi thu hồi quyền**: với `memory_reaction`, `friend_checkin`, `trip_invitation`, lúc đọc inbox server kiểm tra lại trực tiếp bảng `trips` và `friendships`. Nếu user đã rời/bị xóa khỏi trip hoặc hủy kết bạn → che toàn bộ `actorName`, `title`, `tripId`, `postId` và trả `"This activity is no longer available"`.
- **Đánh dấu đã đọc**:
  - `GET /v1/notifications/unread-count`: đếm nhanh bằng index `(recipientId, readAt)`.
  - `PUT /v1/notifications/:id/read`: chỉ cập nhật nếu `recipientId === currentUser.id` (người khác gọi trả `404 NOTIFICATION_NOT_FOUND`).
  - `PUT /v1/notifications/read-all`: đánh dấu toàn bộ chưa đọc của user hiện tại.
  - Toàn bộ route notification đặt `Cache-Control: no-store`.
- **Push Devices**: `PUT /v1/push-devices` và `POST /v1/push-devices/unregister` hoạt động dạng stub `204 No Content` sẵn sàng cho app mobile (FCM worker triển khai sau).

---

## 5. Tổng hợp Kiểm thử hiện có

- **Unit test (`npm test`)**: **13 suite / 199 test pass**:
  - `auth.service.spec.ts`, `trip-sharing.service.spec.ts`, `itinerary.service.spec.ts`, `friend-trip-invitations.service.spec.ts`, `trip-memories.service.spec.ts`
  - `profile.service.spec.ts`, `friends.service.spec.ts`
  - `media.service.spec.ts`, `media.processor.spec.ts` (gồm test ảnh có EXIF GPS → sạch EXIF + `ready`, lỗi 3 lần → `failed`), `media.queue.spec.ts` (định tuyến `retry` / `dlq` / `ack`)
  - `places.service.spec.ts`, `google-places.client.spec.ts` (mock client, kiểm tra cache hit/miss, `503` khi thiếu key, không gọi Google thật)
  - `notifications.service.spec.ts` (dedupe, cursor, unread count, ownership 404, masking khi mất quyền trip/bạn bè)
- **E2E test (`npm run test:e2e`)**: **2 suite / 43 test pass** trên MongoDB thật (`test/app.e2e-spec.ts`, `test/permissions.e2e-spec.ts`), phủ đủ ma trận `401`, `404` IDOR, `403` theo role, `409` đồng thời cùng version, `400` reorder/validation và `428 If-Match`.
