# travelbag-api

Backend TravelBag viết lại bằng NestJS + TypeScript (đủ P0 → P3 + Hardening). Đây là bản dựng lại của backend ASP.NET Core cũ, giữ nguyên contract REST mà app React Native đang gọi (`/v1/...`, error shape `ApiErrorResponse`).

Kiến trúc một app Nest với hai entrypoint (`src/main.ts` cho HTTP API, `src/worker.ts` cho RabbitMQ media worker), Swagger tại `/docs`, health/readiness probes, Prometheus metrics, Docker/Compose, CI và kịch bản load test k6.

## Stack

| Thành phần | Chọn |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite + Tailwind CSS v4 + TanStack Query + React Router (`web/`) |
| Runtime | Node 22+, NestJS 11 |
| Ngôn ngữ | TypeScript strict (`strictNullChecks`, `noImplicitAny`, ...) |
| CSDL | MongoDB qua `@nestjs/mongoose` |
| Auth | JWT HS256 access token (15 phút) + refresh token trong HttpOnly cookie (7 ngày, rotate mỗi lần refresh) |
| Validation | `class-validator` + global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`) |
| Docs | Swagger tại `/docs` |
| Test | Jest (unit) + supertest (e2e) |
| Lint/format | ESLint 9 + Prettier |

## Cấu trúc thư mục

```
src/
  main.ts                     # entrypoint HTTP: prefix /v1, cookie, CORS, ValidationPipe, Swagger
  worker.ts                   # entrypoint worker (chỗ đặt consumer RabbitMQ ở P2)
  app.module.ts               # gom module + provider toàn cục (guard, filter, interceptor)
  config/
    configuration.ts           # map env -> object có type
    env.validation.ts          # fail-fast khi thiếu biến môi trường
  database/
    database.module.ts         # MongooseModule.forRootAsync
  common/
    decorators/                # @Public, @CurrentUser, @TripRoles, @IfMatch
    errors/                    # ApiError + ApiErrorFilter (error shape chung)
    guards/                    # JwtAuthGuard (global), TripAccessGuard (theo route)
    interceptors/              # EtagInterceptor
    types/                     # AuthenticatedRequest
    validation/                # đổi ValidationError -> errors theo field
  shared/enums/                # enum dùng chung, lưu DB dạng lowercase
  modules/
    auth/                      # register/login/refresh/logout/me + refresh_sessions
    users/                     # User schema + UsersRepository
    profile/                   # GET/PUT /v1/profile, GET /v1/profiles/:id(/posts)
    friends/                   # friendships, search, requests, avatar
    trips/                     # Trip + ItineraryDay + TripMemory + FriendTripInvitation
    media/                     # presigned upload R2/RustFS, RabbitMQ retry/DLQ, sharp worker
    places/                    # Google Places proxy, TTL cache, trending, suggestions
    notifications/             # inbox, unread count, read/read-all, push-devices stub
    social/                    # social_posts, likes/saves/comments, community, safety, Kafka events
    health/                    # /health, /health/kafka, /metrics (Prometheus)
load-test/
  trips-list.js                # k6 ramp 50->200 VU GET /v1/trips
  itinerary-concurrent-edit.js # k6 concurrent edit cùng itinerary day (409 retry)
scripts/
  seed.mjs                     # seed user + trip mẫu + itinerary_days
test/
  app.e2e-spec.ts              # e2e qua supertest (health, metrics, auth, trips, social)
  permissions.e2e-spec.ts      # ma trận quyền 401/403/404/409/428 + memories
```

Luồng trong một module: `Controller (mỏng) → Service (nghiệp vụ) → Repository (Mongoose) → Schema`. Controller không chứa logic, chỉ nhận DTO, lấy user từ `@CurrentUser()`, gọi service.

## Chạy local

```bash
cp .env.example .env          # sửa JWT_SIGNING_KEY thành chuỗi >= 32 ký tự
docker compose up -d --wait   # mongo + rabbitmq + rustfs (S3, thay MinIO)
npm install
npm run seed                  # tuỳ chọn: tạo owner@travelbag.app / editor@travelbag.app, pass matkhau123
npm run start:dev
```

- Web App (ReactJS): http://localhost:5173 (chạy `npm --prefix web run dev` hoặc `docker compose up -d --wait`)
- API: http://localhost:5003/v1
- Demo UI tối giản: http://localhost:5003/demo
- Swagger: http://localhost:5003/docs
- Health: http://localhost:5003/health (và `/v1/health`), `/health/kafka`
- Metrics (Prometheus): http://localhost:5003/metrics
- RabbitMQ UI: http://localhost:15672 (`travelbag` / `travelbag`)
- RustFS S3 API: http://localhost:9000, console http://localhost:9001 (`travelbag` / `travelbag123`)

`docker-compose.yml` bao gồm `mongo`, `rabbitmq`, `s3` (RustFS), `api` và `worker` (chạy `node dist/worker` từ cùng multi-stage `Dockerfile`). Nếu chỉ muốn chạy hạ tầng local để chạy API bằng `npm run start:dev`, dùng `docker compose up -d --wait mongo rabbitmq s3`.

Nếu Mongo không chạy, app sẽ fail ngay khi boot (Mongoose không kết nối được) — đây là chủ ý, tránh chạy nửa vời.

## Lệnh

| Lệnh | Việc |
| --- | --- |
| `npm run start:dev` | chạy HTTP có watch |
| `npm run build` | build ra `dist/` |
| `npm start` | chạy HTTP từ source |
| `npm run start:worker` | chạy entrypoint worker |
| `npm test` | unit test (Jest) |
| `npm run test:e2e` | e2e qua supertest, cần `MONGODB_URI` + `JWT_SIGNING_KEY` |
| `npm run lint` | ESLint + tự fix |
| `npm run format` | Prettier |
| `npm run seed` | seed dữ liệu mẫu |
| `npm --prefix web run dev` | chạy ReactJS web app local (proxy `/v1` sang `:5003`) |
| `npm --prefix web run build` | typecheck + build production bundle cho `web/` |
| `npm --prefix web test` | chạy unit/component test (Vitest) cho `web/` |

`npm test` chỉ chạy unit test trong `src/`. `npm run test:e2e` cần `MONGODB_URI` + `JWT_SIGNING_KEY` trỏ tới Mongo thật (hoặc một `mongodb-memory-server` đang chạy); không có biến môi trường thì bộ e2e tự skip chứ không fail.

## API hiện có

Tất cả route dưới `/v1`. Route không có `@Public()` đều cần `Authorization: Bearer <accessToken>`.

### Auth

| Method | Route | Ghi chú |
| --- | --- | --- |
| POST | `/v1/auth/register` | 201, trả `user/accessToken/accessTokenExpiresAt`, set cookie refresh |
| POST | `/v1/auth/login` | 200, như trên |
| POST | `/v1/auth/refresh` | 200, rotate refresh cookie, trả access token mới |
| POST | `/v1/auth/logout` | 204, revoke session + xoá cookie |
| POST | `/v1/auth/forgot-password` | 202, gửi link đặt lại mật khẩu (token hash SHA-256 + TTL 15p, anti-enumeration) |
| POST | `/v1/auth/reset-password` | 200, tiêu thụ token 1 lần, đổi mật khẩu + revoke toàn bộ `refresh_sessions` |
| GET | `/v1/auth/me` | `{ id, email }` lấy từ token |
| GET | `/v1/auth/google/config` | `{ enabled: false }` — build này bỏ Google OAuth |

### Trips

| Method | Route | Role | Ghi chú |
| --- | --- | --- | --- |
| GET | `/v1/trips/summaries` | member | danh sách rút gọn cho màn Home |
| GET | `/v1/trips` | member | danh sách đầy đủ |
| POST | `/v1/trips` | — | `id` do client sinh, version bắt đầu từ 1 |
| GET | `/v1/trips/:tripId` | member | người ngoài nhận 404 |
| PATCH | `/v1/trips/:tripId` | owner, editor | body có `expectedVersion` |
| POST | `/v1/trips/:tripId/start` | owner, editor | draft → active |
| POST | `/v1/trips/:tripId/complete` | owner, editor | active → completed |
| DELETE | `/v1/trips/:tripId` | owner | cần header `If-Match: "<version>"`; xoá luôn `itinerary_days` và `trip_memories` |
| GET | `/v1/trips/:tripId/members` | member | owner + members, `{ userId, name, role, isYou }`, kèm `invitationExpiresAt` cho owner |
| POST | `/v1/trips/:tripId/members` | owner | thêm thành viên có tài khoản bằng `{ email, role? }` |
| PATCH | `/v1/trips/:tripId/members/:memberId` | owner | đổi `role` thành `editor` hoặc `member` |
| DELETE | `/v1/trips/:tripId/members/:memberId` | owner hoặc chính mình | owner xoá thành viên, thành viên tự rời trip; owner không rời được |
| POST | `/v1/trips/:tripId/invitation` | owner | tạo/rotate link mời 7 ngày, trả `{ token, expiresAt }` |
| DELETE | `/v1/trips/:tripId/invitation` | owner | thu hồi link mời |
| GET | `/v1/invitations/:token` | public | xem trước trip từ link mời |
| POST | `/v1/invitations/:token/join` | member | join trip bằng link, trả `{ tripId }` |

### Itinerary

Mỗi ngày là một document trong collection `itinerary_days`, có `version` riêng. Mọi thao tác ghi đều gửi `expectedVersion` của ngày; lệch version → `409 ITINERARY_VERSION_CONFLICT` kèm `currentVersion`.

| Method | Route | Role | Ghi chú |
| --- | --- | --- | --- |
| POST | `/v1/trips/:tripId/days/:dayId/places` | owner, editor | thêm stop vào cuối ngày, body có `expectedVersion` |
| PATCH | `/v1/trips/:tripId/days/:dayId/places/:placeId` | owner, editor | sửa stop; field bỏ trống giữ nguyên, `''` xoá giờ |
| DELETE | `/v1/trips/:tripId/days/:dayId/places/:placeId` | owner, editor | xoá stop và đánh lại `position` từ 0 |
| POST | `/v1/trips/:tripId/days/:dayId/places/order` | owner, editor | `placeIds` phải liệt kê đủ mọi stop đúng một lần, sai → `400 PLACE_ORDER_MISMATCH` |

### Profile

`users` lưu thêm `hometown`, `hometownPlaceId`, `birthday`, `avatarPhotoId`; mọi lần ghi tăng `profileVersion`. `avatarUrl` trả `null` cho tới khi media (P2) hoàn thiện.

| Method | Route | Ghi chú |
| --- | --- | --- |
| GET | `/v1/profile` | profile của chính mình, gồm `email`, `version`, `hometownPlaceId` |
| PUT | `/v1/profile` | `displayName` bắt buộc 1–60 ký tự; `bio` ≤ 300; `hometown` ≤ 100; `birthday` `YYYY-MM-DD` trong 1900…hôm nay; body có `expectedVersion` |
| GET | `/v1/profiles/:id` | profile công khai: không có `email`, `birthday`, `version`, id Google; kèm `isBlocked` |
| GET | `/v1/profiles/:id/posts?cursor=` | danh sách bài recap đã đăng của tài khoản đó |

### Friends

Collection `friendships` với `pairId` = SHA-256 của 2 userId đã sort; một document cho mỗi cặp, chống trùng và crossed request. Mọi thay đổi dùng `revision` để so sánh atomic.

| Method | Route | Ghi chú |
| --- | --- | --- |
| GET | `/v1/friends` | `{ friends, incoming, outgoing }`, mỗi người `{ userId, name, status, revision }` |
| GET | `/v1/friends/search?email=` | đúng email tài khoản, loại self, không trả email |
| GET | `/v1/friends/:otherId` | quan hệ với một tài khoản |
| GET | `/v1/friends/:otherId/avatar` | tạm `{ avatarUrl: null, expiresAt: null }` |
| POST | `/v1/friends/:otherId` | gửi lời mời; nếu đã có quan hệ thì trả lại quan hệ đó |
| POST | `/v1/friends/:otherId/accept` | chỉ người nhận, body `{ revision }` |
| DELETE | `/v1/friends/:otherId?revision=` | xoá bạn, từ chối lời mời đến, hoặc huỷ lời mời đã gửi |

### Friend trip invitations

Chỉ owner gửi được, và chỉ cho người đã là bạn (`friendships.accepted`). Mỗi cặp `(trip, sender, recipient)` có một document; gửi lại chỉ gia hạn 7 ngày. Collection `friend_trip_invitations`, index `recipientId + createdAt`.

| Method | Route | Role | Ghi chú |
| --- | --- | --- | --- |
| POST | `/v1/trips/:tripId/friend-invitations/:recipientId` | owner | 204; người đã là thành viên thì không làm gì |
| GET | `/v1/trip-invitations` | member | lời mời đang chờ của chính mình, kèm tên trip và organizer |
| POST | `/v1/trip-invitations/:id/accept` | member | thêm vào trip với role `member`, trả `{ tripId }`; đã là thành viên thì idempotent |
| DELETE | `/v1/trip-invitations/:id` | member | từ chối; đã mất thì vẫn 204 |

### Memories / check-ins

Collection `trip_memories` (tách khỏi `trips`), index `tripId + createdAt`. `id` do client sinh nên retry cùng `id` là idempotent; `kind` gồm `note`, `checkin`, `photo` (photo chờ media P2). Check-in nhanh không ảnh tại một stop chỉ ghi một lần cho mỗi người.

| Method | Route | Ghi chú |
| --- | --- | --- |
| GET | `/v1/trips/:tripId/memories` | album mới nhất trước, mỗi item kèm `isYou`, `canDelete`, `reactions`, `onSite`, `authorAvatarUrl` |
| POST | `/v1/trips/:tripId/memories` | body `{ id, kind, stopId?, text?, photoId?, place?, location? }`; `note` cần `text`, `checkin` cần `stopId` hoặc toạ độ |
| GET | `/v1/trips/:tripId/memories/:memoryId/photo` | `503 MEDIA_UNAVAILABLE` tới khi có media |
| GET | `/v1/trips/:tripId/memories/:memoryId/author` | `{ authorName, avatarUrl, expiresAt }` |
| GET | `/v1/trips/:tripId/memories/:memoryId/reactions?emoji=&cursor=` | `{ items, reactions, nextCursor }`, tối đa 50 người/trang |
| PUT | `/v1/trips/:tripId/memories/:memoryId/reaction` | body `{ emoji }` (`❤️`, `😂`, `😍`) hoặc `null` để bỏ; trả `Reaction[]` |
| DELETE | `/v1/trips/:tripId/memories/:memoryId` | tác giả hoặc owner; đã mất thì vẫn 204 |

### Media

Presigned upload trực tiếp lên RustFS/R2 (`POST /v1/media/uploads`), xác nhận qua `HeadObject` rồi đẩy job sang RabbitMQ (`travelbag.media`). Worker (`npm run start:worker`) dùng `sharp` xoá EXIF trên cả bản gốc lẫn 2 variant (`thumbnail.jpg` 320px, `feed.jpg` 1280px), retry có delay qua `travelbag.media.retry` tối đa 3 lần, quá 3 lần đẩy vào `travelbag.media.failed` và đánh dấu `failed`.

| Method | Route | Ghi chú |
| --- | --- | --- |
| POST | `/v1/media/uploads` | validate MIME (JPEG/PNG/WebP), size ≤ 10 MB; trả `putUrl` + `uploadId` |
| POST | `/v1/media/uploads/:mediaId/complete` | kiểm tra object trên S3, chuyển `pending`, publish job vào RabbitMQ |
| GET | `/v1/media/:mediaId/status` | poll trạng thái `uploading / pending / processing / ready / failed / expired` |
| GET | `/v1/media/:mediaId` | cấp Signed GET URL (5 phút) cho `url`, `thumbnailUrl`, `feedUrl` |
| DELETE | `/v1/media/:mediaId` | đánh dấu xoá và xoá object gốc + các variant trên S3 |

### Places

Proxy Google Places API giữ bí mật `GOOGLE_PLACES_API_KEY` ở backend; bảo vệ chi phí bằng `@RateLimit` riêng, **Daily Budget Cap** atomic trong `external_quota_usage` (`GOOGLE_DAILY_CAP_*`, vượt ngưỡng trả `503 GOOGLE_QUOTA_EXCEEDED`), cache TTL trong `place_autocomplete_cache` (10 phút), `google_place_cache` (29 ngày), `place_suggestion_cache` (6 giờ) và cache ảnh Place Photo trên S3/R2. Thiếu API key trả `503 GOOGLE_PLACES_UNAVAILABLE`.

| Method | Route | Ghi chú |
| --- | --- | --- |
| POST | `/v1/places/autocomplete` | tìm địa điểm với `input`, `sessionToken`, `locationBias?` |
| POST | `/v1/places/area-autocomplete` | tìm khu vực (`city / province / country / region`); hỗ trợ `scope: "hometown"` |
| POST | `/v1/places/details` | đọc cache hoặc gọi Google Place Details + lưu cache 29 ngày |
| POST | `/v1/places/hometown-details` | resolve quê quán (`city / province / country`), không ghi POI cache |
| POST | `/v1/places/nearby` | tìm POI bán kính 150 m; rỗng thì fallback reverse geocoding area |
| GET | `/v1/places/:providerPlaceId/photo` | proxy binary ảnh từ Google, không lộ API key |
| GET | `/v1/places/trending` | top địa điểm phổ biến từ cache (`?limit=&countryCode=`) |
| GET | `/v1/place-activities` | catalog tĩnh danh sách hoạt động (`Cache-Control: private, max-age=86400`) |
| GET | `/v1/trips/:tripId/place-suggestions` | gợi ý theo `anchorPlaceIds` (bán kính `radiusKm`) hoặc theo viewport điểm đến |

### Notifications & Push devices

Collection `notifications` có unique `eventId` (SHA-256) chống trùng khi retry và index `(recipientId, order, _id)` + `(recipientId, readAt)`. Fan-out tự động từ friend request/accept, trip invitation và memory reaction; khi đọc inbox tự kiểm tra lại quyền truy cập trip/bạn bè và ẩn nội dung nếu đã mất quyền (`available: false`).

| Method | Route | Ghi chú |
| --- | --- | --- |
| GET | `/v1/notifications?cursor=` | phân trang 20 item theo ObjectId cursor, trả `{ items, nextCursor, unreadCount }` |
| GET | `/v1/notifications/unread-count` | trả `{ unreadCount }` |
| PUT | `/v1/notifications/:id/read` | chỉ chủ sở hữu notification mới đánh dấu được (`404` nếu không thuộc mình) |
| PUT | `/v1/notifications/read-all` | đánh dấu đã đọc toàn bộ, trả `{ updatedCount, unreadCount: 0 }` |
| PUT | `/v1/push-devices` | stub `204` đăng ký thiết bị push |
| POST | `/v1/push-devices/unregister` | stub `204` huỷ đăng ký thiết bị push |

### Social

Collection `social_posts` (index `published + order`, `authorId + published + order`, `savedBy + published + order`), `blocked_authors`, `social_reports`. Đăng bài từ ảnh đã ready trong album trip, hỗ trợ like/save/comment (optimistic locking + fan-out notification + best-effort Kafka event), community itineraries, block author, report post và batch telemetry. `GET /v1/feed` vẫn thuộc FeedService riêng ngoài repo này.

| Method | Route | Ghi chú |
| --- | --- | --- |
| GET | `/v1/social/posts?filter=&cursor=` | `filter`: `recent \| saved \| mine`, 12 bài/trang, lọc tác giả bị block |
| POST | `/v1/social/posts` | đăng recap từ `memoryIds` (idempotent theo `id`, member chỉ đăng ảnh của mình, owner đăng cả album) |
| POST | `/v1/social/posts/batch` | hydrate tối đa 100 post theo `postIds` đúng thứ tự cho FeedService |
| GET | `/v1/social/posts/:id` | chi tiết bài viết kèm toàn bộ comment và metadata ảnh |
| GET | `/v1/social/posts/:id/author` | `{ authorName, avatarUrl, expiresAt }` |
| GET | `/v1/social/posts/:id/photos/:index` | Signed GET URL cho ảnh thứ `index` |
| PATCH | `/v1/social/posts/:id` | sửa caption với optimistic lock (`expectedVersion`) |
| DELETE | `/v1/social/posts/:id` | gỡ bài viết (`published = false`, idempotent) |
| PUT | `/v1/social/posts/:id/like` | like/unlike (`{ active }`), fan-out notification `post_like` |
| PUT | `/v1/social/posts/:id/save` | save/unsave (`{ active }`), fan-out notification `post_save` |
| POST | `/v1/social/posts/:id/comments` | bình luận idempotent (`{ id, text }`), fan-out notification `post_comment` |
| DELETE | `/v1/social/posts/:id/comments/:commentId` | tác giả comment hoặc tác giả post xoá |
| GET | `/v1/social/community/itineraries` | `{ friends, popular }` gợi ý lịch trình từ bạn bè và cộng đồng |
| POST | `/v1/social/events/batch` | đẩy batch 1–100 telemetry event (`post_impression`, `post_open`, `post_dwell`) sang Kafka (`202 Accepted`) |
| PUT | `/v1/social/users/:id/block` | chặn/bỏ chặn tác giả (`204`), ẩn khỏi feed và bật `isBlocked` trên public profile |
| POST | `/v1/social/posts/:id/reports` | báo cáo bài viết (`202 Accepted`) |

### Health, Metrics & Hardening

- `GET /health` (và `/v1/health`) → `{ "status": "ok", "uptime": 12, "checks": { "mongodb": "up" } }` (`503` nếu Mongo mất kết nối)
- `GET /health/kafka` (và `/v1/health/kafka`) → kiểm tra Kafka broker (`disabled` nếu chưa cấu hình `KAFKA_BOOTSTRAP_SERVERS`, `ok`/`503` nếu đã cấu hình)
- `GET /metrics` → Prometheus exposition (`travelbag_http_requests_total`, `travelbag_http_request_duration_seconds`, `travelbag_behavior_events_published_total`, `travelbag_behavior_events_failed_total`, default Node metrics)
- Bảo mật HTTP bằng `helmet` + rate limit bằng `@nestjs/throttler`: `auth` (20/phút), `auth-reset` (5/15 phút), `places-search` (30/phút), `places-details` (20/phút), `places-photo` (60/phút), `trip-sharing` (60/phút), `photo-upload` (10/phút), `tracking` (60/phút) → `429 AUTH_RATE_LIMITED` / `PLACE_SEARCH_RATE_LIMITED` / `PHOTO_UPLOAD_RATE_LIMITED` / `RATE_LIMITED`
- Mongo duplicate key (`E11000`) được map thống nhất thành `409 DUPLICATE_KEY` trong `ApiErrorFilter`
- Chặn trùng `place.id` giữa các ngày trong cùng một trip khi thêm stop (`409 PLACE_ALREADY_EXISTS`)
- CI trong `.gitlab-ci.yml` (và `.github/workflows/ci.yml`): `build`, `tsc`, `eslint`, unit test, e2e trên `mongo:7`, và `docker compose config -q`
- Load test k6 trong `load-test/` (`trips-list.js` ramp 50→200 VU và `itinerary-concurrent-edit.js` kiểm tra xung đột version)

## Error contract

Mọi lỗi trả cùng một shape, giữ đúng như backend cũ:

```json
{
  "code": "TRIP_VERSION_CONFLICT",
  "message": "The trip was updated by another client.",
  "errors": { "email": ["email must be an email"] },
  "currentVersion": 3
}
```

- `errors` chỉ có khi lỗi validation.
- `currentVersion` chỉ có khi conflict version.
- Validation thất bại → `400 VALIDATION_FAILED`.
- Thiếu/sai token → `401 UNAUTHORIZED`.
- Không phải thành viên trip → `404 TRIP_NOT_FOUND` (không lộ trip tồn tại).
- Sai role → `403 TRIP_EDIT_FORBIDDEN` / `403 TRIP_OWNER_REQUIRED`.
- Xoá trip không gửi `If-Match` → `428 IF_MATCH_REQUIRED`.
- Version của ngày lệch → `409 ITINERARY_VERSION_CONFLICT` + `currentVersion`.
- Reorder thiếu/thừa/trùng stop → `400 PLACE_ORDER_MISMATCH`, chi tiết trong `errors.placeIds`.
- Mời email chưa có tài khoản → `404 USER_NOT_FOUND`; đã là thành viên → `409 MEMBER_ALREADY_EXISTS`; trip đủ 100 người → `409 TRIP_FULL`.
- Link mời sai/hết hạn/đã thu hồi → `404 INVITATION_UNAVAILABLE`.
- Profile: `displayName` sai → `400 INVALID_DISPLAY_NAME`; `bio`/`hometown`/`expectedVersion` sai → `400 INVALID_PROFILE`; `birthday` sai → `400 INVALID_BIRTHDAY`; lệch version → `409 PROFILE_CONFLICT`.
- Avatar mới khi media chưa sẵn sàng → `503 MEDIA_UNAVAILABLE`; chọn hometown Google mới khi Places chưa sẵn sàng → `503 GOOGLE_PLACES_UNAVAILABLE`.
- Friends: tự kết bạn với mình → `400 FRIEND_SELF`; email tìm kiếm sai → `400 FRIEND_EMAIL_REQUIRED`; tài khoản không tồn tại → `404 PERSON_NOT_FOUND`; quan hệ không tồn tại → `404 FRIEND_REQUEST_NOT_FOUND`; sai `revision` → `409 FRIEND_CHANGED`; người gửi tự accept → `403 FRIEND_RECIPIENT_REQUIRED`.
- Lời mời trip giữa bạn bè: không phải bạn → `403 FRIEND_REQUIRED`; không phải owner → `403 TRIP_OWNER_REQUIRED`; lời mời hết hạn/đã dùng → `404 INVITATION_UNAVAILABLE`; trip đủ 100 người → `409 TRIP_FULL`; trip đổi version lúc accept → `409 TRIP_VERSION_CONFLICT`.
- Memories: `id`/`kind`/độ dài sai hoặc thiếu dữ liệu bắt buộc → `400 INVALID_MEMORY`; toạ độ sai → `400 INVALID_LOCATION`; cùng `id` nhưng khác nội dung → `409 MEMORY_ID_CONFLICT`; stop đã bị xoá → `409 STOP_UNAVAILABLE`; quá 1.000 memory → `400 ALBUM_FULL`; xoá memory của người khác → `403 MEMORY_DELETE_FORBIDDEN`; memory/ảnh không tồn tại → `404 MEMORY_NOT_FOUND`; emoji ngoài danh sách → `400 INVALID_REACTION` / `400 INVALID_REACTION_FILTER`.

## Convention cần giữ

- **Không viết comment trong code.** Tên hàm/biến tự giải thích; quy ước nằm ở README này.
- **Controller mỏng.** Không gọi repository trong controller, không xử lý version/role ở controller (đã có `TripAccessGuard` + service).
- **Enum lưu DB dạng lowercase string** (`draft`, `owner`, `google`) để khớp dữ liệu frontend đang dùng.
- **Version thủ công**, không dùng `__v` của Mongoose; `updateWithVersion` là `findOneAndUpdate({ id, version }) + $inc`.
- **Trip và từng `itinerary_day` có version riêng.** Sửa stop dùng `findOneAndUpdate({ tripId, dayId, version }) + $inc`, không ghi đè cả trip.
- **Trip `id` là string do client sinh**, không dùng `_id` Mongo làm id công khai.
- **404 cho người ngoài, 403 cho sai role.** Đừng đổi thành 403 cho cả hai.
- Mỗi feature mới = một folder trong `modules/`, khai báo schema + repository + service + controller + module, import vào `app.module.ts`.

## Thêm một module mới (mẫu trip)

1. `src/modules/<feature>/<feature>.schema.ts` — `@Schema({ timestamps: true })`.
2. `<feature>.repository.ts` — chỉ chứa truy vấn Mongoose.
3. `<feature>.service.ts` — nghiệp vụ, ném `ApiError`.
4. `dto/*.dto.ts` — `class-validator` + `@ApiProperty`.
5. `<feature>.controller.ts` — route + decorator, không logic.
6. `<feature>.module.ts` — đăng ký, export repository nếu module khác cần.
7. Thêm vào `imports` của `AppModule`.
8. Thêm `.spec.ts` cho service các nhánh lỗi chính.

## Roadmap

- **P0 (đã xong):** khung dự án, auth, trip CRUD, thành viên + link mời, `itinerary_days` với version riêng và các thao tác stop/reorder, error contract, Swagger, unit test, seed, compose cho Mongo/RabbitMQ/RustFS (S3).
- **P1 (đã xong):** profile với optimistic lock, friends (danh sách, tìm theo email, lời mời, accept/remove theo revision), lời mời trip giữa bạn bè (`/v1/trip-invitations`), memories/check-ins (`trip_memories`, note + check-in + reactions, photo chờ media), e2e permission matrix (`test/permissions.e2e-spec.ts`).
- **P2 (đã xong):** media pipeline (presigned upload R2/RustFS, RabbitMQ delayed retry + DLQ, `worker.ts` xoá EXIF & sinh biến thể ảnh, signed GET), Google Places proxy + TTL cache + suggestions + trending, notifications inbox + fan-out + push-devices stub 204.
- **P3 (đã xong):** social posts (publish/feed/detail/edit/unpublish/photo/author/batch), likes/saves/comments với optimistic lock + fan-out notifications, community itineraries, social safety (block/report), Kafka behavior event batch producer, kết nối `GET /v1/profiles/:id/posts` và `isBlocked`.
- **Hardening / vận hành (đã xong):** `@nestjs/throttler` (`trip-sharing` 60/phút, `photo-upload` 10/phút, `tracking` 60/phút), map Mongo `E11000` → `409 DUPLICATE_KEY`, chặn trùng `place.id` liên ngày, `/health` (Mongo ping) + `/health/kafka` + Prometheus `/metrics`, multi-stage `Dockerfile` + compose `api`/`worker`, GitHub Actions CI và k6 load tests.
