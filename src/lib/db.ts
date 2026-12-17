import mysql from "mysql2/promise";

declare global {
  var __hotelDb: mysql.Pool | undefined;
}

export const db =
  globalThis.__hotelDb ??
  mysql.createPool({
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
  });

globalThis.__hotelDb = db;
