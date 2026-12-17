import mysql from "mysql2/promise";

declare global {
  var __hotelDb: mysql.Pool | undefined;
}

function databaseOptions(): mysql.PoolOptions {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const url = new URL(databaseUrl);
    return {
      host: url.hostname,
      port: Number(url.port || 3306),
      database: decodeURIComponent(url.pathname.slice(1)),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      charset: "utf8mb4",
      timezone: "+07:00",
      ssl: { rejectUnauthorized: false },
    };
  }

  return {
    host: process.env.DB_HOST ?? "127.0.0.1",
    port: Number(process.env.DB_PORT ?? 3306),
    database: process.env.DB_NAME ?? "railway",
    user: process.env.DB_USER ?? "root",
    password: process.env.DB_PASSWORD,
    charset: "utf8mb4",
    timezone: "+07:00",
    ssl:
      process.env.DB_SSL === "true"
        ? { rejectUnauthorized: false }
        : undefined,
  };
}

export const db =
  globalThis.__hotelDb ??
  mysql.createPool(databaseOptions());

globalThis.__hotelDb = db;
