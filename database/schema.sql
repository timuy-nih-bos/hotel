CREATE DATABASE IF NOT EXISTS webhotel
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE webhotel;

-- ========== PENGGUNA & PROFIL ==========
CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(30) NOT NULL UNIQUE,
  full_name VARCHAR(100) NOT NULL,
  role ENUM('admin','receptionist','manager') NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  must_change_password TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  failed_login_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE hotel_profile (
  id TINYINT UNSIGNED NOT NULL DEFAULT 1 PRIMARY KEY,      -- selalu 1 baris
  name VARCHAR(120) NOT NULL,
  address VARCHAR(255) NOT NULL,
  phone VARCHAR(30) NULL,
  logo_path VARCHAR(255) NULL,
  invoice_footer VARCHAR(255) NULL,
  checkin_time TIME NOT NULL DEFAULT '14:00:00',
  checkout_time TIME NOT NULL DEFAULT '12:00:00',
  weekend_days VARCHAR(20) NOT NULL DEFAULT '5,6',         -- ISO: 1=Senin ... 7=Minggu
  cancel_refund_percent TINYINT UNSIGNED NOT NULL DEFAULT 80,
  noshow_refund_percent TINYINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ========== KAMAR & TARIF ==========
CREATE TABLE room_types (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(60) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  capacity TINYINT UNSIGNED NOT NULL DEFAULT 2,
  base_rate BIGINT UNSIGNED NOT NULL DEFAULT 0,            -- diatur Manajer; 0 = belum bisa dipesan
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE rooms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  room_number VARCHAR(10) NOT NULL UNIQUE,
  room_type_id INT UNSIGNED NOT NULL,
  floor TINYINT UNSIGNED NOT NULL DEFAULT 1,
  status ENUM('available','occupied','dirty','out_of_order') NOT NULL DEFAULT 'available',
  out_of_order_reason VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (room_type_id) REFERENCES room_types(id),
  INDEX idx_rooms_status (status)
) ENGINE=InnoDB;

CREATE TABLE rate_rules (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  room_type_id INT UNSIGNED NOT NULL,
  rule_type ENUM('weekend','high_season') NOT NULL,
  name VARCHAR(80) NOT NULL,
  start_date DATE NULL,                                    -- NULL untuk weekend
  end_date DATE NULL,                                      -- NULL untuk weekend
  rate BIGINT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (room_type_id) REFERENCES room_types(id),
  INDEX idx_rate_lookup (room_type_id, rule_type, is_active, start_date, end_date)
) ENGINE=InnoDB;

-- ========== PERSEDIAAN ==========
CREATE TABLE inventory_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  kind ENUM('minibar','amenity') NOT NULL,
  unit VARCHAR(20) NOT NULL DEFAULT 'pcs',
  central_stock INT NOT NULL DEFAULT 0,
  min_stock INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE room_minibar_stock (
  room_id INT UNSIGNED NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  qty INT NOT NULL DEFAULT 0,                              -- boleh negatif (ditandai merah)
  par_qty INT NOT NULL DEFAULT 0,
  PRIMARY KEY (room_id, item_id),
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  FOREIGN KEY (item_id) REFERENCES inventory_items(id)
) ENGINE=InnoDB;

CREATE TABLE amenity_standards (
  room_type_id INT UNSIGNED NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  qty_per_checkout INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (room_type_id, item_id),
  FOREIGN KEY (room_type_id) REFERENCES room_types(id),
  FOREIGN KEY (item_id) REFERENCES inventory_items(id)
) ENGINE=InnoDB;

CREATE TABLE services (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  category ENUM('laundry','minibar','fine','other') NOT NULL,
  price BIGINT UNSIGNED NOT NULL DEFAULT 0,
  is_open_price TINYINT(1) NOT NULL DEFAULT 0,             -- nominal diisi saat transaksi (mis. denda)
  inventory_item_id INT UNSIGNED NULL,                     -- wajib untuk kategori minibar
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id)
) ENGINE=InnoDB;

-- ========== TAMU, SHIFT, RESERVASI ==========
CREATE TABLE guests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  address VARCHAR(255) NOT NULL,
  identity_number VARCHAR(50) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_guest_phone (phone),
  INDEX idx_guest_name (full_name)
) ENGINE=InnoDB;

CREATE TABLE shifts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  status ENUM('open','closed') NOT NULL DEFAULT 'open',
  opened_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  opening_cash BIGINT UNSIGNED NOT NULL DEFAULT 0,
  closed_at DATETIME NULL,
  expected_cash BIGINT NULL,
  counted_cash BIGINT UNSIGNED NULL,
  cash_difference BIGINT NULL,                             -- counted - expected
  difference_note VARCHAR(255) NULL,
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_shift_user (user_id, status)
) ENGINE=InnoDB;

CREATE TABLE reservations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_no VARCHAR(25) NOT NULL UNIQUE,              -- RSV/2026/12/0001
  guest_id INT UNSIGNED NOT NULL,
  source ENUM('walk_in','phone') NOT NULL,
  status ENUM('booked','checked_in','checked_out','cancelled','no_show') NOT NULL DEFAULT 'booked',
  arrival_date DATE NOT NULL,
  departure_date DATE NOT NULL,
  guest_count TINYINT UNSIGNED NOT NULL DEFAULT 1,
  notes VARCHAR(255) NULL,
  forfeited_amount BIGINT UNSIGNED NOT NULL DEFAULT 0,     -- deposit hangus (batal/no-show)
  cancel_reason VARCHAR(255) NULL,
  cancelled_at DATETIME NULL,
  cancelled_by INT UNSIGNED NULL,
  checked_in_at DATETIME NULL,
  checked_in_by INT UNSIGNED NULL,
  checked_out_at DATETIME NULL,
  checked_out_by INT UNSIGNED NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (guest_id) REFERENCES guests(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (cancelled_by) REFERENCES users(id),
  FOREIGN KEY (checked_in_by) REFERENCES users(id),
  FOREIGN KEY (checked_out_by) REFERENCES users(id),
  INDEX idx_resv_status_arrival (status, arrival_date),
  INDEX idx_resv_departure (status, departure_date)
) ENGINE=InnoDB;

CREATE TABLE reservation_rooms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_id INT UNSIGNED NOT NULL,
  room_type_id INT UNSIGNED NOT NULL,                      -- tipe yang dipesan
  room_id INT UNSIGNED NULL,                               -- terisi saat check-in (kamar saat ini)
  FOREIGN KEY (reservation_id) REFERENCES reservations(id),
  FOREIGN KEY (room_type_id) REFERENCES room_types(id),
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  INDEX idx_rr_room (room_id)
) ENGINE=InnoDB;

CREATE TABLE stay_nights (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_room_id INT UNSIGNED NOT NULL,
  night_date DATE NOT NULL,
  room_id INT UNSIGNED NOT NULL,
  rate BIGINT UNSIGNED NOT NULL,                           -- tarif beku
  rate_basis ENUM('base','weekend','high_season') NOT NULL,
  UNIQUE KEY uq_rr_night (reservation_room_id, night_date),
  FOREIGN KEY (reservation_room_id) REFERENCES reservation_rooms(id),
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  INDEX idx_night_date (night_date)
) ENGINE=InnoDB;

CREATE TABLE room_moves (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_room_id INT UNSIGNED NOT NULL,
  from_room_id INT UNSIGNED NOT NULL,
  to_room_id INT UNSIGNED NOT NULL,
  reason VARCHAR(255) NOT NULL,
  moved_by INT UNSIGNED NOT NULL,
  moved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (reservation_room_id) REFERENCES reservation_rooms(id),
  FOREIGN KEY (from_room_id) REFERENCES rooms(id),
  FOREIGN KEY (to_room_id) REFERENCES rooms(id),
  FOREIGN KEY (moved_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- ========== TAGIHAN & PEMBAYARAN ==========
CREATE TABLE charges (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_id INT UNSIGNED NOT NULL,
  reservation_room_id INT UNSIGNED NULL,
  room_id INT UNSIGNED NULL,                               -- snapshot kamar (wajib utk minibar)
  service_id INT UNSIGNED NOT NULL,
  category ENUM('laundry','minibar','fine','other') NOT NULL,   -- snapshot
  description VARCHAR(255) NOT NULL,                       -- snapshot nama + keterangan
  qty INT UNSIGNED NOT NULL DEFAULT 1,
  unit_price BIGINT UNSIGNED NOT NULL,
  amount BIGINT UNSIGNED NOT NULL,                         -- qty * unit_price
  created_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_voided TINYINT(1) NOT NULL DEFAULT 0,
  void_reason VARCHAR(255) NULL,
  voided_by INT UNSIGNED NULL,
  voided_at DATETIME NULL,
  FOREIGN KEY (reservation_id) REFERENCES reservations(id),
  FOREIGN KEY (reservation_room_id) REFERENCES reservation_rooms(id),
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  FOREIGN KEY (service_id) REFERENCES services(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (voided_by) REFERENCES users(id),
  INDEX idx_charge_resv (reservation_id, is_voided)
) ENGINE=InnoDB;

CREATE TABLE payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  payment_no VARCHAR(25) NOT NULL UNIQUE,                  -- PAY/2026/12/0001
  reservation_id INT UNSIGNED NOT NULL,
  shift_id INT UNSIGNED NOT NULL,
  payment_type ENUM('deposit','payment','refund') NOT NULL,
  method ENUM('cash','edc') NOT NULL,
  amount BIGINT UNSIGNED NOT NULL,
  cash_tendered BIGINT UNSIGNED NULL,                      -- hanya tampilan struk (tunai)
  edc_approval_code VARCHAR(30) NULL,
  edc_card_last4 CHAR(4) NULL,
  note VARCHAR(255) NULL,                                  -- mis. "Refund pembatalan 80%"
  received_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_voided TINYINT(1) NOT NULL DEFAULT 0,
  void_reason VARCHAR(255) NULL,
  voided_by INT UNSIGNED NULL,
  voided_at DATETIME NULL,
  FOREIGN KEY (reservation_id) REFERENCES reservations(id),
  FOREIGN KEY (shift_id) REFERENCES shifts(id),
  FOREIGN KEY (received_by) REFERENCES users(id),
  FOREIGN KEY (voided_by) REFERENCES users(id),
  INDEX idx_pay_resv (reservation_id, is_voided),
  INDEX idx_pay_shift (shift_id, is_voided)
) ENGINE=InnoDB;

CREATE TABLE invoices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_no VARCHAR(25) NOT NULL UNIQUE,                  -- INV/2026/12/0001
  reservation_id INT UNSIGNED NOT NULL UNIQUE,             -- 1 invoice per reservasi
  room_total BIGINT UNSIGNED NOT NULL,
  charges_total BIGINT UNSIGNED NOT NULL,
  grand_total BIGINT UNSIGNED NOT NULL,
  issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  issued_by INT UNSIGNED NOT NULL,
  print_count INT UNSIGNED NOT NULL DEFAULT 0,
  FOREIGN KEY (reservation_id) REFERENCES reservations(id),
  FOREIGN KEY (issued_by) REFERENCES users(id),
  INDEX idx_invoice_issued (issued_at)
) ENGINE=InnoDB;

-- ========== STOK ==========
CREATE TABLE stock_movements (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id INT UNSIGNED NOT NULL,
  room_id INT UNSIGNED NULL,
  movement_type ENUM('restock_central','transfer_to_room','minibar_usage',
                     'amenity_usage','adjustment_central','adjustment_room') NOT NULL,
  central_delta INT NOT NULL DEFAULT 0,                    -- perubahan stok pusat (bertanda)
  room_delta INT NOT NULL DEFAULT 0,                       -- perubahan stok kamar (bertanda)
  reservation_id INT UNSIGNED NULL,
  charge_id INT UNSIGNED NULL,
  note VARCHAR(255) NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (item_id) REFERENCES inventory_items(id),
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_stock_item_date (item_id, created_at),
  INDEX idx_stock_type_date (movement_type, created_at)
) ENGINE=InnoDB;

-- ========== PENOMORAN & AUDIT ==========
CREATE TABLE number_sequences (
  seq_key VARCHAR(30) NOT NULL PRIMARY KEY,                -- mis. 'INV-2026-12'
  last_number INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  user_id INT UNSIGNED NULL,                               -- NULL bila login gagal tanpa user
  username VARCHAR(30) NULL,
  user_role VARCHAR(20) NULL,
  action VARCHAR(40) NOT NULL,
  entity_type VARCHAR(40) NULL,
  entity_id VARCHAR(40) NULL,
  description VARCHAR(500) NULL,
  old_values JSON NULL,
  new_values JSON NULL,
  ip_address VARCHAR(45) NULL,
  INDEX idx_audit_date (created_at),
  INDEX idx_audit_user (user_id),
  INDEX idx_audit_action (action)
) ENGINE=InnoDB;
