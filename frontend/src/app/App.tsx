import { AppRouter } from './providers/AppRouter'
import { ToastProvider } from './providers/ToastProvider'

export function App() {
  return (
    <ToastProvider>
      <AppRouter />
    </ToastProvider>
  )
}

export default App
