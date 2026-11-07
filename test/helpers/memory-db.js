const TABLE_NAMES = [
  "Users",
  "Products",
  "Orders",
  "OrderProducts",
  "Messages",
];

const ORDER_STATUSES = [
  "Processing pedido",
  "Pedido efetuado",
  "Aprovado",
  "Em separação",
  "Enviado",
  "Em rota de entrega",
  "Entregue",
  "Pagamento recusado",
];

const TABLE_DEFINITIONS = {
  Users: {
    defaults: {
      role: () => "user",
      created_at: () => new Date(),
    },
    notNullColumns: ["name", "password", "role", "created_at"],
  },
  Products: {
    defaults: {
      quantity: () => 0,
      created_at: () => new Date(),
    },
    numericColumns: ["price"],
    notNullColumns: ["name", "price", "quantity", "created_at"],
  },
  Orders: {
    defaults: {
      order_price: () => 0,
      status: () => "Processing pedido",
      created_at: () => new Date(),
      paid_at: () => null,
    },
    numericColumns: ["order_price"],
    notNullColumns: ["user_id", "status", "created_at"],
    checks: {
      orders_status_valid: (row) => ORDER_STATUSES.includes(row.status),
    },
  },
  OrderProducts: {
    defaults: {},
    numericColumns: ["total_price"],
    notNullColumns: ["order_id", "product_id", "quantity", "total_price"],
  },
  Messages: {
    defaults: {
      update_status_date: () => new Date(),
    },
    notNullColumns: [],
  },
};

function cloneRow(row) {
  const clone = {};

  for (const [column, value] of Object.entries(row)) {
    clone[column] = value instanceof Date ? new Date(value.getTime()) : value;
  }

  return clone;
}

function isFindOperator(condition) {
  return (
    condition !== null &&
    typeof condition === "object" &&
    typeof condition._type === "string"
  );
}

function matchesCondition(current, condition) {
  if (!isFindOperator(condition)) {
    if (condition instanceof Date) {
      return (
        current instanceof Date && current.getTime() === condition.getTime()
      );
    }

    if (
      typeof current === "number" &&
      (typeof condition === "string" || typeof condition === "bigint")
    ) {
      return current === Number(condition);
    }

    return current === condition;
  }

  const value = condition._value;
  const compare = Number(current);

  switch (condition._type) {
    case "in":
      return value.some((allowed) => matchesCondition(current, allowed));
    case "moreThanOrEqual":
      return compare >= Number(value);
    case "moreThan":
      return compare > Number(value);
    case "lessThanOrEqual":
      return compare <= Number(value);
    case "lessThan":
      return compare < Number(value);
    case "not":
      return !matchesCondition(current, value);
    case "isNull":
      return current === null || current === undefined;
    case "equal":
      return matchesCondition(current, value);
    default:
      throw new Error(
        `MemoryRepository: unsupported find operator "${condition._type}"`,
      );
  }
}

function matchesWhere(row, where) {
  if (!where) {
    return true;
  }

  return Object.entries(where).every(([column, condition]) =>
    matchesCondition(row[column], condition),
  );
}

function compareValues(left, right) {
  if (left instanceof Date && right instanceof Date) {
    return left.getTime() - right.getTime();
  }

  if (left === right) {
    return 0;
  }

  if (left === null || left === undefined) {
    return -1;
  }

  if (right === null || right === undefined) {
    return 1;
  }

  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }

  return String(left).localeCompare(String(right));
}

function sortRows(rows, order) {
  if (!order) {
    return rows;
  }

  const entries = Object.entries(order);

  return [...rows].sort((left, right) => {
    for (const [column, direction] of entries) {
      const result = compareValues(left[column], right[column]);

      if (result !== 0) {
        return direction === "DESC" ? -result : result;
      }
    }

    return 0;
  });
}

function toNumericColumn(value) {
  if (value === null || value === undefined) {
    return value;
  }

  return Number(value).toFixed(2);
}

function validateRow(entityName, row, rows, currentIndex = -1) {
  const definition = TABLE_DEFINITIONS[entityName] ?? {};

  for (const column of definition.notNullColumns ?? []) {
    if (row[column] === null || row[column] === undefined) {
      throw new Error(`NOT NULL constraint failed: ${entityName}.${column}`);
    }
  }

  for (const columns of definition.uniques ?? []) {
    const duplicate = rows.some(
      (candidate, index) =>
        index !== currentIndex &&
        columns.every(
          (column) => String(candidate[column]) === String(row[column]),
        ),
    );

    if (duplicate) {
      throw new Error(
        `UNIQUE constraint failed: ${entityName}(${columns.join(", ")})`,
      );
    }
  }

  for (const [constraint, predicate] of Object.entries(
    definition.checks ?? {},
  )) {
    if (!predicate(row)) {
      throw new Error(`CHECK constraint failed: ${entityName}.${constraint}`);
    }
  }
}

function resolveUpdateValue(value, row) {
  if (typeof value !== "function") {
    return value;
  }

  const expression = value();

  if (typeof expression !== "string") {
    return expression;
  }

  const trimmed = expression.trim();

  if (/^current_timestamp(\(\))?$/i.test(trimmed)) {
    return new Date();
  }

  const arithmetic =
    /^\(?\s*([A-Za-z_][A-Za-z0-9_]*)\s*([+\-*/])\s*(-?\d+(?:\.\d+)?)\s*\)?$/.exec(
      trimmed,
    );

  if (!arithmetic) {
    return expression;
  }

  const [, column, operator, operand] = arithmetic;
  const current = Number(row[column]);
  const amount = Number(operand);
  const operations = {
    "+": current + amount,
    "-": current - amount,
    "*": current * amount,
    "/": current / amount,
  };

  return operations[operator];
}

class MemoryRepository {
  constructor(database, entityName) {
    this.database = database;
    this.entityName = entityName;
  }

  get rows() {
    return this.database.tables[this.entityName];
  }

  get definition() {
    return TABLE_DEFINITIONS[this.entityName] ?? { defaults: {} };
  }

  create(data = {}) {
    return { ...data };
  }

  async find({ where, order, skip = 0, take } = {}) {
    const matches = this.rows.filter((row) => matchesWhere(row, where));

    const sorted = sortRows(matches, order);
    const paginated = take === undefined ? sorted.slice(skip) : sorted.slice(skip, skip + take);

    return paginated.map(cloneRow);
  }

  async findOneBy(criteria = {}) {
    const row = this.rows.find((candidate) =>
      matchesWhere(candidate, criteria),
    );

    return row ? cloneRow(row) : null;
  }

  async findBy(criteria = {}) {
    return this.find({ where: criteria });
  }

  async save(input) {
    const failure = this.database.consumeSaveFailure(this.entityName);

    if (failure) {
      throw failure;
    }

    if (Array.isArray(input)) {
      return input.map((entity) => this.saveOne(entity));
    }

    return this.saveOne(input);
  }

  saveOne(entity) {
    const existingIndex =
      entity.id === undefined || entity.id === null
        ? -1
        : this.rows.findIndex((row) => String(row.id) === String(entity.id));
    const row =
      existingIndex >= 0
        ? { ...this.rows[existingIndex], ...entity }
        : { ...entity };

    if (row.id === undefined || row.id === null) {
      row.id = this.database.nextId(this.entityName);
    }

    for (const [column, defaultValue] of Object.entries(
      this.definition.defaults,
    )) {
      if (row[column] === undefined) {
        row[column] = defaultValue();
      }
    }

    for (const column of this.definition.numericColumns ?? []) {
      if (row[column] !== undefined) {
        row[column] = toNumericColumn(row[column]);
      }
    }

    validateRow(this.entityName, row, this.rows, existingIndex);

    if (existingIndex >= 0) {
      this.rows[existingIndex] = row;
    } else {
      this.rows.push(row);
    }

    return cloneRow(row);
  }

  async update(criteria, partial) {
    const replacements = new Map();

    for (let index = 0; index < this.rows.length; index += 1) {
      const row = this.rows[index];

      if (!matchesWhere(row, criteria)) {
        continue;
      }

      const next = { ...row };

      for (const [column, value] of Object.entries(partial)) {
        next[column] = resolveUpdateValue(value, next);
      }

      for (const column of this.definition.numericColumns ?? []) {
        if (next[column] !== undefined) {
          next[column] = toNumericColumn(next[column]);
        }
      }

      replacements.set(index, next);
    }

    if (replacements.size === 0) {
      return { affected: 0, generatedMaps: [], raw: [] };
    }

    const candidateRows = this.rows.map(
      (row, index) => replacements.get(index) ?? row,
    );

    for (const [index, next] of replacements) {
      validateRow(this.entityName, next, candidateRows, index);
    }

    for (const [index, next] of replacements) {
      this.rows[index] = next;
    }

    return { affected: replacements.size, generatedMaps: [], raw: [] };
  }

  async delete(criteria = {}) {
    let affected = 0;

    for (let index = this.rows.length - 1; index >= 0; index -= 1) {
      if (matchesWhere(this.rows[index], criteria)) {
        this.rows.splice(index, 1);
        affected += 1;
      }
    }

    return { affected, raw: [] };
  }

  async count(options = {}) {
    const where =
      options && typeof options === "object" && "where" in options
        ? options.where
        : options;

    return this.rows.filter((row) => matchesWhere(row, where)).length;
  }
}

export class MemoryDatabase {
  constructor() {
    this.tables = {};
    this.sequences = {};
    this.repositories = {};
    this.beforeTransactionHooks = [];
    this.saveFailures = new Map();

    this.reset();
  }

  reset() {
    for (const name of TABLE_NAMES) {
      this.tables[name] = [];
      this.sequences[name] = 0;
    }

    this.beforeTransactionHooks = [];
    this.saveFailures = new Map();
  }

  repository(name) {
    if (!this.repositories[name]) {
      this.repositories[name] = new MemoryRepository(this, name);
    }

    return this.repositories[name];
  }

  nextId(name) {
    this.sequences[name] = (this.sequences[name] ?? 0) + 1;

    return this.sequences[name];
  }

  insert(name, data = {}) {
    return this.repository(name).saveOne(data);
  }

  onBeforeTransaction(hook) {
    this.beforeTransactionHooks.push(hook);
  }

  failNextSave(name, error) {
    this.saveFailures.set(name, error);
  }

  consumeSaveFailure(name) {
    const failure = this.saveFailures.get(name);

    if (!failure) {
      return null;
    }

    this.saveFailures.delete(name);

    return failure;
  }

  snapshot() {
    const tables = {};

    for (const name of TABLE_NAMES) {
      tables[name] = this.tables[name].map(cloneRow);
    }

    return { tables, sequences: { ...this.sequences } };
  }

  restore(snapshot) {
    for (const name of TABLE_NAMES) {
      this.tables[name] = snapshot.tables[name].map(cloneRow);
    }

    this.sequences = { ...snapshot.sequences };
  }

  async transaction(callback) {
    for (const hook of this.beforeTransactionHooks) {
      await hook(this);
    }

    const snapshot = this.snapshot();

    try {
      return await callback(this.manager);
    } catch (error) {
      this.restore(snapshot);
      throw error;
    }
  }

  get manager() {
    if (!this._manager) {
      this._manager = {
        getRepository: (name) => this.repository(name),
      };
    }

    return this._manager;
  }
}

export function createMemoryDatabase() {
  return new MemoryDatabase();
}

function resolveEntityName(entity) {
  if (typeof entity === "string") {
    return entity;
  }

  if (entity && typeof entity === "object") {
    return entity.name ?? entity.options?.name ?? String(entity);
  }

  return String(entity);
}

export async function installMemoryDataSource(database) {
  const { AppDataSource } = await import("../../api/config/data-source.js");

  AppDataSource.getRepository = (entity) =>
    database.repository(resolveEntityName(entity));
  AppDataSource.transaction = (callback) => database.transaction(callback);
  AppDataSource.query = async (sql, params = []) => {
    if (/UPDATE\s+products/i.test(sql) && /RETURNING/i.test(sql)) {
      const [adjustment, productId] = params.map(Number);
      const product = database.tables.Products.find(
        (item) => Number(item.id) === productId,
      );

      if (!product || Number(product.quantity) + adjustment < 0) {
        return [];
      }

      product.quantity = Number(product.quantity) + adjustment;
      return [{
        id: product.id,
        name: product.name,
        price: product.price,
        quantity: product.quantity,
      }];
    }

    throw new Error(`MemoryDataSource: unsupported query: ${sql}`);
  };
  AppDataSource.initialize = async () => {
    throw new Error("Database access is disabled in the test suite.");
  };

  return AppDataSource;
}

// Mock Redis para testes
const tokenVersions = new Map();

function criarMockRedis() {
  const store = new Map();

  return {
    isOpen: true,
    async get(key) {
      if (key.startsWith("auth:token-version:")) {
        return store.get(key) ?? "1";
      }
      return store.get(key) ?? null;
    },
    async set(key, value) {
      store.set(key, String(value));
      return "OK";
    },
    async incr(key) {
      const value = Number(store.get(key) || 0) + 1;
      store.set(key, String(value));
      return value;
    },
    async expire() {
      return 1;
    },
    async del(key) {
      store.delete(key);
      return 1;
    },
    clear() {
      store.clear();
    },
    on() {},
  };
}

const mockRedis = criarMockRedis();

// Injeta o mock no global antes de qualquer import da app
globalThis.__MOCK_REDIS__ = mockRedis;

export function setupTestEnv() {
  process.env.JWT_SECRET = "test-jwt-secret";
  delete process.env.DATABASE_URL;

  if (!console.log.__testWrapped) {
    const originalLog = console.log.bind(console);

    const wrapped = (...args) => {
      if (typeof args[0] === "string" && args[0].startsWith("[messaging]")) {
        return;
      }

      originalLog(...args);
    };

    wrapped.__testWrapped = true;
    console.log = wrapped;
  }
}

// Helper para testes de autenticação
export function setTokenVersion(userId, version) {
  tokenVersions.set(userId, version);
  mockRedis.set(`auth:token-version:${userId}`, version);
}

export function resetTestRedis() {
  tokenVersions.clear();
  mockRedis.clear();

  for (const userId of [1, 2, 99]) {
    mockRedis.set(`auth:token-version:${userId}`, 1);
  }
}

export function getMockRedis() {
  return mockRedis;
}
