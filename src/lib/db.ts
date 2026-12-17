import mysql from "mysql2/promise";

declare global {
  var __hotelDb: mysql.Pool | undefined;
}

export const db =
  globalThis.__hotelDb ??
  mysql.createPool({
    host: process.env.DB_HOST ?? "127.0.0.1",
    port: Number(process.env.DB_PORT ?? 3306),
    database: process.env.DB_NAME ?? "hotel_app",
    user: process.env.DB_USER ?? "hotel_app",
    password: process.env.DB_PASSWORD ?? "HotelApp#2026_Kuat",
    charset: "utf8mb4",
    timezone: "+07:00",
  });

globalThis.__hotelDb = db;
