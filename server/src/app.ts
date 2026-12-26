import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { env } from './env.ts'
import { AppError } from './errors.ts'
import { achievementDefinitionRoutes } from './routes/achievement-definitions.ts'
import { adminQrRoutes } from './routes/admin-qrs.ts'
import { authRoutes } from './routes/auth.ts'
import { battlesRoutes } from './routes/battles.ts'
import { checkinsRoutes } from './routes/checkins.ts'
import { contactsRoutes } from './routes/contacts.ts'
import { dashboardRoutes } from './routes/dashboard.ts'
import { featureFlagsRoutes } from './routes/feature-flags.ts'
import { healthRoutes } from './routes/health.ts'
import { metricsRoutes } from './routes/metrics.ts'
import { objectRoutes } from './routes/objects.ts'
import { qrRoutes } from './routes/qr.ts'
import { rankingsRoutes } from './routes/rankings.ts'
import { settingsRoutes } from './routes/settings.ts'
import { shareRoutes } from './routes/share.ts'
import { syncBattlesInternalRoutes, syncBattlesRoutes } from './routes/sync-battles.ts'
import { talksRoutes } from './routes/talks.ts'
import { userAchievementsRoutes } from './routes/user-achievements.ts'
import { userInventoryRoutes } from './routes/user-inventory.ts'
import { userMissionsRoutes } from './routes/user-missions.ts'
import { userRoutes } from './routes/users.ts'

export function createApp(): Hono {
  const app = new Hono()

  app.use('*', logger())

  app.use(
    '*',
    cors({
      origin: (origin) => (env.allowedOrigins.includes(origin) ? origin : undefined),
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
      maxAge: 86_400,
    }),
  )

  app.get('/', (c) => c.json({ name: 'BilboStack 2027 API', status: 'ok' }))

  app.route('/', healthRoutes)
  app.route('/auth', authRoutes)
  app.route('/users', userRoutes)
  app.route('/users', metricsRoutes)
  app.route('/users', contactsRoutes)
  app.route('/users', battlesRoutes)
  app.route('/users', checkinsRoutes)
  app.route('/users', userAchievementsRoutes)
  app.route('/users', userInventoryRoutes)
  app.route('/users', userMissionsRoutes)
  app.route('/achievements', achievementDefinitionRoutes)
  app.route('/objects', objectRoutes)
  app.route('/talks', talksRoutes)
  app.route('/rankings', rankingsRoutes)
  app.route('/dashboard', dashboardRoutes)
  app.route('/feature-flags', featureFlagsRoutes)
  app.route('/settings', settingsRoutes)
  app.route('/admin', adminQrRoutes)
  app.route('/qr', qrRoutes)
  app.route('/share', shareRoutes)
  app.route('/battles', syncBattlesRoutes)
  app.route('/internal/battles', syncBattlesInternalRoutes)

  app.notFound((c) => c.json({ message: 'Ruta no encontrada' }, 404))

  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json(
        { message: error.message, code: error.code },
        error.status as ContentfulStatusCode,
      )
    }

    console.error('Error no controlado', error)
    return c.json({ message: 'Error interno del servidor' }, 500)
  })

  return app
}
