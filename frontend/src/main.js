import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { magnetic, reveal, tilt } from './directives/motion'

if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual'
}

const app = createApp(App)

app.directive('tilt', tilt)
app.directive('magnetic', magnetic)
app.directive('reveal', reveal)

app.mount('#app')
