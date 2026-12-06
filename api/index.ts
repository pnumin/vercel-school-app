import { getRequestListener } from "@hono/node-server";
import { productionApp } from "../src/server/runtime";
export default getRequestListener(productionApp().fetch);
