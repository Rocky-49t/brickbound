import '@fontsource-variable/rubik'
import '@fontsource-variable/pixelify-sans'
import '@fontsource-variable/fredoka'
import '@fontsource-variable/red-hat-mono'
import { mount } from 'svelte'
import App from './ui/App.svelte'
import './ui/app.css'
import './ui/styles.css'

mount(App, { target: document.getElementById('app')! })
