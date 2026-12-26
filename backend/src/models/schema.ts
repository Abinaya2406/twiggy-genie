import type { DatabaseSync } from "node:sqlite";

/**
 * Initializes the normalized SQLite schema for Twiggy Genie.
 * Note: Restaurant and MenuItem columns are canonical commerce fields paired with
 * `source_id` and lossless `raw_attributes_json` — zero dataset rows are fabricated.
 */
export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      allergies_json TEXT NOT NULL DEFAULT '[]',
      dietary_preferences_json TEXT NOT NULL DEFAULT '[]',
      budget_cap_amount REAL CHECK (budget_cap_amount IS NULL OR budget_cap_amount >= 0),
      budget_currency TEXT,
      block_unknown_allergens INTEGER NOT NULL DEFAULT 0 CHECK (block_unknown_allergens IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      jti TEXT NOT NULL UNIQUE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens (user_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens (expires_at);

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT,
      cuisines_json TEXT NOT NULL DEFAULT '[]',
      address TEXT,
      city TEXT,
      area TEXT,
      rating REAL CHECK (rating IS NULL OR (rating >= 0 AND rating <= 5)),
      rating_count INTEGER CHECK (rating_count IS NULL OR rating_count >= 0),
      is_open INTEGER NOT NULL DEFAULT 1 CHECK (is_open IN (0, 1)),
      operating_hours_json TEXT NOT NULL DEFAULT '[]',
      time_zone TEXT,
      delivery_time_min_minutes REAL CHECK (delivery_time_min_minutes IS NULL OR delivery_time_min_minutes >= 0),
      delivery_time_max_minutes REAL CHECK (delivery_time_max_minutes IS NULL OR delivery_time_max_minutes >= 0),
      delivery_fee REAL CHECK (delivery_fee IS NULL OR delivery_fee >= 0),
      currency TEXT,
      raw_attributes_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK (
        delivery_time_min_minutes IS NULL
        OR delivery_time_max_minutes IS NULL
        OR delivery_time_max_minutes >= delivery_time_min_minutes
      )
    );
    CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants (city);
    CREATE INDEX IF NOT EXISTS idx_restaurants_is_open ON restaurants (is_open);

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL UNIQUE,
      restaurant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      category TEXT,
      price REAL NOT NULL CHECK (price >= 0),
      currency TEXT,
      is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1)),
      dietary_tags_json TEXT NOT NULL DEFAULT '[]',
      allergens_json TEXT,
      ingredients_json TEXT,
      preparation_time_minutes REAL CHECK (preparation_time_minutes IS NULL OR preparation_time_minutes >= 0),
      rating REAL CHECK (rating IS NULL OR (rating >= 0 AND rating <= 5)),
      raw_attributes_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants (id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_menu_items_restaurant_price ON menu_items (restaurant_id, price);
    CREATE INDEX IF NOT EXISTS idx_menu_items_category ON menu_items (category);
    CREATE INDEX IF NOT EXISTS idx_menu_items_is_available ON menu_items (is_available);

    CREATE TABLE IF NOT EXISTS carts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      restaurant_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants (id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      cart_id TEXT NOT NULL,
      menu_item_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 50),
      notes TEXT,
      PRIMARY KEY (cart_id, menu_item_id),
      FOREIGN KEY (cart_id) REFERENCES carts (id) ON DELETE CASCADE,
      FOREIGN KEY (menu_item_id) REFERENCES menu_items (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      restaurant_name TEXT NOT NULL,
      subtotal REAL NOT NULL CHECK (subtotal >= 0),
      delivery_fee REAL NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
      total REAL NOT NULL CHECK (total >= 0),
      currency TEXT,
      estimated_delivery_min_minutes REAL,
      estimated_delivery_max_minutes REAL,
      estimated_arrival_min_at TEXT,
      estimated_arrival_max_at TEXT,
      delivery_address TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PLACED' CHECK (
        status IN (
          'PENDING_CONFIRMATION',
          'PLACED',
          'CONFIRMED',
          'PREPARING',
          'OUT_FOR_DELIVERY',
          'DELIVERED',
          'CANCELLED'
        )
      ),
      status_history_json TEXT NOT NULL DEFAULT '[]',
      guardrail_snapshot_json TEXT NOT NULL,
      acknowledged_unknown_allergens INTEGER NOT NULL DEFAULT 0 CHECK (acknowledged_unknown_allergens IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, idempotency_key),
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants (id)
    );
    CREATE INDEX IF NOT EXISTS idx_orders_user_created_at ON orders (user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      menu_item_id TEXT NOT NULL,
      name TEXT NOT NULL,
      unit_price REAL NOT NULL CHECK (unit_price >= 0),
      quantity INTEGER NOT NULL CHECK (quantity >= 1),
      line_total REAL NOT NULL CHECK (line_total >= 0),
      notes TEXT,
      FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items (order_id);

    CREATE TABLE IF NOT EXISTS guardrail_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('CART_ADD', 'CART_UPDATE', 'ORDER_PREVIEW', 'ORDER_PLACE')),
      rule_type TEXT NOT NULL CHECK (rule_type IN ('ALLERGY', 'UNKNOWN_ALLERGEN', 'BUDGET')),
      outcome TEXT NOT NULL CHECK (outcome IN ('WARNING', 'BLOCKED')),
      reason TEXT NOT NULL,
      metadata_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_guardrail_events_user_id ON guardrail_events (user_id);

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      pending_checkout_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_conversations_user_updated ON conversations (user_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
      content TEXT NOT NULL,
      tool_name TEXT,
      tool_calls_json TEXT,
      tool_result_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation_created ON chat_messages (conversation_id, created_at ASC);
  `);
}
