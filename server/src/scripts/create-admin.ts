import { randomUUID } from 'node:crypto';
import { closeDatabasePool, query } from '../database.js';
import { hashPassword } from '../security.js';
import { normalizeEmail } from '../validation.js';

try {
  const email = normalizeEmail(process.env.ADMIN_EMAIL);
  const password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 12 || password.length > 200) {
    throw new Error('ADMIN_PASSWORD must contain between 12 and 200 characters.');
  }
  const result = await query(
    'INSERT INTO admins(id,email,password_hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,email',
    [randomUUID(), email, await hashPassword(password)],
  );
  if (!result.rows[0]) throw new Error('An admin with this email already exists. No account was changed.');
  console.log(`Admin account created for ${result.rows[0].email}.`);
} finally {
  await closeDatabasePool();
}
