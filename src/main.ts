import "./abort";
import { createApp } from "vue";
import { initTheme } from "./theme";
import Login from "./Login.vue";
import "@fontsource/barlow-condensed/700.css";
import "./style.css";

initTheme();
createApp(Login).mount("#app");
