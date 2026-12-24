// F-004 regression: a password-only session (no second factor) cannot change the password.
import { adminClient, anonClient, createConfirmedUser, newCredentials, signedIn } from './helpers';

const canSignIn = async (email: string, password: string) =>
  !(await anonClient().auth.signInWithPassword({ email, password })).error;

describe('password change guard', () => {
  it('keeps the old password when a password-only session tries to change it', async () => {
    const user = await createConfirmedUser();
    const { client } = await signedIn(user);
    const next = newCredentials().password;
    await client.auth.updateUser({ password: next });
    expect(await canSignIn(user.email, user.password)).toBe(true);
    expect(await canSignIn(user.email, next)).toBe(false);
  });

  it('allows the change once server code has granted it', async () => {
    const user = await createConfirmedUser();
    const next = newCredentials().password;
    const granted = await adminClient()
      .from('password_change_grants')
      .insert({ user_id: user.id, expires_at: new Date(Date.now() + 60_000).toISOString() });
    expect(granted.error).toBeNull();
    const changed = await adminClient().auth.admin.updateUserById(user.id, { password: next });
    expect(changed.error).toBeNull();
    expect(await canSignIn(user.email, next)).toBe(true);
    expect(await canSignIn(user.email, user.password)).toBe(false);
  });

  it('does not swap the email address on a password-only request', async () => {
    const user = await createConfirmedUser();
    const { client } = await signedIn(user);
    await client.auth.updateUser({ email: newCredentials().email });
    const current = await adminClient().auth.admin.getUserById(user.id);
    expect(current.data.user!.email).toBe(user.email);
  });

  it('a signed-in user cannot grant themselves a change', async () => {
    const user = await createConfirmedUser();
    const { client } = await signedIn(user);
    const { error } = await client
      .from('password_change_grants')
      .insert({ user_id: user.id, expires_at: new Date(Date.now() + 60_000).toISOString() });
    expect(error?.code).toBe('42501');
  });
});
