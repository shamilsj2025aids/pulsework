import request from 'supertest'
import {
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals'

process.env.AUTH_JWT_SECRET = 'pulsework-route-test-secret-with-at-least-thirty-two-bytes'

const users = []
const tasks = []
let nextId = 1

function createId() {
  const id = String(nextId).padStart(24, '0')
  nextId += 1
  return id
}

function query(resolve) {
  return {
    select() {
      return this
    },
    sort() {
      return this
    },
    lean() {
      return Promise.resolve(resolve())
    },
    then(onFulfilled, onRejected) {
      return Promise.resolve(resolve()).then(onFulfilled, onRejected)
    },
  }
}

function userById(id) {
  return users.find((user) => user._id === String(id)) || null
}

await jest.unstable_mockModule('../models/User.js', () => ({
  default: {
    findOne: (filter) => query(() => users.find((user) => user.email === filter.email) || null),
    findById: (id) => query(() => userById(id)),
    find: () => query(() => [...users]),
    create: async (data) => {
      const user = { _id: createId(), ...data, createdAt: new Date() }
      users.push(user)
      return user
    },
    findByIdAndUpdate: (id, data) => query(() => {
      const user = userById(id)
      if (!user) return null
      Object.assign(user, data)
      return user
    }),
    findByIdAndDelete: (id) => query(() => {
      const index = users.findIndex((user) => user._id === String(id))
      return index < 0 ? null : users.splice(index, 1)[0]
    }),
    countDocuments: ({ role }) => Promise.resolve(users.filter((user) => user.role === role).length),
  },
}))

await jest.unstable_mockModule('../models/Task.js', () => ({
  default: {
    find: (filter) => query(() => tasks.filter((task) => !filter.user || task.user === filter.user)),
    create: async (data) => {
      const task = {
        _id: createId(),
        description: '',
        summary: '',
        priority: 'Medium',
        attachments: [],
        completed: false,
        ...data,
        createdAt: new Date(),
      }
      tasks.push(task)
      return task
    },
    findOne: (filter) => query(() => tasks.find((task) => (
      task._id === filter._id && (!filter.user || task.user === filter.user)
    )) || null),
    findOneAndUpdate: (filter, data) => query(() => {
      const task = tasks.find((entry) => (
        entry._id === filter._id && (!filter.user || entry.user === filter.user)
      ))
      if (!task) return null
      Object.assign(task, data)
      return task
    }),
    findOneAndDelete: (filter) => query(() => {
      const index = tasks.findIndex((task) => (
        task._id === filter._id && (!filter.user || task.user === filter.user)
      ))
      return index < 0 ? null : tasks.splice(index, 1)[0]
    }),
  },
}))

await jest.unstable_mockModule('../middleware/taskUpload.js', () => ({
  taskUpload: {
    array: () => (req, res, next) => {
      req.files = []
      next()
    },
  },
}))

await jest.unstable_mockModule('../config/cloudinary.js', () => ({
  deleteTaskImages: async () => {},
  uploadTaskImage: async () => ({ url: 'https://res.cloudinary.com/test/image/upload/task.jpg' }),
}))

await jest.unstable_mockModule('../services/activityService.js', () => ({
  recordTaskActivity: async () => {},
}))

const { default: app } = await import('../app.js')

beforeEach(() => {
  users.length = 0
  tasks.length = 0
  nextId = 1
  process.env.ADMIN_EMAILS = 'admin@pulsework.test'
})

async function register(agent, email = 'member@pulsework.test', name = 'Test Member') {
  return agent.post('/api/auth/register').send({
    name,
    email,
    password: 'a-secure-password',
  })
}

async function registerAdmin(agent) {
  return register(agent, 'admin@pulsework.test', 'Test Admin')
}

describe('authentication routes', () => {
  test('protects authenticated routes when no session cookie is present', async () => {
    const [currentUser, taskList] = await Promise.all([
      request(app).get('/api/auth/me'),
      request(app).get('/api/tasks'),
    ])

    expect(currentUser.status).toBe(401)
    expect(taskList.status).toBe(401)
  })

  test('registers users with a secure session cookie and public profile only', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: ' New Member ',
      email: 'MEMBER@PULSEWORK.TEST',
      password: 'a-secure-password',
    })

    expect(response.status).toBe(201)
    expect(response.body.data).toMatchObject({
      name: 'New Member',
      email: 'member@pulsework.test',
      role: 'member',
    })
    expect(response.body.data).not.toHaveProperty('passwordHash')
    expect(response.headers['set-cookie'][0]).toContain('pulsework_auth=')
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly')
  })

  test('rejects invalid credentials and duplicate registration', async () => {
    const agent = request.agent(app)
    const invalid = await agent.post('/api/auth/register').send({
      name: 'Member',
      email: 'not-an-email',
      password: 'a-secure-password',
    })
    expect(invalid.status).toBe(400)

    expect((await register(agent)).status).toBe(201)
    expect((await register(agent)).status).toBe(409)
    expect((await agent.post('/api/auth/login').send({
      email: 'member@pulsework.test',
      password: 'incorrect-password',
    })).status).toBe(401)
  })

  test('logs in, returns the current user, and clears the session on logout', async () => {
    const agent = request.agent(app)
    await register(agent)

    const login = await agent.post('/api/auth/login').send({
      email: 'member@pulsework.test',
      password: 'a-secure-password',
    })
    expect(login.status).toBe(200)
    expect((await agent.get('/api/auth/me')).body.data.email).toBe('member@pulsework.test')

    const logout = await agent.post('/api/auth/logout')
    expect(logout.status).toBe(204)
    expect(logout.headers['set-cookie'][0]).toContain('pulsework_auth=')
    expect((await agent.get('/api/auth/me')).status).toBe(401)
  })
})

describe('task CRUD routes', () => {
  test('creates, lists, reads, updates, and deletes an owned task', async () => {
    const agent = request.agent(app)
    await register(agent)

    const created = await agent.post('/api/tasks').send({
      title: 'Prepare release',
      priority: 'High',
    })
    expect(created.status).toBe(201)
    expect(created.body.data).toMatchObject({
      title: 'Prepare release',
      priority: 'High',
      completed: false,
    })

    const id = created.body.data._id
    expect((await agent.get('/api/tasks')).body.data).toHaveLength(1)
    expect((await agent.get(`/api/tasks/${id}`)).body.data.title).toBe('Prepare release')

    const updated = await agent.patch(`/api/tasks/${id}`).send({ completed: true })
    expect(updated.status).toBe(200)
    expect(updated.body.data.completed).toBe(true)

    expect((await agent.delete(`/api/tasks/${id}`)).status).toBe(204)
    expect((await agent.get(`/api/tasks/${id}`)).status).toBe(404)
  })

  test("does not expose another member's tasks and validates CRUD input", async () => {
    const firstMember = request.agent(app)
    await register(firstMember)
    const created = await firstMember.post('/api/tasks').send({ title: 'Private task' })

    const secondMember = request.agent(app)
    await register(secondMember, 'another@pulsework.test')
    expect((await secondMember.get(`/api/tasks/${created.body.data._id}`)).status).toBe(404)
    expect((await secondMember.get('/api/tasks')).body.data).toHaveLength(0)
    expect((await secondMember.post('/api/tasks').send({ description: 'No title' })).status).toBe(400)
    expect((await secondMember.patch(`/api/tasks/${created.body.data._id}`).send({})).status).toBe(400)
    expect((await secondMember.get('/api/tasks/not-an-id')).status).toBe(400)
  })
})

describe('admin user CRUD routes', () => {
  test('denies members access to admin-only user endpoints', async () => {
    const member = request.agent(app)
    await register(member)

    expect((await member.get('/api/users')).status).toBe(403)
  })

  test('allows admins to list, update, and delete users while preserving the last admin', async () => {
    const admin = request.agent(app)
    await registerAdmin(admin)
    const member = request.agent(app)
    const createdMember = await register(member)
    const memberId = createdMember.body.data.id

    const listing = await admin.get('/api/users')
    expect(listing.status).toBe(200)
    expect(listing.body.data).toHaveLength(2)

    const detail = await admin.get(`/api/users/${memberId}`)
    expect(detail.status).toBe(200)
    expect(detail.body.data.email).toBe('member@pulsework.test')
    expect(detail.body.data).not.toHaveProperty('passwordHash')

    const updated = await admin.patch(`/api/users/${memberId}`).send({ name: 'Updated Member' })
    expect(updated.status).toBe(200)
    expect(updated.body.data.name).toBe('Updated Member')

    expect((await admin.delete(`/api/users/${memberId}`)).status).toBe(204)
    expect((await admin.get(`/api/users/${memberId}`)).status).toBe(404)

    const adminId = listing.body.data.find((user) => user.role === 'admin').id
    expect((await admin.delete(`/api/users/${adminId}`)).status).toBe(400)
  })
})
