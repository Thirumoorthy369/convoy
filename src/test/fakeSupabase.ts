// In-memory stand-in for the Supabase client, for screen flow tests. The real server behaviour is
// proven by __tests__/integration; this only has to answer the calls the app makes.
type Listener = (event: string, session: unknown) => void;

export const PASSWORD = 'correct horse battery';
export const CODE = '123456';
export const REQUEST_ID = '33333333-3333-4333-8333-333333333333';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

export const TRIP_ID = '00000000-0000-4000-8000-00000000c001';

export type FakeTrip = {
  id: string;
  name: string;
  status: 'planned' | 'active' | 'ended';
  role: 'owner' | 'co_leader' | 'member';
  member_count: number;
  destination_label: string | null;
  start_at: string | null;
  destination_lat: number | null;
  destination_lng: number | null;
  member_limit: number;
  behind_threshold_m: number;
  behind_seconds: number;
  signal_lost_seconds: number;
};
export type FakeMember = {
  user_id: string;
  display_name: string;
  vehicle_label: string | null;
  role: 'owner' | 'co_leader' | 'member';
  joined_at: string;
  avatar_path: string | null;
};
type FakeInvite = {
  id: string;
  created_at: string;
  expires_at: string;
  max_uses: number;
  uses: number;
  revoked_at: string | null;
};

export const fakeTrip = (over: Partial<FakeTrip> = {}): FakeTrip => ({
  id: TRIP_ID,
  name: 'Coast run',
  status: 'planned',
  role: 'owner',
  member_count: 1,
  destination_label: null,
  start_at: null,
  destination_lat: null,
  destination_lng: null,
  member_limit: 30,
  behind_threshold_m: 2000,
  behind_seconds: 90,
  signal_lost_seconds: 120,
  ...over,
});
export const fakeMember = (
  user_id: string,
  display_name: string,
  role: FakeMember['role'],
): FakeMember => ({
  user_id,
  display_name,
  vehicle_label: null,
  role,
  joined_at: '2026-12-24T08:00:00Z',
  avatar_path: null,
});

export function createFakeSupabase() {
  const state = {
    email: 'ravi@example.com',
    password: PASSWORD,
    session: null as null | { access_token: string; user: { id: string; email: string } },
    verified: false,
    consented: true,
    attemptsLeft: 5,
    refuseSend: 0,
    grantExpired: false,
    profileUpdates: [] as Record<string, unknown>[],
    profile: {
      display_name: 'Ravi',
      vehicle_label: null as string | null,
      emergency_contact_name: null as string | null,
      emergency_contact_phone: null as string | null,
      avatar_path: null as string | null,
    },
    tripUpdates: [] as Record<string, unknown>[],
    uploads: [] as { path: string; bytes: number; type?: string }[],
    removed: [] as string[],
    /** Refuses the next picture upload. */
    uploadError: false,
    trips: [] as FakeTrip[],
    members: [] as FakeMember[],
    invites: [] as FakeInvite[],
    rpcCalls: [] as { name: string; args: Record<string, unknown> }[],
    /** A fixed server error word for every trip call, or 'offline'. */
    rpcError: null as string | null,
    /** Refuses the next changing call only; reads keep working. */
    rpcErrorOnce: null as string | null,
    joinError: null as string | null,
    calls: [] as { name: string; body: Record<string, unknown> }[],
    /** The auth server insists on a CAPTCHA token. */
    captchaOn: false,
    signInCaptcha: [] as (string | undefined)[],
  };
  const listeners = new Set<Listener>();

  const emit = () => listeners.forEach((l) => l('CHANGE', state.session));
  const issue = () => {
    state.session = {
      access_token: `h.${b64({ twofa: state.verified })}.s`,
      user: { id: 'user-1', email: state.email },
    };
    emit();
  };
  const failure = (error: object) => ({
    data: null,
    error: { context: { json: () => Promise.resolve({ error }) } },
  });

  const checkCode = (body: Record<string, unknown>) => {
    // like the server: a public code only answers to the request that asked for it
    const known = body.purpose === 'login' || body.request_id === REQUEST_ID;
    if (body.code === CODE && known) return true;
    state.attemptsLeft -= 1;
    return false;
  };

  const trip = (id: unknown) => state.trips.find((x) => x.id === id)!;
  const member = (id: unknown) => state.members.find((x) => x.user_id === id)!;
  const drop = (id: unknown) => {
    state.members = state.members.filter((x) => x.user_id !== id);
  };

  const rpcs: Record<string, (a: Record<string, unknown>) => unknown> = {
    record_consents: () => {
      state.consented = true;
    },
    my_trips: () => [...state.trips],
    trip_roster: (a) => (state.trips.some((x) => x.id === a.p_trip) ? [...state.members] : []),
    create_trip: (a) => {
      state.trips.push(
        fakeTrip({
          name: a.p_name as string,
          destination_label: (a.p_destination_label as string) ?? null,
          destination_lat: (a.p_lat as number) ?? null,
          destination_lng: (a.p_lng as number) ?? null,
          start_at: (a.p_start_at as string) ?? null,
        }),
      );
      state.members = [fakeMember('user-1', 'Ravi', 'owner')];
      return TRIP_ID;
    },
    create_invite: () => {
      const expires_at = new Date(Date.now() + 48 * 3600_000).toISOString();
      state.invites.push({
        id: `invite-${state.invites.length + 1}`,
        created_at: new Date().toISOString(),
        expires_at,
        max_uses: 30,
        uses: 0,
        revoked_at: null,
      });
      return [{ invite_id: state.invites.at(-1)!.id, code: 'ABCD2345', expires_at }];
    },
    list_invites: () => state.invites.map((x) => ({ ...x })),
    revoke_invite: (a) => {
      state.invites.find((x) => x.id === a.p_invite)!.revoked_at = new Date().toISOString();
    },
    set_member_role: (a) => {
      member(a.p_user).role = a.p_role as FakeMember['role'];
    },
    remove_member: (a) => drop(a.p_user),
    transfer_ownership: (a) => {
      member(a.p_user).role = 'owner';
      member('user-1').role = 'co_leader';
      state.trips[0]!.role = 'co_leader';
    },
    leave_trip: (a) => {
      state.trips = state.trips.filter((x) => x.id !== a.p_trip);
    },
    start_trip: (a) => {
      trip(a.p_trip).status = 'active';
    },
    end_trip: (a) => {
      trip(a.p_trip).status = 'ended';
    },
  };

  const functions: Record<string, (body: Record<string, unknown>) => unknown> = {
    'trip-join': () => {
      if (state.joinError) return failure({ code: state.joinError });
      state.trips.push(fakeTrip({ name: 'Coast run', role: 'member', member_count: 2 }));
      state.members = [
        fakeMember('user-2', 'Asha', 'owner'),
        fakeMember('user-1', 'Ravi', 'member'),
      ];
      return { data: { ok: true, trip_id: TRIP_ID, already_member: false }, error: null };
    },
    'otp-send': () =>
      state.refuseSend
        ? failure({ code: 'RATE_LIMITED', retry_after: state.refuseSend })
        : { data: { ok: true, request_id: REQUEST_ID }, error: null },
    'trusted-device': () => {
      state.verified = true;
      return { data: { ok: true }, error: null };
    },
    'password-reset': (body) => {
      if (state.grantExpired) return failure({ code: 'OTP_INVALID' });
      state.password = body.password as string;
      return { data: { ok: true }, error: null };
    },
    'otp-verify': (body) => {
      if (!checkCode(body)) {
        return state.attemptsLeft > 0
          ? failure({ code: 'OTP_INVALID', attempts_left: state.attemptsLeft })
          : failure({ code: 'OTP_LOCKED' });
      }
      if (body.purpose === 'login') state.verified = true;
      if (body.purpose === 'signup') {
        state.email = body.email as string;
        state.password = body.password as string;
        return { data: { ok: true, device_token: 'grant' }, error: null };
      }
      return { data: { ok: true, reset_token: ['reset', 'grant'].join('-') }, error: null };
    },
  };

  /** A table update, awaited directly or followed by .select() to see which rows changed. */
  function write(table: string, values: Record<string, unknown>, id: unknown) {
    let rows: { id: unknown }[] = [{ id }];
    if (state.rpcError) {
      const offline = state.rpcError === 'offline';
      const error = { message: state.rpcError, code: offline ? '' : 'P0001' };
      return settled({ data: null, error });
    }
    if (table === 'trips') {
      state.tripUpdates.push(values);
      const found = state.trips.find((x) => x.id === id);
      if (!found || found.role === 'member') rows = [];
      else Object.assign(found, values);
    } else {
      state.profileUpdates.push(values);
      Object.assign(state.profile, values);
    }
    return settled({ data: rows, error: null });
  }
  const settled = <T>(result: T) =>
    Object.assign(Promise.resolve(result), { select: () => Promise.resolve(result) });

  function read(table: string) {
    const one = (data: unknown) => () => Promise.resolve({ data, error: null });
    if (table === 'app_config') {
      return { eq: () => ({ single: one({ value: { terms: '1.0', privacy: '1.0' } }) }) };
    }
    if (table === 'profiles') return { eq: () => ({ single: one({ ...state.profile }) }) };
    const docs = [
      { doc: 'terms', version: '1.0' },
      { doc: 'privacy', version: '1.0' },
    ];
    return Promise.resolve({ data: state.consented ? docs : [], error: null });
  }

  const client = {
    auth: {
      getSession: () => Promise.resolve({ data: { session: state.session } }),
      onAuthStateChange: (listener: Listener) => {
        listeners.add(listener);
        return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
      },
      signInWithPassword: ({
        email,
        password,
        options,
      }: {
        email: string;
        password: string;
        options?: { captchaToken?: string };
      }) => {
        state.signInCaptcha.push(options?.captchaToken);
        if (state.captchaOn && !options?.captchaToken) {
          return Promise.resolve({ data: {}, error: { status: 400, code: 'captcha_failed' } });
        }
        if (email !== state.email || password !== state.password) {
          return Promise.resolve({ data: {}, error: { status: 400 } });
        }
        issue();
        return Promise.resolve({ data: { user: state.session!.user }, error: null });
      },
      refreshSession: () => {
        issue();
        return Promise.resolve({ data: { session: state.session }, error: null });
      },
      signOut: () => {
        state.session = null;
        state.verified = false;
        emit();
        return Promise.resolve({ error: null });
      },
    },
    rpc: (name: string, args: Record<string, unknown> = {}) => {
      state.rpcCalls.push({ name, args });
      if (state.rpcErrorOnce && !['my_trips', 'trip_roster', 'list_invites'].includes(name)) {
        const error = { message: state.rpcErrorOnce, code: 'P0001' };
        state.rpcErrorOnce = null;
        return Promise.resolve({ data: null, error });
      }
      if (state.rpcError) {
        const offline = state.rpcError === 'offline';
        const error = { message: state.rpcError, code: offline ? '' : 'P0001' };
        return Promise.resolve({ data: null, error });
      }
      return Promise.resolve({ data: rpcs[name]!(args) ?? null, error: null });
    },
    functions: {
      invoke: (name: string, { body }: { body: Record<string, unknown> }) => {
        state.calls.push({ name, body });
        return Promise.resolve(functions[name]!(body));
      },
    },
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => ({
        eq: (_column: string, id: unknown) => write(table, values, id),
      }),
      select: () => read(table),
    }),
    storage: {
      from: () => ({
        upload: (path: string, body: ArrayBuffer, options?: { contentType?: string }) => {
          if (state.uploadError) {
            return Promise.resolve({ data: null, error: { message: 'refused' } });
          }
          state.uploads.push({ path, bytes: body.byteLength, type: options?.contentType });
          return Promise.resolve({ data: { path }, error: null });
        },
        remove: (paths: string[]) => {
          state.removed.push(...paths);
          return Promise.resolve({ data: [], error: null });
        },
        createSignedUrl: (path: string) =>
          Promise.resolve({ data: { signedUrl: `https://files.test/${path}` }, error: null }),
        createSignedUrls: (paths: string[]) =>
          Promise.resolve({
            data: paths.map((path) => ({ path, signedUrl: `https://files.test/${path}` })),
            error: null,
          }),
      }),
    },
  };

  return { client, state };
}
