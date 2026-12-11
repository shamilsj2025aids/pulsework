import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  CircleHelp,
  Command,
  FileText,
  LayoutDashboard,
  ListTodo,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Users,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { io } from 'socket.io-client'
import SystemBanner from './components/SystemBanner.jsx'
import TaskCard from './components/TaskCard.jsx'
import TaskForm from './components/TaskForm.jsx'
import AnalyticsView from './components/workspace/AnalyticsView.jsx'
import DocumentsView from './components/workspace/DocumentsView.jsx'
import SettingsView from './components/workspace/SettingsView.jsx'
import AdminUsersView from './components/workspace/AdminUsersView.jsx'
import ActivityView from './components/workspace/ActivityView.jsx'
import AuthView from './components/AuthView.jsx'
import Navbar from './components/ui/Navbar.jsx'
import About from '../pages/About.jsx'
import Contact from '../pages/Contact.jsx'
import Home from '../pages/Home.jsx'
import Products from '../pages/Products.jsx'
import Service from '../pages/Service.jsx'
import { pageLinks } from '../lib/pageLinks.js'
import { summarizeTask as requestTaskSummary } from './lib/aiApi.js'
import './App.css'
import '../pages/pages.css'

const navigation = [
  { label: 'Overview', path: '/', icon: LayoutDashboard },
  { label: 'Tasks', path: '/tasks', icon: ListTodo },
  { label: 'Documents', path: '/documents', icon: FileText },
  { label: 'Activity', path: '/activity', icon: MessageSquare },
  { label: 'Analytics', path: '/analytics', icon: BarChart3 },
  { label: 'Settings', path: '/settings', icon: Settings2 },
]

const workspaceTitles = {
  '/': 'Overview',
  '/tasks': 'Tasks',
  '/documents': 'Documents',
  '/activity': 'Activity',
  '/analytics': 'Analytics',
  '/settings': 'Settings',
  '/admin': 'Team access',
}

const publicPages = {
  '/home': { title: 'Home', component: Home },
  '/products': { title: 'Products', component: Products },
  '/service': { title: 'Service', component: Service },
  '/about': { title: 'About', component: About },
  '/contact': { title: 'Contact', component: Contact },
}

function Sidebar({ activePath, onNavigate, workspaceName, taskCount, user, onSignOut }) {
  const visibleNavigation = user.role === 'admin'
    ? [...navigation, { label: 'Team access', path: '/admin', icon: Users }]
    : navigation

  return (
    <aside className="sidebar">
      <a className="brand" href="/" onClick={(e) => onNavigate(e, '/')} aria-label="PulseWorks home">
        <span className="brand-mark"><span /></span>
        <span>pulseworks<span className="brand-ai">.ai</span></span>
      </a>

      <button className="workspace-switcher" type="button">
        <span className="workspace-avatar">{workspaceName.charAt(0).toUpperCase()}</span>
        <span className="workspace-name"><strong>{workspaceName}</strong><small>Free workspace</small></span>
        <ChevronDown size={16} />
      </button>

      <div className="side-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        {visibleNavigation.map(({ label, path: navPath, icon: Icon }) => (
          <a
            className={`side-link ${activePath === navPath ? 'active' : ''}`}
            href={navPath}
            key={label}
            onClick={(e) => onNavigate(e, navPath)}
          >
            <Icon size={18} strokeWidth={1.8} />
            <span>{label}</span>
            {navPath === '/tasks' && <span className="nav-count">{taskCount}</span>}
          </a>
        ))}
      </nav>

      <div className="side-label projects-label">YOUR PROJECTS <button type="button" aria-label="Add project"><Plus size={15} /></button></div>
      <a href="/tasks" onClick={(e) => onNavigate(e, '/tasks')} className="project-link"><span className="project-dot dot-purple" /> Website refresh</a>
      <a href="/tasks" onClick={(e) => onNavigate(e, '/tasks')} className="project-link"><span className="project-dot dot-green" /> Mobile app</a>
      <a href="/tasks" onClick={(e) => onNavigate(e, '/tasks')} className="project-link"><span className="project-dot dot-orange" /> Brand identity</a>

      <div className="sidebar-bottom">
        <button className="help-link" type="button"><CircleHelp size={18} /> Help &amp; support</button>
        <button className="help-link" type="button" onClick={(e) => onNavigate(e, '/settings')}><Settings2 size={18} /> Settings</button>
        <div className="profile">
          <span className="profile-avatar">{user.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span>
          <span className="profile-copy"><strong>{user.name}</strong><small>{user.email} · {user.role}</small></span>
          <button className="profile-menu" type="button" aria-label="Sign out" title="Sign out" onClick={onSignOut}><LogOut size={15} /></button>
        </div>
      </div>
    </aside>
  )
}

function Topbar({ query, onQueryChange, pageTitle, user, notificationCount, onNotifications }) {
  return (
    <header className="topbar">
      <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{pageTitle}</strong></div>
      <div className="topbar-actions">
        <label className="search-box">
          <Search size={16} />
          <input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Search anything..." aria-label="Search tasks" />
          <kbd><Command size={11} /> K</kbd>
        </label>
        <button
          className="icon-button notification-button"
          type="button"
          aria-label={`Notifications${notificationCount ? `, ${notificationCount} unread` : ''}`}
          onClick={onNotifications}
        >
          <Bell size={18} />
          {notificationCount > 0 && <i />}
        </button>
        <span className="top-avatar" aria-label={`${user.name}, ${user.role}`}>
          {user.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
        </span>
      </div>
    </header>
  )
}

function dateHeading() {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || ''

async function readApiResponse(response) {
  const result = await response.json()
  if (!response.ok) {
    const error = new Error(result.error || 'The request failed.')
    error.status = response.status
    throw error
  }
  return result.data
}

function formatTaskDueDate(value) {
  if (!value) return ''
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return ''
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function toTaskView(task) {
  const assignee = task.assignee || 'You'
  const initials = assignee === 'You'
    ? 'SJ'
    : assignee.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
  return {
    ...task,
    id: task._id,
    dueDate: formatTaskDueDate(task.dueDate),
    attachments: task.attachments || [],
    initials,
    color: assignee === 'You' ? 'blue' : 'violet',
  }
}

function App() {
  const location = useLocation()
  const routerNavigate = useNavigate()
  const path = location.pathname.replace(/\/+$/, '') || '/'
  const [user, setUser] = useState(null)
  const activeUserId = user?.id
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [tasks, setTasks] = useState([])
  const [tasksLoading, setTasksLoading] = useState(false)
  const [taskError, setTaskError] = useState('')
  const [activeFilter, setActiveFilter] = useState('All tasks')
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [workspaceName, setWorkspaceName] = useState('Studio North')
  const [aiModel, setAiModel] = useState('openai/gpt-oss-20b')
  const [summarizingTaskId, setSummarizingTaskId] = useState('')
  const [socketConnected, setSocketConnected] = useState(false)
  const [socketError, setSocketError] = useState('')
  const [notificationCount, setNotificationCount] = useState(0)
  const [socket, setSocket] = useState(null)

  useEffect(() => {
    let active = true
    fetch(`${apiBaseUrl}/api/auth/me`, { credentials: 'include' })
      .then(async (response) => {
        if (response.status === 401) return null
        return readApiResponse(response)
      })
      .then((account) => {
        if (active && account) {
          setTasksLoading(true)
          setUser(account)
        }
      })
      .catch((error) => { if (active) setAuthError(error.message) })
      .finally(() => { if (active) setAuthLoading(false) })

    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!user) return undefined
    if (user.id === 'demo-guest') {
      setTasksLoading(false)
      return undefined
    }
    let active = true
    fetch(`${apiBaseUrl}/api/tasks`, { credentials: 'include' })
      .then(readApiResponse)
      .then((data) => {
        if (active) setTasks(data.map(toTaskView))
      })
      .catch((error) => {
        if (!active) return
        if (error.status === 401) setUser(null)
        setTaskError(error.message)
      })
      .finally(() => {
        if (active) setTasksLoading(false)
      })

    return () => { active = false }
  }, [user])

  useEffect(() => {
    if (!activeUserId) return undefined
    if (activeUserId === 'demo-guest') return undefined
    const socketClient = io(apiBaseUrl || window.location.origin, { withCredentials: true })
    socketClient.on('connect', () => {
      setSocket(socketClient)
      setSocketConnected(true)
      setSocketError('')
    })
    socketClient.on('disconnect', () => {
      setSocket(null)
      setSocketConnected(false)
    })
    socketClient.on('connect_error', (error) => {
      setSocketConnected(false)
      setSocketError(error.message || 'Unable to connect to live updates.')
    })
    socketClient.on('activity:created', (event) => {
      if (String(event.actor) !== String(activeUserId)) {
        setNotificationCount((count) => count + 1)
      }
    })
    socketClient.on('chat:message', (message) => {
      if (
        String(message.recipient) === String(activeUserId)
        && String(message.sender) !== String(activeUserId)
      ) {
        setNotificationCount((count) => count + 1)
      }
    })

    return () => {
      socketClient.disconnect()
    }
  }, [activeUserId])

  const visibleTasks = useMemo(() => tasks.filter((task) => {
    const matchesFilter = activeFilter === 'All tasks'
      || (activeFilter === 'In progress' && !task.completed)
      || (activeFilter === 'Completed' && task.completed)
    const matchesQuery = `${task.title} ${task.description} ${task.assignee}`.toLowerCase().includes(query.toLowerCase())
    return matchesFilter && matchesQuery
  }), [activeFilter, query, tasks])
  const completeCount = tasks.filter((task) => task.completed).length
  const openCount = tasks.length - completeCount

  async function addTask(task) {
    if (user?.id === 'demo-guest') {
      const localTask = {
        _id: `demo-${Date.now()}`,
        title: task.title,
        description: task.description,
        assignee: task.assignee || 'You',
        priority: task.priority,
        dueDate: task.dueDate,
        completed: false,
        attachments: [],
      }
      setTasks((currentTasks) => [toTaskView(localTask), ...currentTasks])
      setTaskError('')
      setActiveFilter('All tasks')
      setFormOpen(false)
      return
    }

    const body = new FormData()
    Object.entries(task).forEach(([key, value]) => {
      if (key !== 'attachments') body.append(key, value)
    })
    task.attachments.forEach((file) => body.append('attachments', file))

    const response = await fetch(`${apiBaseUrl}/api/tasks`, {
      method: 'POST',
      body,
      credentials: 'include',
    })
    const savedTask = toTaskView(await readApiResponse(response))
    setTasks((currentTasks) => [savedTask, ...currentTasks])
    setTaskError('')
    setActiveFilter('All tasks')
    setFormOpen(false)
  }

  async function toggleTask(id) {
    const task = tasks.find((currentTask) => currentTask.id === id)
    if (!task) return

    if (user?.id === 'demo-guest') {
      setTasks((currentTasks) => currentTasks.map((currentTask) => (
        currentTask.id === id
          ? { ...currentTask, completed: !currentTask.completed }
          : currentTask
      )))
      setTaskError('')
      return
    }

    try {
      const response = await fetch(`${apiBaseUrl}/api/tasks/${id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: !task.completed }),
      })
      const savedTask = toTaskView(await readApiResponse(response))
      setTasks((currentTasks) => currentTasks.map((currentTask) => currentTask.id === id ? savedTask : currentTask))
      setTaskError('')
    } catch (error) {
      if (error.status === 401) setUser(null)
      setTaskError(error.message)
    }
  }

  async function summarizeTask(taskId) {
    setSummarizingTaskId(taskId)
    setTaskError('')
    if (user?.id === 'demo-guest') {
      setTasks((currentTasks) => currentTasks.map((currentTask) => (
        currentTask.id === taskId
          ? { ...currentTask, summary: 'Demo summary: this task is ready to be worked on and tracked in the workspace.' }
          : currentTask
      )))
      setSummarizingTaskId('')
      return
    }
    try {
      const task = await requestTaskSummary(taskId, aiModel)
      const summarizedTask = toTaskView(task)
      setTasks((currentTasks) => currentTasks.map((currentTask) => (
        currentTask.id === taskId ? summarizedTask : currentTask
      )))
    } catch (error) {
      if (error.status === 401) setUser(null)
      setTaskError(error.message)
    } finally {
      setSummarizingTaskId('')
    }
  }

  async function signOut() {
    if (user?.id === 'demo-guest') {
      setUser(null)
      setTasks([])
      setAuthError('')
      routerNavigate('/login', { replace: true })
      return
    }
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/logout`, { method: 'POST', credentials: 'include' })
      if (!response.ok) throw new Error('Unable to sign out. Please try again.')
      setUser(null)
      setTasks([])
      setAuthError('')
      routerNavigate('/login', { replace: true })
    } catch (error) {
      setAuthError(error.message)
    }
  }

  function handleAuthSuccess(account) {
    setTasksLoading(true)
    setUser(account)
    setAuthError('')
    const nextPath = path === '/login' || path === '/register' ? '/' : path
    routerNavigate(nextPath, { replace: true })
  }

  function handleSkipLogin() {
    setTasks([])
    setTasksLoading(false)
    setTaskError('')
    setAuthError('')
    setUser({
      id: 'demo-guest',
      name: 'Demo Guest',
      email: 'guest@pulseworks.local',
      role: 'member',
    })
    routerNavigate('/', { replace: true })
  }

  function navigate(event, nextPath) {
    event.preventDefault()
    if (nextPath === '/activity') setNotificationCount(0)
    routerNavigate(nextPath)
    window.scrollTo(0, 0)
  }

  const page = publicPages[path]
  if (page) {
    const Page = page.component
    return (
      <div className="public-app">
        <Navbar title={page.title} activePath={path} onNavigate={navigate} />
        <Page />
      </div>
    )
  }

  if (path === '/login' || path === '/register') {
    return <AuthView mode={path.slice(1)} onSuccess={handleAuthSuccess} onSkip={handleSkipLogin} onNavigate={navigate} />
  }

  if (authLoading) {
    return <main className="auth-page"><p className="auth-loading">Checking your session...</p></main>
  }

  if (!user) {
    return (
      <>
        {authError && <p className="auth-session-error" role="alert">{authError}</p>}
        <AuthView mode="login" onSuccess={handleAuthSuccess} onSkip={handleSkipLogin} onNavigate={navigate} />
      </>
    )
  }

  if (path === '/admin' && user.role !== 'admin') {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <span className="auth-eyebrow">ACCESS RESTRICTED</span>
          <h1>Administrator access required</h1>
          <p>Your member account cannot manage team access.</p>
          <button className="primary-button auth-submit" onClick={(event) => navigate(event, '/')}>Return to workspace</button>
        </section>
      </main>
    )
  }

  const pageTitle = workspaceTitles[path] || 'Overview'

  return (
    <div className="app-shell">
      <Sidebar activePath={path} onNavigate={navigate} workspaceName={workspaceName} taskCount={openCount} user={user} onSignOut={signOut} />
      <main className="main-panel">
        <Topbar
          query={query}
          onQueryChange={setQuery}
          pageTitle={pageTitle}
          user={user}
          notificationCount={notificationCount}
          onNotifications={() => {
            setNotificationCount(0)
            routerNavigate('/activity')
          }}
        />
        <nav className="dashboard-page-nav" aria-label="Pages">
          {pageLinks.map(({ label, href }) => (
            <a href={href} key={href} onClick={(event) => navigate(event, href)}>{label}</a>
          ))}
        </nav>
        <SystemBanner />
        <div className="dashboard-content">
          {path === '/admin' ? (
            <AdminUsersView currentUser={user} />
          ) : path === '/activity' ? (
            <ActivityView
              user={user}
              socket={socket}
              connected={socketConnected}
              realtimeError={socketError}
            />
          ) : path === '/analytics' ? (
            <AnalyticsView tasks={tasks} aiModel={aiModel} />
          ) : path === '/documents' ? (
            <DocumentsView aiModel={aiModel} />
          ) : path === '/settings' ? (
            <SettingsView
              workspaceName={workspaceName}
              onWorkspaceNameChange={setWorkspaceName}
              aiModel={aiModel}
              onAiModelChange={setAiModel}
            />
          ) : path === '/tasks' ? (
            <section className="tasks-section">
              <div className="section-heading">
                <div><h2>All tasks</h2><p>Manage, filter, and track every task in your workspace.</p></div>
                <button className="primary-button" onClick={() => setFormOpen(true)}><Plus size={16} /> Create task</button>
              </div>
              <div className="task-toolbar">
                <div className="filter-tabs" role="tablist" aria-label="Filter tasks">
                  {['All tasks', 'In progress', 'Completed'].map((filter) => (
                    <button
                      className={`filter-tab ${activeFilter === filter ? 'selected' : ''}`}
                      key={filter}
                      onClick={() => setActiveFilter(filter)}
                      role="tab"
                      aria-selected={activeFilter === filter}
                    >
                      {filter}{filter === 'All tasks' && <span className="tab-count">{tasks.length}</span>}
                    </button>
                  ))}
                </div>
                <button className="sort-button"><span className="sort-dot" /> My tasks <ChevronDown size={14} /></button>
              </div>
              {taskError && <p className="task-error" role="alert">{taskError}</p>}
              <div className="task-list">
                {tasksLoading ? <div className="empty-state">Loading tasks...</div> : visibleTasks.length > 0 ? visibleTasks.map((task) => (
                  <TaskCard
                    task={task}
                    key={task.id}
                    onToggle={() => toggleTask(task.id)}
                    onSummarize={() => summarizeTask(task.id)}
                    summarizing={summarizingTaskId === task.id}
                  />
                )) : (
                  <div className="empty-state"><span className="empty-icon"><Search size={20} /></span><strong>No tasks found</strong><span>Try another search or create a new task.</span><button className="text-button" onClick={() => { setQuery(''); setActiveFilter('All tasks') }}>Clear filters</button></div>
                )}
              </div>
              <button className="add-task-row" onClick={() => setFormOpen(true)}><span><Plus size={16} /> Add a task</span><kbd>N</kbd></button>
            </section>
          ) : (
            <>
              <div className="welcome-row">
                <div>
                  <p className="eyebrow">{dateHeading()}</p>
                  <h1>Good morning, {user.name.split(/\s+/)[0]} <span className="wave">✦</span></h1>
                  <p className="welcome-subtitle">Here’s what’s happening with your workspace today.</p>
                </div>
                <button className="primary-button" onClick={() => setFormOpen(true)}><Plus size={17} /> Create task</button>
              </div>

              <section className="stats-grid" aria-label="Workspace summary">
                <article className="stat-card">
                  <div className="stat-top"><span className="stat-icon lavender"><ListTodo size={18} /></span><span className="stat-trend">+2 this week</span></div>
                  <strong className="stat-number">{tasks.length.toString().padStart(2, '0')}</strong>
                  <span className="stat-label">Total tasks</span>
                  <div className="stat-progress"><span style={{ width: `${tasks.length ? (completeCount / tasks.length) * 100 : 0}%` }} /></div>
                  <small>{completeCount} completed · {openCount} in progress</small>
                </article>
                <article className="stat-card">
                  <div className="stat-top"><span className="stat-icon mint"><Check size={18} /></span><span className="stat-trend">On track</span></div>
                  <strong className="stat-number">{completeCount.toString().padStart(2, '0')}</strong>
                  <span className="stat-label">Tasks completed</span>
                  <div className="stat-progress green-progress"><span style={{ width: `${tasks.length ? (completeCount / tasks.length) * 100 : 0}%` }} /></div>
                  <small>Keep up the great work</small>
                </article>
                <article className="stat-card focus-card">
                  <div className="focus-decoration"><Sparkles size={48} /></div>
                  <div className="stat-top"><span className="stat-icon peach"><Sparkles size={17} /></span><span className="focus-caption">AI WORKSPACE</span></div>
                  <strong className="focus-title">Make space for<br />your best work.</strong>
                  <span className="focus-subtitle">Your team’s knowledge, all in one place.</span>
                  <button className="text-button" onClick={(e) => navigate(e, '/analytics')}>Explore Pulse AI <ArrowUpRight size={14} /></button>
                </article>
              </section>

              <section className="tasks-section">
                <div className="section-heading">
                  <div><h2>Your tasks</h2><p>A little progress each day adds up.</p></div>
                  <button className="secondary-button" onClick={() => setFormOpen(true)}><Plus size={16} /> New task</button>
                </div>
                <div className="task-toolbar">
                  <div className="filter-tabs" role="tablist" aria-label="Filter tasks">
                    {['All tasks', 'In progress', 'Completed'].map((filter) => (
                      <button
                        className={`filter-tab ${activeFilter === filter ? 'selected' : ''}`}
                        key={filter}
                        onClick={() => setActiveFilter(filter)}
                        role="tab"
                        aria-selected={activeFilter === filter}
                      >
                        {filter}{filter === 'All tasks' && <span className="tab-count">{tasks.length}</span>}
                      </button>
                    ))}
                  </div>
                  <button className="sort-button"><span className="sort-dot" /> My tasks <ChevronDown size={14} /></button>
                </div>
                {taskError && <p className="task-error" role="alert">{taskError}</p>}
                <div className="task-list">
                  {tasksLoading ? <div className="empty-state">Loading tasks...</div> : visibleTasks.length > 0 ? visibleTasks.map((task) => (
                    <TaskCard
                      task={task}
                      key={task.id}
                      onToggle={() => toggleTask(task.id)}
                      onSummarize={() => summarizeTask(task.id)}
                      summarizing={summarizingTaskId === task.id}
                    />
                  )) : (
                    <div className="empty-state"><span className="empty-icon"><Search size={20} /></span><strong>No tasks found</strong><span>Try another search or create a new task.</span><button className="text-button" onClick={() => { setQuery(''); setActiveFilter('All tasks') }}>Clear filters</button></div>
                  )}
                </div>
                <button className="add-task-row" onClick={() => setFormOpen(true)}><span><Plus size={16} /> Add a task</span><kbd>N</kbd></button>
              </section>
            </>
          )}
          <footer className="dashboard-footer"><span>Made for teams that do great things.</span><span><span className="footer-status" /> All changes saved</span></footer>
        </div>
      </main>
      {formOpen && <TaskForm onClose={() => setFormOpen(false)} onSubmit={addTask} />}
    </div>
  )
}

export default App
