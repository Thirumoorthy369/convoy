// An invite link opened before signing in waits here, in memory only, until sign-in is finished.
let pending: string | null = null;

export const pendingJoin = {
  remember(code: string) {
    pending = code;
  },
  peek: () => pending,
  clear() {
    pending = null;
  },
};
