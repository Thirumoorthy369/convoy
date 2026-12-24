// Creates the git-ignored supabase/functions/.env for LOCAL development: a random pepper and the
// local mail sink. Does nothing if the file exists. Never use these values anywhere else.
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');

const file = 'supabase/functions/.env';
if (fs.existsSync(file)) {
  process.stdout.write(`${file} already exists, left unchanged\n`);
  process.exit(0);
}
fs.writeFileSync(
  file,
  [
    `OTP_PEPPER=${randomBytes(32).toString('hex')}`,
    'SMTP_HOST=inbucket', // network alias; the full container name does not resolve in the runtime
    'SMTP_PORT=1025',
    'SMTP_FROM=Convoy <no-reply@convoy.test>',
    'SMTP_INSECURE_LOCAL=true',
    'BREACH_CHECK=off', // no third-party calls from local tests
    '',
  ].join('\n'),
);
process.stdout.write(`${file} created (values not shown)\n`);
