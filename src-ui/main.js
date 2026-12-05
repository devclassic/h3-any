import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import '@fontsource-variable/noto-sans-sc'
import 'element-plus/dist/index.css'
// 库入口里的样式引用打包时会被摇掉，这里显式引入（别名见 vite.config.js）
import 'loading-dev-vue/style.css'
import App from './App.vue'
import './assets/css/base.css'

const app = createApp(App)
app.use(ElementPlus)
app.mount('#app')
