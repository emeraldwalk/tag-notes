import { Navigate, Route, Router, useLocation } from '@solidjs/router'
import { createEffect, type JSX } from 'solid-js'
import BottomNav from './components/BottomNav'
import UpdateBanner from './components/UpdateBanner'
import Food from './routes/Food'
import FoodHistory from './routes/FoodHistory'
import MyFoods from './routes/MyFoods'
import Inbox from './routes/Inbox'
import Meds from './routes/Meds'
import Glucose from './routes/Glucose'
import NoteCreate from './routes/NoteCreate'
import NoteEditor from './routes/NoteEditor'
import NoteHistory from './routes/NoteHistory'
import Settings from './routes/Settings'
import { lastTab, rememberTab } from './lib/lastTab'
import styles from './App.module.css'

function Shell(props: { children?: JSX.Element }) {
  // The app opens at "/" (its start URL); that sends me back to the tab I was last on.
  const location = useLocation()
  createEffect(() => rememberTab(location.pathname))
  return (
    <div class={styles.shell}>
      <main class={styles.content}>{props.children}</main>
      <UpdateBanner />
      <BottomNav />
    </div>
  )
}

function App() {
  return (
    <Router root={Shell} base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <Route path="/" component={() => <Navigate href={lastTab()} />} />
      <Route path="/inbox" component={() => <Inbox view="new" />} />
      <Route path="/inbox/filed" component={() => <Inbox view="filed" />} />
      <Route path="/notes" component={NoteHistory} />
      <Route path="/notes/new" component={NoteCreate} />
      {/* The list used to live here; old bookmarks land on it. */}
      <Route path="/notes/history" component={() => <Navigate href="/notes" />} />
      <Route path="/notes/:id" component={NoteEditor} />
      <Route path="/food" component={Food} />
      <Route path="/food/history" component={FoodHistory} />
      <Route path="/food/foods" component={MyFoods} />
      <Route path="/meds" component={Meds} />
      {/* History is part of the Meds tab now. */}
      <Route path="/meds/history" component={() => <Navigate href="/meds" />} />
      <Route path="/glucose" component={Glucose} />
      <Route path="/settings" component={Settings} />
    </Router>
  )
}

export default App
