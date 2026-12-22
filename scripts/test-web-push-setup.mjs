import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const checks = []

function check(name, ok, detail = '') {
  checks.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const swPush = readFileSync(resolve(root, 'public/sw-push.js'), 'utf8')
check('SW handles push', swPush.includes("addEventListener('push'"))
check('SW handles notification click', swPush.includes("addEventListener('notificationclick'"))
check('SW opens pulso url', swPush.includes('payload.url') || swPush.includes('data?.url'))
check('SW uses transparent notification icon', swPush.includes("icon: '/notification-icon.png'"))
check('SW uses monochrome notification badge', swPush.includes("badge: '/notification-badge.png'"))
check('Notification icon exists', existsSync(resolve(root, 'public/notification-icon.png')))
check('Notification badge exists', existsSync(resolve(root, 'public/notification-badge.png')))

const builtSw = readFileSync(resolve(root, 'dist/sw.js'), 'utf8')
check('Built SW imports sw-push.js', builtSw.includes('sw-push.js'))
check('Built sw-push.js exists', existsSync(resolve(root, 'dist/sw-push.js')))

const migration = readFileSync(resolve(root, 'supabase/migrations/20261222_web_push.sql'), 'utf8')
check('Migration creates push_subscriptions', migration.includes('create table if not exists public.push_subscriptions'))
check('Migration enables RLS', migration.includes('alter table public.push_subscriptions enable row level security'))
check('Migration grants authenticated', migration.includes('grant select, insert, update, delete on public.push_subscriptions to authenticated'))
check('Recipient function excludes author', migration.includes('f.friend_id <> pulso_row.user_id'))
check('Recipient function respects mute', migration.includes('viewer_side.muted = true'))
check('Recipient function respects blocks', migration.includes('is_blocked'))
check('Recipient function respects prefs', migration.includes('notification_preferences'))

const fn = readFileSync(resolve(root, 'supabase/functions/notify-pulso/index.ts'), 'utf8')
check('Edge function verifies author', fn.includes('pulso.user_id !== userId'))
check('Edge function uses VAPID private key from env', fn.includes("Deno.env.get('VAPID_PRIVATE_KEY')"))
check('Edge function does not hardcode private key', !/VAPID_PRIVATE_KEY\s*=\s*['"]/.test(fn))
check('Edge function removes stale subscriptions', fn.includes('statusCode === 404 || statusCode === 410'))
check('Notification body has no pulso content field', !fn.includes('pulso.content'))

const failed = checks.filter((item) => !item.ok)
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`)
if (failed.length) process.exit(1)
