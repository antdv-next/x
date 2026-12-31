import "@antdv-next/x-markdown/themes/index.css";
import dayjs from "dayjs";
import advancedFormat from "dayjs/plugin/advancedFormat";
import customParseFormat from "dayjs/plugin/customParseFormat";
import localeData from "dayjs/plugin/localeData";
import weekday from "dayjs/plugin/weekday";
import weekOfYear from "dayjs/plugin/weekOfYear";
import weekYear from "dayjs/plugin/weekYear";
import { createPinia } from "pinia";
import { createApp, defineAsyncComponent } from "vue";

import App from "./App.vue";

dayjs.extend(customParseFormat);
dayjs.extend(advancedFormat);
dayjs.extend(weekOfYear);
dayjs.extend(weekYear);
dayjs.extend(weekday);
dayjs.extend(localeData);
import { i18n } from "./locales";
import "./assets/styles/index.css";
import "uno.css";

import router from "./router";

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.use(i18n);
app.component(
  "Demo",
  defineAsyncComponent(() => import("./components/doc-demo/demo.vue")),
);
app.component(
  "ComponentOverview",
  defineAsyncComponent(
    () => import("./components/component-overview/index.vue"),
  ),
);
app.component(
  "InstallDependencies",
  defineAsyncComponent(
    () => import("./components/install-dependencies/index.vue"),
  ),
);
app.component(
  "ComponentTokenTable",
  defineAsyncComponent(
    () => import("./components/token/component-token-table.vue"),
  ),
);

app.mount("#app");
