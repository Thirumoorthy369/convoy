// F-006 regression: the password is the first factor. Supabase Auth's password-less routes (magic
// link, recovery link) must not produce a session, or the mailbox alone would open the account.
import { adminClient, anonClient, createConfirmedUser, signedIn } from './helpers';

const sessionFromLink = async (type: 'magiclink' | 'recovery', email: string) => {
  const { data, error } = await adminClient().auth.admin.generateLink({ type, email });
  if (error) throw error;
  const res = await fetch(data.properties.action_link, { redirect: 'manual' });
  return res.headers.get('location') ?? '';
};

describe('password-less sign-in routes', () => {
  it.each(['magiclink', 'recovery'] as const)('%s link gives no tokens', async (type) => {
    const user = await createConfirmedUser();
    expect(await sessionFromLink(type, user.email)).not.toContain('access_token');
  });

  it('an emailed one-time code gives no session either', async () => {
    const user = await createConfirmedUser();
    const { data } = await adminClient().auth.admin.generateLink({
      type: 'magiclink',
      email: user.email,
    });
    const verified = await anonClient().auth.verifyOtp({
      email: user.email,
      token: data.properties!.email_otp,
      type: 'email',
    });
    expect(verified.data.session).toBeNull();
  });

  it('password sessions still work, including refresh', async () => {
    const { client } = await signedIn(await createConfirmedUser());
    expect((await client.auth.refreshSession()).error).toBeNull();
  });
});
