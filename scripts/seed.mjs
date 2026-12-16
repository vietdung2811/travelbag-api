import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

const pairIdOf = (firstId, secondId) => {
  const [a, b] = firstId < secondId ? [firstId, secondId] : [secondId, firstId];
  return sha256(`${a}:${b}`);
};

const invitationIdOf = (tripId, senderId, recipientId) =>
  sha256(JSON.stringify([tripId, senderId, recipientId]));

const notificationEventId = (recipientId, actorId, kind, tripId, dedupeKey) =>
  sha256(
    JSON.stringify([recipientId, actorId, kind, tripId ?? null, null, dedupeKey]),
  );

const buildStop = (
  id,
  dayId,
  position,
  name,
  address,
  latitude,
  longitude,
  startTime,
  endTime,
  activity,
  providerPlaceId,
  now,
) => ({
  id,
  dayId,
  position,
  name,
  note: null,
  provider: providerPlaceId ? 'google' : 'manual',
  providerPlaceId,
  placeId: null,
  address,
  latitude,
  longitude,
  photo: null,
  startTime,
  endTime,
  activity,
  createdAt: now,
  updatedAt: now,
});

const main = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is required; copy .env.example to .env first');
  }

  await mongoose.connect(uri, { dbName: process.env.MONGODB_DB || undefined });

  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 86_400_000);
  const in29Days = new Date(now.getTime() + 29 * 86_400_000);

  const users = mongoose.connection.collection('users');
  const trips = mongoose.connection.collection('trips');
  const itinerary = mongoose.connection.collection('itinerary_days');
  const friendships = mongoose.connection.collection('friendships');
  const friendInvitations = mongoose.connection.collection(
    'friend_trip_invitations',
  );
  const memories = mongoose.connection.collection('trip_memories');
  const placeCache = mongoose.connection.collection('google_place_cache');
  const notifications = mongoose.connection.collection('notifications');

  const passwordHash = await bcrypt.hash('matkhau123', 10);

  const owner = {
    _id: new mongoose.Types.ObjectId('665f1c2b9a1e4b0000001001'),
    email: 'owner@travelbag.app',
    normalizedEmail: 'owner@travelbag.app',
    passwordHash,
    displayName: 'Đào Việt Dũng',
    bio: 'Thích khám phá Đà Lạt, Hà Nội và cà phê sáng',
    hometown: 'Hà Nội',
    hometownPlaceId: null,
    birthday: '2002-05-15',
    avatarPhotoId: null,
    profileVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
  const editor = {
    _id: new mongoose.Types.ObjectId('665f1c2b9a1e4b0000001002'),
    email: 'editor@travelbag.app',
    normalizedEmail: 'editor@travelbag.app',
    passwordHash,
    displayName: 'Minh Anh',
    bio: 'Chuyên săn quán cà phê view đẹp',
    hometown: 'Đà Nẵng',
    hometownPlaceId: null,
    birthday: '2001-09-10',
    avatarPhotoId: null,
    profileVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
  const member = {
    _id: new mongoose.Types.ObjectId('665f1c2b9a1e4b0000001003'),
    email: 'member@travelbag.app',
    normalizedEmail: 'member@travelbag.app',
    passwordHash,
    displayName: 'Quốc Bảo',
    bio: 'Đi đâu cũng chụp ảnh check-in',
    hometown: 'TP. Hồ Chí Minh',
    hometownPlaceId: null,
    birthday: '2000-11-22',
    avatarPhotoId: null,
    profileVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
  const incomingFriend = {
    _id: new mongoose.Types.ObjectId('665f1c2b9a1e4b0000001004'),
    email: 'friend@travelbag.app',
    normalizedEmail: 'friend@travelbag.app',
    passwordHash,
    displayName: 'Thu Hà',
    bio: 'Team mê ẩm thực địa phương',
    hometown: 'Huế',
    hometownPlaceId: null,
    birthday: '2002-03-08',
    avatarPhotoId: null,
    profileVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
  const outsider = {
    _id: new mongoose.Types.ObjectId('665f1c2b9a1e4b0000001005'),
    email: 'outsider@travelbag.app',
    normalizedEmail: 'outsider@travelbag.app',
    passwordHash,
    displayName: 'Khách Lạ',
    bio: null,
    hometown: null,
    hometownPlaceId: null,
    birthday: null,
    avatarPhotoId: null,
    profileVersion: 0,
    createdAt: now,
    updatedAt: now,
  };

  const allUsers = [owner, editor, member, incomingFriend, outsider];
  const ownerId = owner._id.toString();
  const editorId = editor._id.toString();
  const memberId = member._id.toString();
  const incomingFriendId = incomingFriend._id.toString();

  const seedEmails = allUsers.map((entry) => entry.email);
  const seedTripIds = ['seed-trip', 'seed-trip-hanoi', 'seed-trip-danang'];
  const seedPlaceIds = [
    'ChIJ-seed-dalat',
    'ChIJ-seed-hxh',
    'ChIJ-seed-datanla',
    'ChIJ-seed-tuimoto',
    'ChIJ-seed-vanmieu',
  ];

  await users.deleteMany({
    $or: [
      { email: { $in: seedEmails } },
      { _id: { $in: allUsers.map((entry) => entry._id) } },
    ],
  });
  await users.insertMany(allUsers);

  await trips.deleteMany({ id: { $in: seedTripIds } });
  await itinerary.deleteMany({ tripId: { $in: seedTripIds } });
  await memories.deleteMany({ tripId: { $in: seedTripIds } });
  await friendInvitations.deleteMany({ tripId: { $in: seedTripIds } });
  await friendships.deleteMany({
    pairId: {
      $in: [
        pairIdOf(ownerId, editorId),
        pairIdOf(ownerId, memberId),
        pairIdOf(ownerId, incomingFriendId),
      ],
    },
  });
  await notifications.deleteMany({ recipientId: ownerId });
  await placeCache.deleteMany({ providerPlaceId: { $in: seedPlaceIds } });

  await trips.insertMany([
    {
      id: 'seed-trip',
      ownerId,
      members: [
        { userId: editorId, role: 'editor', joinedAt: now },
        { userId: memberId, role: 'member', joinedAt: now },
      ],
      invitation: null,
      name: 'Đà Lạt 3 ngày',
      startDate: '2026-12-15',
      numberOfDays: 3,
      destinations: [
        {
          provider: 'google',
          providerPlaceId: 'ChIJ-seed-dalat',
          placeId: null,
        },
      ],
      note: 'Chuyến đi Đà Lạt săn mây và cà phê',
      status: 'active',
      startedAt: now,
      completedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'seed-trip-hanoi',
      ownerId,
      members: [],
      invitation: null,
      name: 'Hà Nội Cuối Tuần',
      startDate: '2026-12-20',
      numberOfDays: 2,
      destinations: [],
      note: 'Lịch trình nháp để test start/update/delete',
      status: 'draft',
      startedAt: null,
      completedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'seed-trip-danang',
      ownerId: editorId,
      members: [],
      invitation: null,
      name: 'Đà Nẵng - Hội An',
      startDate: '2026-12-26',
      numberOfDays: 2,
      destinations: [],
      note: 'Trip của Minh Anh mời Dũng tham gia',
      status: 'draft',
      startedAt: null,
      completedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await itinerary.insertMany([
    {
      tripId: 'seed-trip',
      dayId: 'seed-day-1',
      dayNumber: 1,
      date: '2026-12-15',
      version: 1,
      places: [
        buildStop(
          'seed-stop-1',
          'seed-day-1',
          0,
          'Hồ Xuân Hương',
          'Phường 1, TP. Đà Lạt',
          11.9404,
          108.4583,
          '08:00',
          '10:00',
          'sightseeing',
          'ChIJ-seed-hxh',
          now,
        ),
        buildStop(
          'seed-stop-2',
          'seed-day-1',
          1,
          'Tiệm Cà Phê Túi Mơ To',
          'Hẻm 31 Sào Nam, Phường 11, TP. Đà Lạt',
          11.9548,
          108.4721,
          '10:30',
          '12:00',
          'cafe',
          'ChIJ-seed-tuimoto',
          now,
        ),
        buildStop(
          'seed-stop-3',
          'seed-day-1',
          2,
          'Quảng Trường Lâm Viên',
          'Đường Trần Quốc Toản, Phường 1, TP. Đà Lạt',
          11.9383,
          108.4451,
          '16:00',
          '18:00',
          'photo',
          null,
          now,
        ),
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      tripId: 'seed-trip',
      dayId: 'seed-day-2',
      dayNumber: 2,
      date: '2026-12-16',
      version: 1,
      places: [
        buildStop(
          'seed-stop-4',
          'seed-day-2',
          0,
          'Thác Datanla',
          'QL20 Đèo Prenn, Phường 3, TP. Đà Lạt',
          11.9036,
          108.4494,
          '09:00',
          '11:30',
          'outdoor',
          'ChIJ-seed-datanla',
          now,
        ),
        buildStop(
          'seed-stop-5',
          'seed-day-2',
          1,
          'Đồi Chè Cầu Đất',
          'Xuân Trường, TP. Đà Lạt',
          11.8328,
          108.5635,
          '14:00',
          '16:30',
          'sightseeing',
          null,
          now,
        ),
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      tripId: 'seed-trip',
      dayId: 'seed-day-3',
      dayNumber: 3,
      date: '2026-12-17',
      version: 1,
      places: [
        buildStop(
          'seed-stop-6',
          'seed-day-3',
          0,
          'Chợ Đà Lạt',
          'Nguyễn Thị Minh Khai, Phường 1, TP. Đà Lạt',
          11.9425,
          108.4368,
          '08:30',
          '10:30',
          'shopping',
          null,
          now,
        ),
        buildStop(
          'seed-stop-7',
          'seed-day-3',
          1,
          'Bánh Mì Xíu Mại Hoàng Diệu',
          '26 Hoàng Diệu, Phường 5, TP. Đà Lạt',
          11.9441,
          108.4302,
          '11:00',
          '12:00',
          'dining',
          null,
          now,
        ),
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      tripId: 'seed-trip-hanoi',
      dayId: 'hanoi-day-1',
      dayNumber: 1,
      date: '2026-12-20',
      version: 1,
      places: [
        buildStop(
          'hanoi-stop-1',
          'hanoi-day-1',
          0,
          'Văn Miếu - Quốc Tử Giám',
          '58 Quốc Tử Giám, Đống Đa, Hà Nội',
          21.0277,
          105.8355,
          '09:00',
          '11:00',
          'sightseeing',
          'ChIJ-seed-vanmieu',
          now,
        ),
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      tripId: 'seed-trip-hanoi',
      dayId: 'hanoi-day-2',
      dayNumber: 2,
      date: '2026-12-21',
      version: 1,
      places: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      tripId: 'seed-trip-danang',
      dayId: 'danang-day-1',
      dayNumber: 1,
      date: '2026-12-26',
      version: 1,
      places: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      tripId: 'seed-trip-danang',
      dayId: 'danang-day-2',
      dayNumber: 2,
      date: '2026-12-27',
      version: 1,
      places: [],
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await friendships.insertMany([
    {
      pairId: pairIdOf(ownerId, editorId),
      fromId: ownerId,
      toId: editorId,
      accepted: true,
      revision: 'seed-rev-editor',
      createdAt: now,
      updatedAt: now,
    },
    {
      pairId: pairIdOf(ownerId, memberId),
      fromId: ownerId,
      toId: memberId,
      accepted: true,
      revision: 'seed-rev-member',
      createdAt: now,
      updatedAt: now,
    },
    {
      pairId: pairIdOf(ownerId, incomingFriendId),
      fromId: incomingFriendId,
      toId: ownerId,
      accepted: false,
      revision: 'seed-rev-incoming',
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const inviteId = invitationIdOf('seed-trip-danang', editorId, ownerId);
  await friendInvitations.insertOne({
    id: inviteId,
    tripId: 'seed-trip-danang',
    senderId: editorId,
    recipientId: ownerId,
    expiresAt: in7Days,
    accepted: false,
    round: 'seed-round-1',
    createdAt: now,
    updatedAt: now,
  });

  await memories.insertMany([
    {
      id: 'memory_seed_checkin_1',
      tripId: 'seed-trip',
      authorId: ownerId,
      authorName: owner.displayName,
      kind: 'checkin',
      stopId: 'seed-stop-1',
      stopName: 'Hồ Xuân Hương',
      stopProviderId: 'ChIJ-seed-hxh',
      stopPlaceId: null,
      dayDate: '2026-12-15',
      text: 'Sáng sớm Đà Lạt se lạnh, chạy bộ quanh hồ siêu thích!',
      photoId: null,
      captureLatitude: 11.9405,
      captureLongitude: 108.4584,
      captureAccuracy: 15,
      onSite: true,
      reactions: [{ userId: editorId, emoji: '❤️', reactedAt: now }],
      createdAt: new Date(now.getTime() - 3_600_000),
      updatedAt: now,
    },
    {
      id: 'memory_seed_note_2',
      tripId: 'seed-trip',
      authorId: editorId,
      authorName: editor.displayName,
      kind: 'note',
      stopId: 'seed-stop-2',
      stopName: 'Tiệm Cà Phê Túi Mơ To',
      stopProviderId: 'ChIJ-seed-tuimoto',
      stopPlaceId: null,
      dayDate: '2026-12-15',
      text: 'Cà phê view thung lũng cúc họa mi cực chill',
      photoId: null,
      captureLatitude: null,
      captureLongitude: null,
      captureAccuracy: null,
      onSite: null,
      reactions: [{ userId: ownerId, emoji: '😍', reactedAt: now }],
      createdAt: new Date(now.getTime() - 1_800_000),
      updatedAt: now,
    },
    {
      id: 'memory_seed_checkin_3',
      tripId: 'seed-trip',
      authorId: memberId,
      authorName: member.displayName,
      kind: 'checkin',
      stopId: 'seed-stop-3',
      stopName: 'Quảng Trường Lâm Viên',
      stopProviderId: null,
      stopPlaceId: null,
      dayDate: '2026-12-15',
      text: 'Check-in nụ hoa Atiso!',
      photoId: null,
      captureLatitude: 11.9383,
      captureLongitude: 108.4452,
      captureAccuracy: 20,
      onSite: true,
      reactions: [],
      createdAt: new Date(now.getTime() - 600_000),
      updatedAt: now,
    },
  ]);

  await placeCache.insertMany([
    {
      providerPlaceId: 'ChIJ-seed-dalat',
      name: 'Đà Lạt',
      address: 'TP. Đà Lạt, Lâm Đồng, Việt Nam',
      latitude: 11.9404,
      longitude: 108.4583,
      viewport: {
        southwestLatitude: 11.8,
        southwestLongitude: 108.3,
        northeastLatitude: 12.05,
        northeastLongitude: 108.65,
      },
      types: ['locality', 'political'],
      photoResourceName: null,
      rating: 4.8,
      userRatingCount: 50000,
      countryCode: 'VN',
      countryName: 'Vietnam',
      regionCode: 'VN',
      isDetailed: true,
      fetchedAt: now,
      expiresAt: in29Days,
      createdAt: now,
      updatedAt: now,
    },
    {
      providerPlaceId: 'ChIJ-seed-hxh',
      name: 'Hồ Xuân Hương',
      address: 'Phường 1, TP. Đà Lạt, Lâm Đồng',
      latitude: 11.9404,
      longitude: 108.4583,
      viewport: null,
      types: ['tourist_attraction', 'park'],
      photoResourceName: null,
      rating: 4.6,
      userRatingCount: 18500,
      countryCode: 'VN',
      countryName: 'Vietnam',
      regionCode: 'VN',
      isDetailed: true,
      fetchedAt: now,
      expiresAt: in29Days,
      createdAt: now,
      updatedAt: now,
    },
    {
      providerPlaceId: 'ChIJ-seed-tuimoto',
      name: 'Tiệm Cà Phê Túi Mơ To',
      address: 'Hẻm 31 Sào Nam, Phường 11, TP. Đà Lạt',
      latitude: 11.9548,
      longitude: 108.4721,
      viewport: null,
      types: ['cafe'],
      photoResourceName: null,
      rating: 4.5,
      userRatingCount: 9200,
      countryCode: 'VN',
      countryName: 'Vietnam',
      regionCode: 'VN',
      isDetailed: true,
      fetchedAt: now,
      expiresAt: in29Days,
      createdAt: now,
      updatedAt: now,
    },
    {
      providerPlaceId: 'ChIJ-seed-datanla',
      name: 'Thác Datanla',
      address: 'QL20 Đèo Prenn, Phường 3, TP. Đà Lạt',
      latitude: 11.9036,
      longitude: 108.4494,
      viewport: null,
      types: ['tourist_attraction', 'natural_feature'],
      photoResourceName: null,
      rating: 4.4,
      userRatingCount: 14300,
      countryCode: 'VN',
      countryName: 'Vietnam',
      regionCode: 'VN',
      isDetailed: true,
      fetchedAt: now,
      expiresAt: in29Days,
      createdAt: now,
      updatedAt: now,
    },
    {
      providerPlaceId: 'ChIJ-seed-vanmieu',
      name: 'Văn Miếu - Quốc Tử Giám',
      address: '58 Quốc Tử Giám, Đống Đa, Hà Nội',
      latitude: 21.0277,
      longitude: 105.8355,
      viewport: null,
      types: ['tourist_attraction', 'historical_landmark'],
      photoResourceName: null,
      rating: 4.7,
      userRatingCount: 31200,
      countryCode: 'VN',
      countryName: 'Vietnam',
      regionCode: 'VN',
      isDetailed: true,
      fetchedAt: now,
      expiresAt: in29Days,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await notifications.insertMany([
    {
      eventId: notificationEventId(
        ownerId,
        incomingFriendId,
        'friend_request',
        null,
        'seed-rev-incoming',
      ),
      recipientId: ownerId,
      actorId: incomingFriendId,
      kind: 'friend_request',
      tripId: null,
      postId: null,
      title: null,
      order: now.getTime(),
      readAt: null,
      createdAt: now,
    },
    {
      eventId: notificationEventId(
        ownerId,
        editorId,
        'trip_invitation',
        'seed-trip-danang',
        'seed-round-1',
      ),
      recipientId: ownerId,
      actorId: editorId,
      kind: 'trip_invitation',
      tripId: 'seed-trip-danang',
      postId: null,
      title: 'Đà Nẵng - Hội An',
      order: now.getTime() - 10_000,
      readAt: null,
      createdAt: new Date(now.getTime() - 10_000),
    },
    {
      eventId: notificationEventId(
        ownerId,
        editorId,
        'memory_reaction',
        'seed-trip',
        'memory_seed_checkin_1',
      ),
      recipientId: ownerId,
      actorId: editorId,
      kind: 'memory_reaction',
      tripId: 'seed-trip',
      postId: null,
      title: 'Đà Lạt 3 ngày',
      order: now.getTime() - 60_000,
      readAt: new Date(now.getTime() - 30_000),
      createdAt: new Date(now.getTime() - 60_000),
    },
  ]);

  console.log('Seeded TravelBag demo dataset successfully:');
  console.log('  Primary demo account : owner@travelbag.app / matkhau123');
  console.log('  Companion accounts   : editor@travelbag.app, member@travelbag.app, friend@travelbag.app, outsider@travelbag.app (password: matkhau123)');
  console.log('  Trips                : seed-trip (active, 3 days, 7 stops), seed-trip-hanoi (draft), seed-trip-danang (invite pending)');
  console.log('  Trip invitation ID   :', inviteId);
  console.log('  Friend request rev   : seed-rev-incoming (from friend@travelbag.app)');
  console.log('  Memories             : 3 items in seed-trip');
  console.log('  Cached places        : 5 items in google_place_cache');
  console.log('  Notifications        : 3 items for owner@travelbag.app (2 unread)');

  await mongoose.disconnect();
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
