import { expect, test, type Page, type Route } from '@playwright/test';

const USER = { id: 'u-owner', email: 'owner@travelbag.app' };
const MEMBER = {
  userId: 'u-member',
  name: 'Minh',
  role: 'member',
  isYou: false,
};
const OWNER_MEMBER = {
  userId: USER.id,
  name: 'Dũng',
  role: 'owner',
  isYou: true,
};

type MockPlace = {
  id: string;
  dayId: string;
  position: number;
  name: string;
  note: string | null;
  provider: 'manual' | 'google';
  providerPlaceId: string | null;
  placeId: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  photo: string | null;
  startTime: string | null;
  endTime: string | null;
  activity: string | null;
  createdAt: string;
  updatedAt: string;
};

type MockDay = {
  id: string;
  tripId: string;
  dayNumber: number;
  date: string;
  version: number;
  isFinalized: boolean;
  finalizedAt: string | null;
  finalizedBy: string | null;
  finalizedByName: string | null;
  places: MockPlace[];
};

const fulfillJson = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

const setupAuthenticatedMocks = async (page: Page) => {
  const days: MockDay[] = [
    {
      id: 'day-1',
      tripId: 'trip-1',
      dayNumber: 1,
      date: '2026-12-20',
      version: 1,
      isFinalized: false,
      finalizedAt: null,
      finalizedBy: null,
      finalizedByName: null,
      places: [
        {
          id: 'stop-1',
          dayId: 'day-1',
          position: 0,
          name: 'Hồ Xuân Hương',
          note: 'Đi dạo buổi sáng',
          provider: 'manual',
          providerPlaceId: null,
          placeId: null,
          address: 'Trung tâm Đà Lạt',
          latitude: 11.9404,
          longitude: 108.4583,
          photo: null,
          startTime: '09:00',
          endTime: '10:30',
          activity: 'sightseeing',
          createdAt: '2026-12-17T00:00:00.000Z',
          updatedAt: '2026-12-17T00:00:00.000Z',
        },
      ],
    },
    {
      id: 'day-2',
      tripId: 'trip-1',
      dayNumber: 2,
      date: '2026-12-21',
      version: 1,
      isFinalized: false,
      finalizedAt: null,
      finalizedBy: null,
      finalizedByName: null,
      places: [],
    },
  ];

  const tripState = {
    id: 'trip-1',
    name: 'Đà Lạt 2 ngày',
    startDate: '2026-12-20',
    numberOfDays: 2,
    status: 'draft' as const,
    version: 1,
    createdAt: '2026-12-17T00:00:00.000Z',
    updatedAt: '2026-12-17T00:00:00.000Z',
    role: 'owner' as const,
    requireApproval: false,
    memberCount: 2,
    note: 'Nhớ mang áo ấm',
    startedAt: null,
    completedAt: null,
    days,
  };

  const summaries = [
    {
      id: 'trip-1',
      name: tripState.name,
      startDate: tripState.startDate,
      numberOfDays: tripState.numberOfDays,
      status: tripState.status,
      version: tripState.version,
      createdAt: tripState.createdAt,
      updatedAt: tripState.updatedAt,
      role: tripState.role,
      memberCount: tripState.memberCount,
      stopCount: 1,
      previewPlaceNames: ['Hồ Xuân Hương'],
    },
  ];

  const checklistItems: Array<{
    id: string;
    tripId: string;
    title: string;
    category: string;
    quantity: number;
    checked: boolean;
    checkedBy: string | null;
    checkedByName: string | null;
    assigneeId: string | null;
    assigneeName: string | null;
    version: number;
    createdAt: string;
    updatedAt: string;
  }> = [
    {
      id: 'chk-1',
      tripId: 'trip-1',
      title: 'Áo khoác gió',
      category: 'clothing',
      quantity: 2,
      checked: false,
      checkedBy: null,
      checkedByName: null,
      assigneeId: USER.id,
      assigneeName: 'Dũng',
      version: 1,
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
    },
  ];

  const expenses: Array<{
    id: string;
    tripId: string;
    title: string;
    amountMinor: number;
    currency: 'VND';
    paidBy: string;
    paidByName: string;
    splitType: 'equal';
    splits: Array<{ userId: string; userName: string; amountMinor: number }>;
    expenseDate: string;
    note: string | null;
    version: number;
    canEdit: boolean;
    createdAt: string;
    updatedAt: string;
  }> = [];

  const profileState = {
    displayName: 'Dũng',
    email: USER.email,
    bio: 'Đam mê du lịch khám phá',
    hometown: null,
    birthday: '1999-08-20',
    avatarPhotoId: null,
    avatarUrl: null,
    version: 1,
    hometownPlaceId: null,
    hometownRequiresGoogleAttribution: false,
  };

  const friendsState = {
    friends: [
      {
        userId: 'u-friend-1',
        name: 'Lan Anh',
        avatarUrl: null,
        status: 'friends' as const,
        revision: 'rev-f1',
      },
    ],
    incoming: [
      {
        userId: 'u-in-1',
        name: 'Hoàng Nam',
        avatarUrl: null,
        status: 'incoming' as const,
        revision: 'rev-in1',
      },
    ],
    outgoing: [] as Array<{
      userId: string;
      name: string;
      avatarUrl: null;
      status: 'outgoing';
      revision: string;
    }>,
  };

  const tripInvitationsState = [
    {
      id: 'inv-e2e-1',
      tripId: 'trip-2',
      tripName: 'Phú Quốc 4 ngày',
      organizer: 'Lan Anh',
      startDate: '2026-12-20',
      numberOfDays: 4,
      expiresAt: '2026-12-27T00:00:00.000Z',
    },
  ];

  await page.routeWebSocket('**/socket.io/**', (ws) => ws.close());
  await page.route('**/socket.io/**', (route) => route.abort());
  await page.route('https://*.tile.openstreetmap.org/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.alloc(0),
    }),
  );

  await page.route('http://127.0.0.1:4173/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();

    if (path === '/v1/auth/refresh' && method === 'POST') {
      return fulfillJson(route, {
        user: USER,
        accessToken: 'e2e-access-token',
        accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
      });
    }

    if (path === '/v1/auth/login' && method === 'POST') {
      const body = req.postDataJSON() as { email: string; password: string };
      if (body.password !== 'matkhau123') {
        return fulfillJson(
          route,
          { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials' },
          401,
        );
      }
      return fulfillJson(route, {
        user: USER,
        accessToken: 'e2e-access-token',
        accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
      });
    }

    if (path === '/v1/notifications/unread-count') {
      return fulfillJson(route, { unreadCount: 0 });
    }

    if (path === '/v1/profile' && method === 'GET') {
      return fulfillJson(route, profileState);
    }

    if (path === '/v1/profile' && method === 'PUT') {
      const body = req.postDataJSON() as {
        displayName?: string;
        bio?: string | null;
        birthday?: string | null;
      };
      if (body.displayName) {
        profileState.displayName = body.displayName;
      }
      profileState.bio = body.bio ?? null;
      profileState.birthday = body.birthday ?? null;
      profileState.version += 1;
      return fulfillJson(route, profileState);
    }

    if (path === '/v1/profiles/u-friend-1' && method === 'GET') {
      return fulfillJson(route, {
        userId: 'u-friend-1',
        displayName: 'Lan Anh',
        bio: 'Yêu cà phê Đà Lạt',
        hometown: null,
        avatarUrl: null,
        isYou: false,
        hometownRequiresGoogleAttribution: false,
        isBlocked: false,
      });
    }

    if (path === '/v1/friends' && method === 'GET') {
      return fulfillJson(route, friendsState);
    }

    if (path === '/v1/friends/search' && method === 'GET') {
      return fulfillJson(route, [
        {
          userId: 'u-search-1',
          name: 'Tuấn Kiệt',
          avatarUrl: null,
          status: 'none',
          revision: null,
        },
      ]);
    }

    if (path === '/v1/friends/u-search-1' && method === 'POST') {
      const created = {
        userId: 'u-search-1',
        name: 'Tuấn Kiệt',
        avatarUrl: null,
        status: 'outgoing' as const,
        revision: 'rev-out-1',
      };
      friendsState.outgoing.push(created);
      return fulfillJson(route, created);
    }

    if (path === '/v1/trip-invitations' && method === 'GET') {
      return fulfillJson(route, tripInvitationsState);
    }

    if (
      path === '/v1/trips/trip-1/friend-invitations/u-friend-1' &&
      method === 'POST'
    ) {
      return route.fulfill({ status: 204 });
    }

    if (path === '/v1/trips/summaries' && method === 'GET') {
      return fulfillJson(route, summaries);
    }

    if (path === '/v1/trips' && method === 'POST') {
      const body = req.postDataJSON() as {
        name: string;
        startDate: string;
        numberOfDays: number;
        note?: string;
        requireApproval?: boolean;
      };
      tripState.name = body.name;
      tripState.note = body.note ?? '';
      tripState.requireApproval = Boolean(body.requireApproval);
      summaries[0].name = body.name;
      return fulfillJson(route, tripState, 201);
    }

    if (path === '/v1/trips/trip-1' && method === 'GET') {
      return fulfillJson(route, tripState);
    }

    if (path === '/v1/trips/trip-1' && method === 'PATCH') {
      const body = req.postDataJSON() as {
        name?: string;
        note?: string;
        requireApproval?: boolean;
      };
      if (body.name !== undefined) {
        tripState.name = body.name;
      }
      if (body.note !== undefined) {
        tripState.note = body.note;
      }
      if (body.requireApproval !== undefined) {
        tripState.requireApproval = body.requireApproval;
      }
      tripState.version += 1;
      return fulfillJson(route, tripState);
    }

    if (path === '/v1/trips/trip-1/days/day-1/places' && method === 'POST') {
      const body = req.postDataJSON() as {
        name: string;
        startTime?: string;
        endTime?: string;
        note?: string;
        latitude?: number;
        longitude?: number;
      };
      const added: MockPlace = {
        id: `stop-${days[0].places.length + 1}`,
        dayId: 'day-1',
        position: days[0].places.length,
        name: body.name,
        note: body.note ?? null,
        provider: 'manual',
        providerPlaceId: null,
        placeId: null,
        address: null,
        latitude: body.latitude ?? null,
        longitude: body.longitude ?? null,
        photo: null,
        startTime: body.startTime ?? null,
        endTime: body.endTime ?? null,
        activity: null,
        createdAt: '2026-12-18T00:00:00.000Z',
        updatedAt: '2026-12-18T00:00:00.000Z',
      };
      days[0].places = [...days[0].places, added].sort((a, b) =>
        (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99'),
      );
      days[0].version += 1;
      return fulfillJson(route, days[0], 201);
    }

    if (
      path === '/v1/trips/trip-1/days/day-1/places/order' &&
      method === 'POST'
    ) {
      const body = req.postDataJSON() as { placeIds: string[] };
      const byId = new Map(days[0].places.map((item) => [item.id, item]));
      days[0].places = body.placeIds
        .map((id, idx) => {
          const place = byId.get(id);
          return place ? { ...place, position: idx } : null;
        })
        .filter((item): item is MockPlace => item !== null);
      days[0].version += 1;
      return fulfillJson(route, days[0]);
    }

    if (path === '/v1/trips/trip-1/days/day-1/finalize' && method === 'POST') {
      days[0].isFinalized = true;
      days[0].finalizedBy = USER.id;
      days[0].finalizedByName = 'Dũng';
      days[0].version += 1;
      return fulfillJson(route, days[0]);
    }

    if (
      path === '/v1/trips/trip-1/days/day-1/unfinalize' &&
      method === 'POST'
    ) {
      days[0].isFinalized = false;
      days[0].finalizedBy = null;
      days[0].finalizedByName = null;
      days[0].version += 1;
      return fulfillJson(route, days[0]);
    }

    if (path === '/v1/trips/trip-1/days/day-1/history' && method === 'GET') {
      return fulfillJson(route, {
        items: [
          {
            id: 'rev-2',
            tripId: 'trip-1',
            dayId: 'day-1',
            version: days[0].version,
            action: 'day_finalized',
            actorId: USER.id,
            actorName: 'Dũng',
            summary: 'Chốt lịch trình Ngày 1',
            details: null,
            placeCount: days[0].places.length,
            createdAt: '2026-12-28T03:00:00.000Z',
          },
        ],
        page: 1,
        limit: 5,
        total: 1,
        totalPages: 1,
      });
    }

    if (path === '/v1/trips/trip-1/days/day-1/proposals' && method === 'GET') {
      return fulfillJson(route, []);
    }

    if (path === '/v1/trips/trip-1/members' && method === 'GET') {
      return fulfillJson(route, {
        members: [OWNER_MEMBER, MEMBER],
        invitationExpiresAt: null,
      });
    }

    if (path === '/v1/trips/trip-1/checklist' && method === 'GET') {
      const checked = checklistItems.filter((i) => i.checked).length;
      return fulfillJson(route, {
        items: checklistItems,
        summary: {
          total: checklistItems.length,
          checked,
          assignedToMe: checklistItems.filter((i) => i.assigneeId === USER.id)
            .length,
          uncheckedAssignedToMe: checklistItems.filter(
            (i) => i.assigneeId === USER.id && !i.checked,
          ).length,
        },
      });
    }

    if (path === '/v1/trips/trip-1/checklist' && method === 'POST') {
      const body = req.postDataJSON() as {
        title: string;
        category: string;
        quantity: number;
        assigneeId: string | null;
      };
      const created = {
        id: `chk-${checklistItems.length + 1}`,
        tripId: 'trip-1',
        title: body.title,
        category: body.category,
        quantity: body.quantity,
        checked: false,
        checkedBy: null,
        checkedByName: null,
        assigneeId: body.assigneeId,
        assigneeName: body.assigneeId === USER.id ? 'Dũng' : null,
        version: 1,
        createdAt: '2026-12-28T00:00:00.000Z',
        updatedAt: '2026-12-28T00:00:00.000Z',
      };
      checklistItems.push(created);
      return fulfillJson(route, created, 201);
    }

    if (path === '/v1/trips/trip-1/expenses' && method === 'GET') {
      return fulfillJson(route, { expenses, settlements: [] });
    }

    if (path === '/v1/trips/trip-1/expenses' && method === 'POST') {
      const body = req.postDataJSON() as {
        title: string;
        amountMinor: number;
        expenseDate: string;
        note?: string | null;
      };
      const half = Math.floor(body.amountMinor / 2);
      const created = {
        id: `exp-${expenses.length + 1}`,
        tripId: 'trip-1',
        title: body.title,
        amountMinor: body.amountMinor,
        currency: 'VND' as const,
        paidBy: USER.id,
        paidByName: 'Dũng',
        splitType: 'equal' as const,
        splits: [
          { userId: USER.id, userName: 'Dũng', amountMinor: half },
          {
            userId: MEMBER.userId,
            userName: MEMBER.name,
            amountMinor: body.amountMinor - half,
          },
        ],
        expenseDate: body.expenseDate,
        note: body.note ?? null,
        version: 1,
        canEdit: true,
        createdAt: '2026-12-28T00:00:00.000Z',
        updatedAt: '2026-12-28T00:00:00.000Z',
      };
      expenses.push(created);
      return fulfillJson(route, created, 201);
    }

    if (path === '/v1/trips/trip-1/expenses/summary' && method === 'GET') {
      const totalSpentMinor = expenses.reduce((s, e) => s + e.amountMinor, 0);
      const half = Math.floor(totalSpentMinor / 2);
      return fulfillJson(route, {
        totalSpentMinor,
        expenseCount: expenses.length,
        settlementCount: 0,
        algorithm: 'dp',
        balances: [
          {
            userId: USER.id,
            userName: 'Dũng',
            paidMinor: totalSpentMinor,
            owedMinor: half,
            netMinor: totalSpentMinor - half,
          },
          {
            userId: MEMBER.userId,
            userName: MEMBER.name,
            paidMinor: 0,
            owedMinor: totalSpentMinor - half,
            netMinor: -(totalSpentMinor - half),
          },
        ],
        transfers:
          totalSpentMinor > 0
            ? [
                {
                  fromUserId: MEMBER.userId,
                  fromUserName: MEMBER.name,
                  toUserId: USER.id,
                  toUserName: 'Dũng',
                  amountMinor: totalSpentMinor - half,
                },
              ]
            : [],
      });
    }

    if (path === '/v1/trips/trip-1/memories' && method === 'GET') {
      return fulfillJson(route, []);
    }

    if (path === '/v1/trips/trip-1/bookings' && method === 'GET') {
      return fulfillJson(route, []);
    }

    return fulfillJson(route, { message: `Unhandled ${method} ${path}` }, 404);
  });

  await page.route('https://valhalla1.openstreetmap.de/**', (route) =>
    route.fulfill({ status: 503, body: '' }),
  );
  await page.route('https://router.project-osrm.org/**', (route) =>
    route.fulfill({ status: 503, body: '' }),
  );
  await page.route('https://api.open-meteo.com/**', (route) => {
    const url = new URL(route.request().url());
    const lats = (url.searchParams.get('latitude') ?? '').split(',');
    const one = {
      daily: {
        time: ['2026-12-20', '2026-12-21'],
        weather_code: [1, 63],
        temperature_2m_min: [16, 15],
        temperature_2m_max: [25, 22],
        precipitation_probability_max: [15, 75],
      },
    };
    return fulfillJson(
      route,
      lats.length > 1 ? lats.map(() => one) : one,
    );
  });
  await page.route('https://archive-api.open-meteo.com/**', (route) => {
    const url = new URL(route.request().url());
    const lats = (url.searchParams.get('latitude') ?? '').split(',');
    const start = url.searchParams.get('start_date') ?? '2026-12-20';
    const end = url.searchParams.get('end_date') ?? start;
    const dates = start === end ? [start] : [start, end];
    const one = {
      daily: {
        time: dates,
        weather_code: dates.map(() => 1),
        temperature_2m_min: dates.map(() => 16),
        temperature_2m_max: dates.map(() => 25),
        precipitation_sum: dates.map(() => 0),
      },
    };
    return fulfillJson(
      route,
      lats.length > 1 ? lats.map(() => one) : one,
    );
  });
};

test.describe('TravelBag Core Browser E2E', () => {
  test('validates password error toast on Login and signs in to Trips', async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    await page.routeWebSocket('**/socket.io/**', (ws) => ws.close());
    await page.route('**/socket.io/**', (route) => route.abort());
    await page.route('**/v1/**', async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === '/v1/auth/refresh') {
        return fulfillJson(route, { code: 'UNAUTHORIZED' }, 401);
      }
      if (path === '/v1/auth/login') {
        const body = req.postDataJSON() as { password: string };
        if (body.password !== 'matkhau123') {
          return fulfillJson(
            route,
            { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials' },
            401,
          );
        }
        return fulfillJson(route, {
          user: USER,
          accessToken: 'e2e-token',
          accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
        });
      }
      if (path === '/v1/notifications/unread-count') {
        return fulfillJson(route, { unreadCount: 0 });
      }
      if (path === '/v1/profile') {
        return fulfillJson(route, {
          displayName: 'Dũng',
          email: USER.email,
          bio: null,
          hometown: null,
          birthday: null,
          avatarPhotoId: null,
          avatarUrl: null,
          version: 1,
          hometownPlaceId: null,
          hometownRequiresGoogleAttribution: false,
        });
      }
      if (path === '/v1/friends') {
        return fulfillJson(route, { friends: [], incoming: [], outgoing: [] });
      }
      if (path === '/v1/trip-invitations') {
        return fulfillJson(route, []);
      }
      if (path === '/v1/trips/summaries') {
        return fulfillJson(route, []);
      }
      return fulfillJson(route, {}, 404);
    });

    await page.goto('/login');
    await page.getByLabel('Email').fill('owner@travelbag.app');
    await page.getByLabel('Mật khẩu').fill('123');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();

    await expect(page.getByTestId('toast-item')).toContainText(
      'Mật khẩu phải có ít nhất 6 ký tự.',
    );

    await page.getByLabel('Mật khẩu').fill('matkhau123');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();

    await expect(page).toHaveURL(/\/trips$/);
    await expect(
      page.getByRole('heading', { name: 'Chuyến đi của bạn' }),
    ).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('runs Trip creation, itinerary manual stop with time, day finalize/history, and modal keyboard focus', async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));
    await setupAuthenticatedMocks(page);

    await page.goto('/trips');
    await expect(page.getByText('Đà Lạt 2 ngày')).toBeVisible();

    const createBtn = page.getByRole('button', { name: 'Tạo chuyến đi' });
    await createBtn.click();
    await expect(
      page.getByRole('dialog', { name: 'Tạo chuyến đi mới' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(createBtn).toBeFocused();

    await page.getByText('Đà Lạt 2 ngày').click();
    await expect(page).toHaveURL(/\/trips\/trip-1$/);
    await expect(page.getByText('Hồ Xuân Hương')).toBeVisible();

    // Add manual place with earlier startTime -> auto-inserted chronologically
    await page.getByRole('button', { name: 'Thêm thủ công' }).click();
    await page.getByLabel('Tên địa điểm thủ công').fill('Bánh căn Nhà Chung');
    await page.getByLabel('Giờ bắt đầu').fill('07:30');
    await page.getByLabel('Giờ kết thúc').fill('08:30');
    await page.getByRole('button', { name: 'Thêm vào lịch trình' }).click();

    await expect(page.getByText('Bánh căn Nhà Chung')).toBeVisible();
    await expect(page.getByTestId('stop-time-badge').first()).toContainText(
      '07:30 – 08:30',
    );

    // Finalize day -> badge appears & search hides; History shows entry
    await page.getByRole('button', { name: 'Chốt ngày' }).click();
    await expect(page.getByTestId('day-finalized-badge')).toHaveText('Đã chốt');
    await expect(page.getByLabel('Tìm địa điểm')).toHaveCount(0);

    await page.getByRole('button', { name: 'Lịch sử' }).click();
    await expect(page.getByTestId('day-history-panel')).toContainText(
      'Chốt lịch trình Ngày 1',
    );

    // EditTripModal Escape focus restore
    const editBtn = page.getByRole('button', { name: 'Chỉnh sửa' });
    await editBtn.click();
    await expect(
      page.getByRole('dialog', { name: 'Chỉnh sửa chuyến đi' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(editBtn).toBeFocused();

    // Verify no horizontal layout overflow across both desktop and mobile viewports
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasHorizontalOverflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });

  test('validates Checklist live quantity and creates an equal-split Expense without layout overflow', async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));
    await setupAuthenticatedMocks(page);

    await page.goto('/trips/trip-1');
    await expect(page.getByText('Hồ Xuân Hương')).toBeVisible();

    // Checklist tab live validation + creation
    await page.getByRole('tab', { name: 'Checklist' }).click();
    await expect(page.getByText('Áo khoác gió')).toBeVisible();

    const qtyInput = page.getByLabel('Số lượng');
    await qtyInput.fill('0');
    await expect(page.getByTestId('new-quantity-error')).toContainText(
      'Số lượng phải từ 1 đến 999.',
    );
    await expect(page.getByRole('button', { name: 'Thêm' })).toBeDisabled();

    await qtyInput.fill('3');
    await page.getByLabel('Tên vật dụng').fill('Sạc dự phòng');
    await page.getByRole('button', { name: 'Thêm' }).click();
    await expect(page.getByText('Sạc dự phòng')).toBeVisible();

    // Expenses tab creation + summary update
    await page.getByRole('tab', { name: 'Chia tiền' }).click();
    await page.getByLabel('Tên khoản chi').fill('Lẩu gà lá é');
    await page.getByLabel('Số tiền VND').fill('400000');
    await page.getByRole('button', { name: 'Ghi nhận khoản chi' }).click();

    await expect(page.getByText('Lẩu gà lá é')).toBeVisible();
    await expect(page.getByText('200.000 ₫').first()).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasHorizontalOverflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });

  test('updates Profile, manages Friends, and quick-invites a friend from MembersTab without layout overflow', async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));
    await setupAuthenticatedMocks(page);

    // 1. Navigate to /profile and update displayName + bio
    await page.goto('/profile');
    await expect(
      page.getByRole('heading', { name: 'Hồ sơ cá nhân' }),
    ).toBeVisible();
    await expect(page.getByLabel(/Quê quán/i)).toHaveCount(0);

    const nameInput = page.getByLabel(/Tên hiển thị/);
    await nameInput.fill('Việt Dũng');
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await expect(page.getByTestId('toast-item')).toContainText(
      'Đã lưu thông tin hồ sơ.',
    );

    const profileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(profileOverflow).toBe(false);

    // 2. Navigate to /friends, inspect public profile modal + Escape, search & send request
    await page.getByRole('link', { name: /Bạn bè/ }).click();
    await expect(page).toHaveURL(/\/friends$/);
    await expect(page.getByText('Lan Anh')).toBeVisible();

    await page.getByText('Lan Anh').click();
    await expect(page.getByText('Yêu cà phê Đà Lạt')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByLabel('Tìm bạn theo email').fill('kiet@travelbag.app');
    await page.getByRole('button', { name: 'Tìm kiếm' }).click();
    await expect(page.getByText('Tuấn Kiệt')).toBeVisible();
    await page.getByRole('button', { name: 'Kết bạn', exact: true }).click();
    await expect(page.getByText('Đã gửi · Hủy')).toBeVisible();

    const friendsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(friendsOverflow).toBe(false);

    // 3. Quick-invite friend from MembersTab
    await page.goto('/trips/trip-1');
    await page.getByRole('tab', { name: 'Thành viên' }).click();
    await expect(page.getByText('Mời nhanh từ bạn bè')).toBeVisible();
    await page.getByRole('button', { name: 'Mời bạn' }).click();
    await expect(
      page.getByText('Đã gửi lời mời', { exact: true }),
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('displays day route distance/duration, switches transport mode, and optimizes zigzag route', async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));
    await setupAuthenticatedMocks(page);

    await page.goto('/trips/trip-1');
    await expect(page.getByText('Hồ Xuân Hương')).toBeVisible();

    // Add 2 more located stops in a zigzag order (far stop first, then middle stop)
    await page.getByRole('button', { name: 'Thêm thủ công' }).click();
    await page.getByLabel('Tên địa điểm thủ công').fill('Đồi chè Cầu Đất');
    await page.getByLabel('Vĩ độ').fill('11.8256');
    await page.getByLabel('Kinh độ').fill('108.5625');
    await page.getByRole('button', { name: 'Thêm vào lịch trình' }).click();
    await expect(page.getByText('Đồi chè Cầu Đất').first()).toBeVisible();

    await page.getByRole('button', { name: 'Thêm thủ công' }).click();
    await page.getByLabel('Tên địa điểm thủ công').fill('Chùa Linh Phước');
    await page.getByLabel('Vĩ độ').fill('11.9061');
    await page.getByLabel('Kinh độ').fill('108.5008');
    await page.getByRole('button', { name: 'Thêm vào lịch trình' }).click();
    await expect(page.getByText('Chùa Linh Phước').first()).toBeVisible();

    // Day route summary bar and leg connectors appear
    await expect(page.getByTestId('day-route-summary')).toBeVisible();
    await expect(page.getByTestId('route-leg-stop-1')).toBeVisible();

    // Switch transport mode to Đi bộ and back to Xe máy
    await page.getByRole('button', { name: 'Đi bộ' }).click();
    await expect(
      page.getByRole('button', { name: 'Đi bộ' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Xe máy' }).click();

    // Open RouteOptimizeModal, verify savings, and apply
    await page.getByRole('button', { name: 'Tối ưu lộ trình' }).click();
    await expect(page.getByTestId('route-optimize-comparison')).toContainText(
      'Tiết kiệm',
    );
    await page.getByRole('button', { name: 'Áp dụng thứ tự mới' }).click();

    await expect(page.getByTestId('toast-item')).toContainText(
      'Đã tối ưu lộ trình Ngày 1.',
    );

    // Weather strip renders cleanly for the located day
    await expect(page.getByTestId('day-weather-strip')).toBeVisible();
    await expect(page.getByTestId('day-weather-strip')).toContainText(
      '16°–25°C',
    );

    // Offline mode banner appears and cached itinerary remains visible
    await page.context().setOffline(true);
    await expect(page.getByTestId('offline-banner')).toBeVisible();
    await expect(page.getByText('Hồ Xuân Hương').first()).toBeVisible();
    await page.context().setOffline(false);

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasHorizontalOverflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });
});
