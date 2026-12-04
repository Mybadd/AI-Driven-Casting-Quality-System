import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowRight,
  BookOpen,
  ChartColumnIncreasing,
  Check,
  ChevronRight,
  ClipboardList,
  Crosshair,
  Database,
  Factory,
  FlaskConical,
  History,
  LayoutDashboard,
  Menu,
  PanelLeft,
  ScanLine,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import BatchExplorer from './BatchExplorer'
import { ProcessWorkspace } from './ProcessWorkspace'
import type { ProcessView } from './ProcessWorkspace'
import Overview from './Overview'
import VisualInspection from './VisualInspection'
import Methodology from './Methodology'
import { api } from './api'
import './App.css'

type View = ProcessView | 'overview' | 'explorer' | 'image' | 'guide'
interface Item {
  id: View
  title: string
  Icon: LucideIcon
}
const groups: { title: string; items: Item[] }[] = [
  {
    title: 'Workspace',
    items: [
      { id: 'overview', title: 'Overview', Icon: LayoutDashboard },
      { id: 'explorer', title: 'Batch explorer', Icon: Database },
      { id: 'history', title: 'Analysis history', Icon: History },
    ],
  },
  {
    title: 'Engineering',
    items: [
      { id: 'analysis', title: 'Batch analysis', Icon: ClipboardList },
      { id: 'results', title: 'Quality results', Icon: ChartColumnIncreasing },
      { id: 'engineering', title: 'Engineering review', Icon: FlaskConical },
      { id: 'scenarios', title: 'What-if explorer', Icon: SlidersHorizontal },
      { id: 'optimizer', title: 'Defect optimizer', Icon: Crosshair },
      { id: 'image', title: 'Visual inspection', Icon: ScanLine },
    ],
  },
]
const guide: Item = { id: 'guide', title: 'Methodology', Icon: BookOpen }
const pages = [...groups.flatMap((group) => group.items), guide]
function readView(): View {
  return pages.find((p) => p.id === location.hash.slice(1))?.id ?? 'overview'
}
function isProcess(v: View): v is ProcessView {
  return !['overview', 'explorer', 'image', 'guide'].includes(v)
}

function App() {
  const [view, setView] = useState<View>(readView)
  const [lastProcess, setLastProcess] = useState<ProcessView>(() => {
    const v = readView()
    return isProcess(v) ? v : 'analysis'
  })
  const [openedProcess, setOpenedProcess] = useState(() => isProcess(readView()))
  const [health, setHealth] = useState<
    { tabular_ready?: boolean; vision_ready?: boolean } | null | undefined
  >()
  const [query, setQuery] = useState('')
  const command = useRef<HTMLDialogElement>(null)
  const drawer = useRef<HTMLDialogElement>(null)
  const main = useRef<HTMLElement>(null)
  const healthRequest = useRef<AbortController | null>(null)
  const refreshHealth = useCallback(() => {
    healthRequest.current?.abort()
    const controller = new AbortController()
    healthRequest.current = controller
    void api<{ tabular_ready?: boolean; vision_ready?: boolean }>('/health', {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
    }).then(
      (value) => {
        if (!controller.signal.aborted) setHealth(value)
      },
      () => {
        if (!controller.signal.aborted) setHealth(null)
      },
    )
  }, [])
  useEffect(() => {
    void refreshHealth()
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshHealth()
    }, 30000)
    return () => {
      clearInterval(timer)
      healthRequest.current?.abort()
    }
  }, [refreshHealth])
  const activate = useCallback((next: View) => {
    setView(next)
    if (isProcess(next)) {
      setOpenedProcess(true)
      setLastProcess(next)
    }
    command.current?.close()
    drawer.current?.close()
  }, [])
  const navigate = useCallback(
    (next: View) => {
      if (location.hash !== '#' + next) history.pushState(null, '', '#' + next)
      activate(next)
      window.scrollTo(0, 0)
      requestAnimationFrame(() => main.current?.focus({ preventScroll: true }))
    },
    [activate],
  )
  const search = useCallback(() => {
    setQuery('')
    drawer.current?.close()
    if (!command.current?.open) command.current?.showModal()
  }, [])
  useEffect(() => {
    const sync = () => activate(readView())
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        search()
      }
    }
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('keydown', key)
    }
  }, [activate, search])
  const previousView = useRef(view)
  useEffect(() => {
    document.title = 'CastingIQ | ' + (pages.find((p) => p.id === view)?.title ?? 'Overview')
    if (previousView.current !== view && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      main.current?.animate(
        [
          { opacity: 0.7, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 185, easing: 'cubic-bezier(.2,.8,.2,1)' },
      )
    }
    previousView.current = view
  }, [view])
  useEffect(() => {
    const desktop = matchMedia('(min-width:961px)')
    const closeDrawer = () => {
      if (desktop.matches) drawer.current?.close()
    }
    desktop.addEventListener('change', closeDrawer)
    return () => desktop.removeEventListener('change', closeDrawer)
  }, [])
  const current = pages.find((p) => p.id === view)!
  const modelReady = view === 'image' ? health?.vision_ready : health?.tabular_ready
  const modelUnavailable = view === 'image' ? 'CNN unavailable' : 'Models offline'
  const matches = pages.filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const navItem = ({ id, title, Icon }: Item) => (
    <a
      key={id}
      href={'#' + id}
      className={'rail-link' + (view === id ? ' active' : '')}
      aria-current={view === id ? 'page' : undefined}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        navigate(id)
      }}
    >
      <Icon size={18} />
      <span>{title}</span>
    </a>
  )
  const navigation = (
    <>
      <a
        href="#overview"
        className="brand"
        aria-label="CastingIQ overview"
        onClick={(e) => {
          e.preventDefault()
          navigate('overview')
        }}
      >
        <img src="/favicon.svg" width="37" height="37" alt="" />
        <span>
          Casting<strong>IQ</strong>
        </span>
      </a>
      <nav className="rail-nav" aria-label="Workspace navigation">
        {groups.map((group) => (
          <div key={group.title} className="nav-section">
            <p>{group.title}</p>
            {group.items.map(navItem)}
          </div>
        ))}
      </nav>
      <div className="rail-foot">
        {navItem(guide)}
        <div className="rail-identity">
          <span>
            <Factory size={19} />
          </span>
          <div>
            <strong>Foundry workspace</strong>
            <small>Quality engineering</small>
          </div>
        </div>
      </div>
    </>
  )
  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#workspace-content"
        onClick={(e) => {
          e.preventDefault()
          main.current?.focus()
        }}
      >
        Skip to content
      </a>
      <aside className="nav-rail">{navigation}</aside>
      <dialog
        ref={drawer}
        className="mobile-drawer"
        aria-label="Navigation"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current?.close()
        }}
      >
        <div className="drawer-inner">
          <button
            className="drawer-close"
            onClick={() => drawer.current?.close()}
            aria-label="Close navigation"
          >
            <X size={19} />
          </button>
          {navigation}
        </div>
      </dialog>
      <div className="shell-body">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-toggle"
              aria-label="Open navigation"
              onClick={() => drawer.current?.showModal()}
            >
              <Menu size={21} />
            </button>
            <PanelLeft className="desktop-symbol" size={17} />
            <span className="workspace-crumb">Workspace</span>
            <a
              href="#overview"
              className="mobile-brand"
              aria-label="CastingIQ overview"
              onClick={(e) => {
                e.preventDefault()
                navigate('overview')
              }}
            >
              <img src="/favicon.svg" alt="" width="23" height="23" />
              CastingIQ
            </a>
            <ChevronRight size={14} />
            <strong>{current.title}</strong>
          </div>
          <div className="top-actions">
            <button className="search-trigger" onClick={search} aria-label="Search workspace">
              <Search size={16} />
              <span>Search workspace</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button
              className={'health' + (modelReady ? ' ready' : '')}
              onClick={() => void refreshHealth()}
              title="Refresh service status"
            >
              <Activity size={15} />
              <span>
                {health === undefined
                  ? 'Connecting'
                  : health === null
                    ? 'API offline'
                    : modelReady === false
                      ? modelUnavailable
                      : 'API online'}
              </span>
            </button>
          </div>
        </header>
        <main ref={main} tabIndex={-1} id="workspace-content" className="content">
          {view === 'overview' && <Overview navigate={navigate} />}
          {view === 'explorer' && <BatchExplorer />}
          {openedProcess && (
            <div hidden={!isProcess(view)}>
              <ProcessWorkspace view={isProcess(view) ? view : lastProcess} navigate={navigate} />
            </div>
          )}
          {view === 'image' && (
            <VisualInspection ready={health?.vision_ready} offline={health === null} />
          )}
          {view === 'guide' && <Methodology />}
        </main>
      </div>
      <dialog
        className="command-dialog"
        ref={command}
        aria-label="Search workspace"
        onClick={(e) => {
          if (e.target === command.current) command.current?.close()
        }}
      >
        <div>
          <div className="command-input">
            <Search size={20} />
            <input
              type="search"
              aria-label="Find a workspace screen"
              placeholder="Find a workspace screen…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matches.length) {
                  e.preventDefault()
                  navigate(matches[0].id)
                }
              }}
            />
            <button
              className="icon-link"
              onClick={() => command.current?.close()}
              aria-label="Close search"
            >
              <X size={18} />
            </button>
          </div>
          <div className="command-list">
            {matches.map(({ id, title, Icon }) => (
              <button key={id} onClick={() => navigate(id)}>
                <Icon size={17} />
                <span>{title}</span>
                {view === id ? <Check size={16} /> : <ArrowRight size={16} />}
              </button>
            ))}
            {!matches.length && <p>No matching screens.</p>}
          </div>
        </div>
      </dialog>
    </div>
  )
}
export default App
