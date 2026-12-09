import cors from 'cors'
import cookieParser from 'cookie-parser'
import express from 'express'
import helmet from 'helmet'
import mongoose from 'mongoose'
import activityRoutes from './routes/activity.js'
import aiRoutes from './routes/ai.js'
import authRoutes from './routes/auth.js'
import chatRoutes from './routes/chat.js'
import taskRoutes from './routes/tasks.js'
import userRoutes from './routes/users.js'
import { getAllowedOrigins } from './config/origins.js'

const app = express()
const allowedOrigins = getAllowedOrigins()

if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1)
}

app.disable('x-powered-by')
app.use(helmet())
app.use(cors({
  credentials: true,
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true)
      return
    }

    const error = new Error('Origin is not allowed by CORS.')
    error.status = 403
    callback(error)
  },
}))
app.use(express.json({ limit: '100kb' }))
app.use(cookieParser())

app.get('/api/health', (req, res) => {
  res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
    status: mongoose.connection.readyState === 1 ? 'ok' : 'unavailable',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  })
})

app.use('/api/auth', authRoutes)
app.use('/api/activity', activityRoutes)
app.use('/api/ai', aiRoutes)
app.use('/api/chat', chatRoutes)
app.use('/api/tasks', taskRoutes)
app.use('/api/users', userRoutes)

app.use((req, res, next) => {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`)
  error.status = 404
  next(error)
})

app.use((error, req, res, next) => {
  if (res.headersSent) {
    next(error)
    return
  }

  let status = error.status || error.statusCode || 500
  let message = status >= 500 ? 'Internal server error.' : error.message

  if (error.type === 'entity.parse.failed') {
    status = 400
    message = 'Request body contains invalid JSON.'
  } else if (error.type === 'entity.too.large') {
    status = 413
    message = 'Request body is too large.'
  } else if (error.name === 'ValidationError') {
    status = 400
    message = 'Request data failed validation.'
  } else if (error.name === 'CastError') {
    status = 400
    message = 'Request contains an invalid value.'
  } else if (error.code === 'LIMIT_FILE_SIZE') {
    status = 413
    message = 'Each image attachment must be 5 MB or smaller.'
  } else if (error.name === 'MulterError') {
    status = 400
    message = error.code === 'LIMIT_FILE_COUNT'
      ? 'A task can have at most 5 image attachments.'
      : 'Invalid image attachment upload.'
  } else if (error.code === 'CLOUDINARY_NOT_CONFIGURED') {
    status = 503
    message = 'Image uploads are not configured on the server.'
  } else if (error.code === 11000) {
    status = 409
    message = 'A record with that unique value already exists.'
  }

  if (status >= 500 && error.code !== 'CLOUDINARY_NOT_CONFIGURED') {
    console.error(error)
  }

  res.status(status).json({ error: message })
})

export default app
