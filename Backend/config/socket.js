import cookie from 'cookie'
import { Server } from 'socket.io'
import User from '../models/User.js'
import { getAuthCookieName, readAuthUserToken } from '../services/authService.js'
import ChatMessage from '../models/ChatMessage.js'
import { validateId } from '../middleware/request.js'
import { getAllowedOrigins } from './origins.js'

function messagePayload(message, senderName) {
  return {
    _id: String(message._id),
    sender: String(message.sender),
    recipient: String(message.recipient),
    senderName,
    content: message.content,
    createdAt: message.createdAt,
  }
}

async function sendChatMessage(io, socket, payload, acknowledge) {
  const reply = typeof acknowledge === 'function' ? acknowledge : () => {}
  try {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      const error = new Error('A recipient and message are required.')
      error.status = 400
      throw error
    }

    validateId(payload.recipientId)
    if (typeof payload.content !== 'string') {
      const error = new Error('Message content must be a string.')
      error.status = 400
      throw error
    }
    const content = payload.content.trim()
    if (!content || content.length > 2000) {
      const error = new Error('Messages must be between 1 and 2000 characters.')
      error.status = 400
      throw error
    }
    if (String(socket.data.user._id) === payload.recipientId) {
      const error = new Error('You cannot message yourself.')
      error.status = 400
      throw error
    }

    const recipient = await User.findById(payload.recipientId).select('_id').lean()
    if (!recipient) {
      const error = new Error('Recipient not found.')
      error.status = 404
      throw error
    }

    const message = await ChatMessage.create({
      sender: socket.data.user._id,
      recipient: recipient._id,
      content,
    })
    const outgoing = messagePayload(message, socket.data.user.name)
    io.to(`user:${recipient._id}`).emit('chat:message', outgoing)
    io.to(`user:${socket.data.user._id}`).emit('chat:message', outgoing)
    reply({ success: true, message: outgoing })
  } catch (error) {
    if (!error.status) console.error('Unable to send chat message:', error)
    reply({
      success: false,
      message: error.status && error.status < 500
        ? error.message
        : 'Unable to send the message. Please try again.',
    })
  }
}

export function attachSocketServer(httpServer, app) {
  const allowedOrigins = getAllowedOrigins()
  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
    allowRequest(request, callback) {
      const origin = request.headers.origin
      callback(null, !origin || allowedOrigins.includes(origin))
    },
  })

  io.use(async (socket, next) => {
    let payload
    try {
      const cookies = cookie.parse(socket.request.headers.cookie || '')
      payload = readAuthUserToken(cookies[getAuthCookieName()])
    } catch (error) {
      next(new Error(error.status === 503
        ? 'Authentication is not configured on the server.'
        : 'Authentication is required.'))
      return
    }

    try {
      const user = await User.findById(payload.sub).select('_id name email role').lean()
      if (!user) {
        next(new Error('Authentication is required.'))
        return
      }
      socket.data.user = user
      next()
    } catch (error) {
      console.error('Unable to authenticate socket connection:', error)
      next(new Error('Unable to verify your session.'))
    }
  })

  io.on('connection', (socket) => {
    const user = socket.data.user
    socket.join(`user:${user._id}`)
    if (user.role === 'admin') socket.join('admins')
    socket.on('chat:send', (payload, acknowledge) => {
      sendChatMessage(io, socket, payload, acknowledge)
    })
  })

  app.set('io', io)
  return io
}
