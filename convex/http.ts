import { httpRouter } from "convex/server";
import { auth } from "./auth";
import { webhook } from "./luma";

const http = httpRouter();
auth.addHttpRoutes(http);
http.route({ path: "/luma/webhook", method: "POST", handler: webhook });
export default http;
