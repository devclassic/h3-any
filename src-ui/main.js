import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import '@fontsource-variable/noto-sans-sc'
import 'element-plus/dist/index.css'
import App from './App.vue'
import './assets/css/base.css'

const app = createApp(App)
app.use(ElementPlus)
app.mount('#app')
