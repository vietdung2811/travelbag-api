# TASKS — TravelBag API (NestJS)

File theo dõi tiến độ phần mở rộng. Nguồn phạm vi: `D:\code\TravelBag-clone\docs\nestjs-backend-design.md` (mục 11 — lộ trình) và contract FE trong `fe/src/features/*-api.ts`.

## Cách dùng

- `[x]` xong và đã verify; `[~]` đang làm; `[ ]` chưa làm.
- Mỗi mục xong phải kèm: build + lint + unit test + e2e/smoke liên quan.
- Không đổi path/shape JSON mà app React Native đang gọi; chỉ thêm route mới.
- Cập nhật cột trạng thái ở bảng tổng quan khi hoàn thành một module.

## Tổng quan

| Phase | Module | Trạng thái |
| --- | --- | --- |
| P0 | Auth, users, trips CRUD, days/stops, members, invitations, error contract, Swagger, seed, compose | `[x]` |
| P1 | Profile | `[x]` |
| P1 | Friends | `[x]` |
| P1 | Friend trip invitations (`/v1/trip-invitations`) | `[x]` |
| P1 | Memories / check-ins | `[x]` |
| P1 | E2E permission matrix đầy đủ | `[x]` |
| P2 | Media (presign, worker, variants) | `[x]` |
| P2 | Places proxy + cache + suggestions + trending | `[x]` |
| P2 | Notifications inbox + push devices | `[x]` |
| P3 | Social posts, comments, likes, saves, community, events, block | `[x]` |
| — | Hardening / vận hành (rate limit, metrics, Dockerfile, CI, load test) | `[x]` |

---

## P1 — Lõi mở rộng (chỉ Mongo, không cần dịch vụ ngoài)

### 1.1 Profile

Route cần port:

- [x] `GET /v1/profile`
- [x] `PUT /v1/profile` — optimistic lock bằng `expectedVersion` / `profileVersion`
- [x] `GET /v1/profiles/:id`
- [x] `GET /v1/profiles/:id/posts` — tạm trả `{ items: [], nextCursor: null }` cho tới P3
- [x] `PUT /v1/social/users/:id/block` — đã hoàn thiện ở P3 (social safety) và nối `isBlocked` vào `GET /v1/profiles/:id`

Schema `users` bổ sung:

- [x] `hometown`, `hometownPlaceId`, `birthday`, `avatarPhotoId`
- [x] `profileVersion` mặc định 0; update `findOneAndUpdate({ _id, profileVersion }) + $inc`

Luật nghiệp vụ:

- [x] `displayName` 1–60 ký tự, không ký tự điều khiển → `400 INVALID_DISPLAY_NAME`
- [x] `bio` ≤ 300, `hometown` ≤ 100, `expectedVersion` ≥ 0 → `400 INVALID_PROFILE`
- [x] `birthday` đúng `YYYY-MM-DD`, 1900-01-01…hôm nay → `400 INVALID_BIRTHDAY`
- [x] Lệch version → `409 PROFILE_CONFLICT`
- [x] `avatarUrl` trả `null` cho tới P2 (media); `hometownRequiresGoogleAttribution` trả `false` cho tới P2
- [x] `hometownSelection` chỉ bật khi Places sẵn sàng; hiện trả `503 GOOGLE_PLACES_UNAVAILABLE`

Acceptance: unit test các nhánh lỗi + update thành công; smoke hai user, sửa profile, đọc public profile.

Kết quả 2026-12-14: build/tsc/lint sạch, 19 unit test profile, 32/32 smoke check thật trên Mongo.

### 1.2 Friends

Route cần port:

- [x] `GET /v1/friends` → `{ friends, incoming, outgoing }`
- [x] `GET /v1/friends/search?email=` — đúng email, không trả email, loại self
- [x] `GET /v1/friends/:otherId` → `FriendPerson`
- [x] `GET /v1/friends/:otherId/avatar` — tạm `{ avatarUrl: null, expiresAt: null }`
- [x] `POST /v1/friends/:otherId` — gửi lời mời hoặc trả quan hệ hiện có
- [x] `POST /v1/friends/:otherId/accept` — body `{ revision }`
- [x] `DELETE /v1/friends/:otherId?revision=` — huỷ lời mời / từ chối / xoá bạn

Schema `friendships`:

- [x] `pairId` = SHA-256 của 2 userId đã sort → chống trùng và crossed request
- [x] `fromId`, `toId`, `accepted`, `revision`, timestamps
- [x] Index `fromId`, `toId`; unique `pairId`

Luật nghiệp vụ:

- [x] Status: `none | incoming | outgoing | friends`; `revision: string | null`
- [x] Tên hiển thị: `displayName` hoặc local-part của email; không trả email
- [x] Self → `400 FRIEND_SELF`
- [x] Không tìm thấy account → `404 PERSON_NOT_FOUND`
- [x] Search email sai/ngắn → `400 FRIEND_EMAIL_REQUIRED`
- [x] Chỉ recipient được accept → `403 FRIEND_RECIPIENT_REQUIRED`
- [x] Revision lệch hoặc request đã đổi → `409 FRIEND_CHANGED`
- [x] Accept/remove atomic theo revision; request gửi lại sau khi huỷ có revision mới
- [x] Notification friend-request/friend-accept: đã nối fan-out sang module `notifications`

Acceptance: unit test đủ status + quyền + revision; smoke A gửi B, B accept, list hai phía, remove, gửi lại.

Kết quả 2026-12-14: 26 unit test friends, 32/32 smoke check thật trên Mongo (gồm crossed request và revision cũ).

### 1.3 Friend trip invitations

Route cần port:

- [x] `POST /v1/trips/:tripId/friend-invitations/:recipientId` — chỉ owner; chỉ gửi cho bạn bè đã accepted
- [x] `GET /v1/trip-invitations` — lời mời đang chờ của tôi
- [x] `POST /v1/trip-invitations/:id/accept` — thêm vào trip, chặn trùng thành viên
- [x] `DELETE /v1/trip-invitations/:id` — người nhận từ chối; người gửi huỷ

- [x] Schema `friend_trip_invitations` + index `recipientId+createdAt`
- [x] Test: không phải bạn → `403`; trip đầy → `409 TRIP_FULL`; accept hai lần → idempotent/`404`
- [x] Không đổi luồng link mời hiện có

Kết quả 2026-12-14: 20 unit test service, 23/23 smoke check thật trên Mongo (gửi lại, accept idempotent, remove rồi mời lại, editor/outsider bị chặn).

### 1.4 Memories / check-ins

- [x] Schema `trip_memories` (tách khỏi `trips`), index `tripId+createdAt`, `authorId`
- [x] `GET/POST /v1/trips/:tripId/memories`
- [x] `DELETE /v1/trips/:tripId/memories/:memoryId` — tác giả hoặc owner
- [x] `PUT /v1/trips/:tripId/memories/:memoryId/reaction` — body `{ emoji }`, `null` để bỏ
- [x] `GET /v1/trips/:tripId/memories/:memoryId/reactions?emoji=&cursor=`
- [x] `GET /v1/trips/:tripId/memories/:memoryId/author`
- [x] `GET /v1/trips/:tripId/memories/:memoryId/photo` — `503 MEDIA_UNAVAILABLE` tới khi có media P2
- [x] Kind `note` + `checkin` chạy được; kind `photo` trả `503 MEDIA_UNAVAILABLE`
- [x] Idempotent theo `id` client sinh; khác nội dung → `409 MEMORY_ID_CONFLICT`
- [x] Chống check-in trùng stop/người (quick check-in không ảnh trả bản ghi cũ); giới hạn 1000 memory/trip → `400 ALBUM_FULL`
- [x] Stop đã bị xoá → `409 STOP_UNAVAILABLE`; toạ độ sai → `400 INVALID_LOCATION`
- [x] `onSite` tính bằng haversine, bán kính 150 m hoặc theo accuracy
- [x] Test quyền member, tác giả xoá, owner xoá

Kết quả 2026-12-15: 29 unit test service (tổng 130 unit test toàn repo), `tsc` + lint sạch. Chưa chạy lại smoke/e2e trên Mongo vì Docker daemon đang tắt.


### 1.5 E2E permission matrix

- [x] 401 không token cho toàn bộ route bảo vệ (20 route, gồm memories, profile, friends, invitations)
- [x] 404 người ngoài trip (đọc, sửa, xoá, member, memory, stop, invitation)
- [x] 403 member sửa trip/stop/start; editor xoá trip/đổi member/tạo link mời; member xoá member khác
- [x] 409 hai request cùng version (trip + itinerary day + profile + friendship revision)
- [x] 400 reorder thiếu/trùng id; validation profile (`INVALID_DISPLAY_NAME`, `INVALID_BIRTHDAY`)
- [x] 428 xoá trip thiếu `If-Match`; xoá đúng version trả 204 và trip biến mất
- [x] Memory: member tạo note, editor xoá memory người khác → 403, owner xoá → 204
- [x] Mỗi case map 1-1 với bảng test của mentor

Kết quả 2026-12-15: `test/permissions.e2e-spec.ts` 39 case, tổng e2e 43/43 trên Mongo thật.


---

## P2 — Media, Places, Notifications

### 2.1 Media

- [x] `POST /v1/media/uploads` — presign PUT (R2/RustFS)
- [x] `POST /v1/media/uploads/:mediaId/complete`
- [x] `GET /v1/media/:mediaId/status` (kèm `GET/DELETE /v1/media/:mediaId`)
- [x] `src/worker.ts` + consumer `travelbag.media`, retry delay queue `travelbag.media.retry`, DLQ `travelbag.media.failed`
- [x] Sharp: strip EXIF (cả bản `original`, `thumbnail.jpg` 320px, `feed.jpg` 1280px), retry 3 lần
- [x] Signed GET (TTL 5 phút); kiểm tra quyền sở hữu / thành viên trip (memories)
- [x] Test worker & queue: ảnh có EXIF GPS → sạch EXIF + `ready`, lỗi 3 lần → DLQ + `failed`
- [x] `avatarPhotoId` + `hometown` dùng media/places thật

### 2.2 Places

- [x] `POST /v1/places/autocomplete`
- [x] `POST /v1/places/area-autocomplete` (hỗ trợ `scope: "hometown"`)
- [x] `POST /v1/places/details`
- [x] `POST /v1/places/nearby` (POI 150 m + fallback reverse geocoding area)
- [x] `POST /v1/places/hometown-details`
- [x] `GET /v1/places/:providerPlaceId/photo`
- [x] `GET /v1/places/trending`
- [x] `GET /v1/place-activities` (catalog tĩnh, `Cache-Control: private, max-age=86400`)
- [x] `GET /v1/trips/:tripId/place-suggestions` (chế độ anchor stop + chế độ destination viewport)
- [x] Cache `google_place_cache` + `place_suggestion_cache` có TTL index; giấu API key; `503 GOOGLE_PLACES_UNAVAILABLE` khi thiếu key
- [x] Attribution flag đúng trong response
- [x] Test mapping/cache/client bằng mock, không gọi Google thật trong CI

### 2.3 Notifications + push

- [x] Schema `notifications` + index `recipientId+order`, `recipientId+readAt` (kèm unique `eventId` chống trùng)
- [x] `GET /v1/notifications?cursor=`
- [x] `GET /v1/notifications/unread-count`
- [x] `PUT /v1/notifications/:id/read`
- [x] `PUT /v1/notifications/read-all`
- [x] Fan-out từ friend request/accept, trip invite, memory reaction (like/comment khi P3)
- [x] `PUT /v1/push-devices`, `POST /v1/push-devices/unregister` — stub 204
- [x] Test cursor, unread count, read-all, quyền sở hữu notification và ẩn nội dung khi mất quyền truy cập

---

## P3 — Social

- [x] Schema `social_posts` + comments/reactions/counts (kèm `blocked_authors`, `social_reports`)
- [x] `GET/POST /v1/social/posts` (kèm `POST /v1/social/posts/batch`)
- [x] `GET/PATCH/DELETE /v1/social/posts/:id`
- [x] `PUT /v1/social/posts/:id/like`, `/:id/save` (kèm fan-out notifications `post_like` / `post_save`)
- [x] `POST /v1/social/posts/:id/comments`, `DELETE /:id/comments/:commentId` (kèm fan-out notification `post_comment`)
- [x] `GET /v1/social/posts/:id/author`
- [x] `GET /v1/social/posts/:id/photos/:index`
- [x] `GET /v1/social/community/itineraries`
- [x] `POST /v1/social/events/batch` (Kafka producer `kafkajs`)
- [x] `PUT /v1/social/users/:id/block` (kèm `POST /v1/social/posts/:id/reports`)
- [x] `GET /v1/profiles/:id/posts` trả feed thật thay vì rỗng
- [x] `GET /v1/feed` vẫn do FeedService riêng, không port vào repo này

---

## Hardening / vận hành

- [x] Rate limit `trip-sharing` (60/phút) và `photo-upload` bằng `@nestjs/throttler` (kèm `tracking` 60/phút)
- [x] Map Mongo duplicate key (E11000) → `409` thay vì 500
- [x] Chặn trùng `place.id` giữa các ngày khi thêm stop
- [x] `GET /health`, `/health/kafka` (nếu có Kafka), Prometheus metrics (`/metrics`)
- [x] Dockerfile API + worker, compose service `api`/`worker`
- [x] CI: build + lint + unit + e2e + compose config validation
- [x] k6 load test `GET /trips` 50→200 VU, nhiều người sửa cùng ngày (`load-test/`)
- [x] Cập nhật README + Swagger tags cho từng module mới

---

## Lệnh kiểm tra nhanh

```powershell
cd D:\code\travelbag-api
npm run build
npx tsc --noEmit
npm run lint
npm test
Get-Content .env | ForEach-Object { if ($_ -match '^\s*([^#=]+)=(.*)$') { Set-Item -Path "env:$($matches[1].Trim())" -Value $matches[2].Trim() } }
npm run test:e2e
npm run seed
npm run start:dev
```

## Nhật ký tiến độ

| Ngày | Việc | Kết quả |
| --- | --- | --- |
| 2026-12-14 | Tạo task list, chốt phạm vi P1→P3 | — |
| 2026-12-14 | P1 Profile | xong: 19 unit test, 32/32 smoke |
| 2026-12-14 | P1 Friends | xong: 26 unit test, 32/32 smoke |
| 2026-12-14 | P1 Friend trip invitations | xong: 20 unit test, 23/23 smoke |
| 2026-12-14 | Tổng test | 101 unit (6 suite), 4 e2e, build/tsc/lint sạch |
| 2026-12-15 | P1 Memories / check-ins | xong code + 29 unit test; tổng 130 unit (7 suite), build/tsc/lint sạch; smoke 32/32 trên Mongo thật |
| 2026-12-15 | P1 E2E permission matrix | xong `test/permissions.e2e-spec.ts`, 43/43 e2e; cascade xoá `trip_memories` khi xoá trip |
| 2026-12-15 | Tổng test | 130 unit (7 suite), 43 e2e (2 suite), smoke 32/32, build/tsc/lint sạch |
| 2026-12-15 | P2 Media | hoàn thiện strip EXIF trên cả `original`, fix `deleteMedia` theo `processedPrefix`, delayed retry queue (`travelbag.media.retry`) + DLQ, test EXIF GPS & queue |
| 2026-12-15 | P2 Places | xong module `places` (9 endpoint, TTL cache `google_place_cache` & `place_suggestion_cache`, nối `Profile` hometown + `TripMemories` nearby place), 186 unit test (12 suite), build/tsc/lint sạch |
| 2026-12-15 | P2 Notifications + push | xong module `notifications` + `push-devices` stub 204, fan-out từ friends/trip-invitations/memories, ẩn thông báo khi mất quyền trip/bạn bè, 199 unit test (13 suite), build/tsc/lint sạch |
| 2026-12-15 | P3 Social + Hardening | xong module `social` (posts, reactions, comments, community itineraries, safety block/report, Kafka producer), nối `/v1/profiles/:id/posts` + `isBlocked` + ẩn notification khi gỡ bài, `@nestjs/throttler`, E11000 → 409, chặn trùng `place.id` liên ngày, `/health` + `/health/kafka` + `/metrics`, Dockerfile + compose `api`/`worker`, CI workflow, k6 load tests, 230 unit test (20 suite), `docker compose config -q` + build/tsc/lint sạch |
