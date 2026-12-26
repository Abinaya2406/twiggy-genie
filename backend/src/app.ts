import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import { apiRateLimiter } from "./middleware/rate-limit.middleware.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { cartRouter } from "./modules/cart/cart.routes.js";
import { catalogRouter } from "./modules/catalog/catalog.routes.js";
import { chatRouter } from "./modules/chat/chat.routes.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { ordersRouter } from "./modules/orders/orders.routes.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());

  const allowedOrigins = new Set(
    [env.FRONTEND_ORIGIN, env.MCP_ALLOWED_ORIGIN]
      .flatMap((value) => value.split(","))
      .map((origin) => origin.trim())
      .filter(Boolean)
  );

  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server / curl / local tests without Origin header
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(apiRateLimiter);

  // Health check at root (as requested) and under /api/v1
  app.use("/health", healthRouter);
  app.use("/api/v1/health", healthRouter);

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/catalog", catalogRouter);
  app.use("/api/v1/cart", cartRouter);
  app.use("/api/v1/orders", ordersRouter);
  app.use("/api/v1/chat", chatRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

