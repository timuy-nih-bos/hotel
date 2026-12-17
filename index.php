<?php
declare(strict_types=1);

require __DIR__ . '/app/bootstrap.php';

$routes = require __DIR__ . '/app/routes.php';
$page = (string) ($_GET['page'] ?? 'dashboard');
if (!isset($routes[$page])) {
    $page = current_user() === null ? 'login' : '404';
    http_response_code(404);
}

if ($page !== 'login' && current_user() !== null) {
    require_login();
}
if (isset($routes[$page]['roles']) && $routes[$page]['roles'] !== [] && current_user() !== null
    && !in_array(current_user()['role'], $routes[$page]['roles'], true)) {
    $page = '403';
    http_response_code(403);
}
if ($page !== 'login' && current_user() === null && $page !== '404') {
    redirect('login');
}

if ($page === 'admin/logo') {
    $profile = $pdo->query('SELECT logo_path FROM hotel_profile WHERE id = 1')->fetch();
    $logoName = (string) ($profile['logo_path'] ?? '');
    if ($logoName === '' || !preg_match('/^[a-f0-9]{32}\.(png|jpg)$/', $logoName)) {
        http_response_code(404);
        exit;
    }
    $logoPath = __DIR__ . '/storage/logo/' . $logoName;
    if (!is_file($logoPath)) {
        http_response_code(404);
        exit;
    }
    header('Content-Type: ' . (str_ends_with($logoName, '.png') ? 'image/png' : 'image/jpeg'));
    header('Cache-Control: private, no-store');
    readfile($logoPath);
    exit;
}

if ($page === 'front/rooms' && ($_GET['format'] ?? '') === 'json') {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    $roomData = $pdo->query(
        'SELECT r.room_number, r.floor, r.status, rt.name AS room_type,
                g.full_name AS guest_name, res.departure_date
         FROM rooms r JOIN room_types rt ON rt.id = r.room_type_id
         LEFT JOIN reservation_rooms rr ON rr.room_id = r.id
         LEFT JOIN reservations res ON res.id = rr.reservation_id AND res.status = "checked_in"
         LEFT JOIN guests g ON g.id = res.guest_id
         WHERE r.is_active = 1 ORDER BY r.floor, r.room_number'
    )->fetchAll();
    echo json_encode(['rooms' => $roomData], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}

if ($page === 'front/reservations/new' && ($_GET['format'] ?? '') === 'estimate') {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    try {
        $typeId = filter_var($_GET['type'] ?? null, FILTER_VALIDATE_INT);
        $arrival = (string) ($_GET['from'] ?? '');
        $departure = (string) ($_GET['to'] ?? '');
        if ($typeId === false || $typeId < 1 || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $arrival)
            || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $departure)) {
            throw new InvalidArgumentException('Pilih tipe kamar dan tanggal menginap yang valid.');
        }
        $nightRates = RateService::nights($pdo, $typeId, $arrival, $departure);
        echo json_encode([
            'total' => array_sum(array_column($nightRates, 'rate')),
            'nights' => $nightRates,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    } catch (Throwable $exception) {
        http_response_code(400);
        echo json_encode(['error' => $exception->getMessage()], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    }
    exit;
}

$errorMessage = null;
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        verify_csrf();
        $action = (string) ($_POST['action'] ?? '');
        $user = current_user();
        $actionRoles = [
            'logout' => ['admin', 'receptionist', 'manager'],
            'change_password' => ['admin', 'receptionist', 'manager'],
            'shift_open' => ['receptionist'],
            'shift_close' => ['receptionist'],
            'room_status' => ['receptionist'],
            'reservation_create' => ['receptionist'],
            'checkin' => ['receptionist'],
            'reservation_cancel' => ['receptionist'],
            'reservation_no_show' => ['receptionist'],
            'room_move' => ['receptionist'],
            'extend_stay' => ['receptionist'],
            'payment_add' => ['receptionist'],
            'charge_add' => ['receptionist'],
            'payment_void' => ['receptionist'],
            'charge_void' => ['receptionist'],
            'checkout' => ['receptionist'],
            'user_create' => ['admin'],
            'user_toggle' => ['admin'],
            'user_update' => ['admin'],
            'user_reset_password' => ['admin'],
            'hotel_profile_update' => ['admin'],
            'room_type_create' => ['admin'],
            'room_create' => ['admin'],
            'room_toggle' => ['admin'],
            'room_ooo' => ['admin'],
            'room_restore' => ['admin'],
            'room_type_toggle' => ['admin'],
            'service_create' => ['admin'],
            'service_update' => ['admin'],
            'service_toggle' => ['admin'],
            'inventory_item_create' => ['admin'],
            'inventory_item_update' => ['admin'],
            'inventory_item_toggle' => ['admin'],
            'rate_update' => ['manager'],
            'season_create' => ['manager'],
            'season_update' => ['manager'],
            'season_deactivate' => ['manager'],
            'stock_restock' => ['manager'],
            'stock_transfer' => ['manager'],
            'stock_adjust' => ['manager'],
            'amenity_standard_save' => ['manager'],
            'amenity_standard_remove' => ['manager'],
        ];
        if ($action !== 'login' && ($user === null || !isset($actionRoles[$action]) || !in_array($user['role'], $actionRoles[$action], true))) {
            http_response_code($user === null ? 401 : 403);
            throw new RuntimeException('Anda tidak memiliki izin untuk menjalankan tindakan ini.');
        }
        if ($user !== null && (int) $user['must_change_password'] === 1 && !in_array($action, ['change_password', 'logout'], true)) {
            throw new RuntimeException('Ganti password terlebih dahulu sebelum melakukan tindakan lain.');
        }
        $oneTimeActions = [
            'shift_open', 'shift_close', 'reservation_create', 'checkin', 'reservation_cancel',
            'reservation_no_show', 'payment_add', 'charge_add', 'payment_void', 'charge_void', 'checkout',
        ];
        if (in_array($action, $oneTimeActions, true)) {
            consume_form_once($action);
        }
        switch ($action) {
            case 'login':
                if ($user !== null) {
                    redirect('dashboard');
                }
                if (login_user($pdo, trim((string) ($_POST['username'] ?? '')), (string) ($_POST['password'] ?? ''))) {
                    redirect('dashboard');
                }
                $errorMessage = 'Username atau password salah.';
                break;
            case 'logout':
                logout_user($pdo);
                redirect('login');
            case 'change_password':
                $password = (string) ($_POST['password'] ?? '');
                if (strlen($password) < 8 || !preg_match('/[A-Za-z]/', $password) || !preg_match('/[0-9]/', $password)) {
                    throw new InvalidArgumentException('Password minimal 8 karakter dan harus mengandung huruf serta angka.');
                }
                $pdo->beginTransaction();
                $current = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id');
                $current->execute(['id' => $user['id']]);
                if (!password_verify((string) ($_POST['current_password'] ?? ''), (string) $current->fetchColumn())) {
                    throw new InvalidArgumentException('Password saat ini tidak sesuai.');
                }
                $update = $pdo->prepare('UPDATE users SET password_hash = :hash, must_change_password = 0 WHERE id = :id');
                $update->execute(['hash' => password_hash($password, PASSWORD_DEFAULT), 'id' => $user['id']]);
                $_SESSION['user']['must_change_password'] = 0;
                audit_log($pdo, 'PASSWORD_CHANGE', 'user', (int) $user['id'], 'Password diganti');
                $pdo->commit();
                flash('success', 'Password berhasil diperbarui.');
                redirect('dashboard');
            case 'shift_open':
                ShiftService::open($pdo, (int) $user['id'], post_int('opening_cash'));
                flash('success', 'Shift berhasil dibuka.');
                redirect('front/shift');
            case 'shift_close':
                ShiftService::close($pdo, post_int('shift_id', 1), (int) $user['id'], post_int('counted_cash'), post_string('difference_note', 255));
                flash('success', 'Shift berhasil ditutup.');
                redirect('front/shift');
            case 'room_status':
                $roomId = post_int('room_id', 1);
                $target = (string) ($_POST['status'] ?? '');
                if (!in_array($target, ['available', 'dirty'], true)) {
                    throw new InvalidArgumentException('Status kamar tidak valid.');
                }
                $pdo->beginTransaction();
                $roomQuery = $pdo->prepare('SELECT status FROM rooms WHERE id = :id FOR UPDATE');
                $roomQuery->execute(['id' => $roomId]);
                $oldStatus = $roomQuery->fetchColumn();
                $allowed = ($oldStatus === 'dirty' && $target === 'available') || ($oldStatus === 'available' && $target === 'dirty');
                if (!$allowed) {
                    throw new RuntimeException('Perubahan status kamar tidak diizinkan.');
                }
                $pdo->prepare('UPDATE rooms SET status = :status WHERE id = :id')->execute(['status' => $target, 'id' => $roomId]);
                audit_log($pdo, 'ROOM_STATUS_CHANGE', 'room', $roomId, 'Status kamar diubah', ['status' => $oldStatus], ['status' => $target]);
                $pdo->commit();
                flash('success', 'Status kamar diperbarui.');
                redirect('front/rooms');
            case 'reservation_create':
                $source = (string) ($_POST['source'] ?? '');
                $typeId = post_int('room_type_id', 1);
                $line = ['room_type_id' => $typeId, 'quantity' => 1];
                if ($source === 'walk_in') {
                    $line['room_ids'] = [post_int('room_id', 1)];
                    $arrival = date('Y-m-d');
                } else {
                    $arrival = post_string('arrival_date', 10, true);
                }
                $reservationId = ReservationService::create($pdo, [
                    'source' => $source,
                    'arrival_date' => $arrival,
                    'departure_date' => post_string('departure_date', 10, true),
                    'full_name' => post_string('full_name', 100, true),
                    'phone' => post_string('phone', 30, true),
                    'address' => post_string('address', 255, true),
                    'guest_count' => post_int('guest_count', 1),
                    'notes' => post_string('notes', 255),
                    'rooms' => [$line],
                ], (int) $user['id']);
                flash('success', 'Reservasi berhasil dibuat.');
                redirect('front/reservations/view', ['id' => $reservationId]);
            case 'checkin':
                ReservationService::checkIn($pdo, post_int('reservation_id', 1), array_map('intval', (array) ($_POST['room_ids'] ?? [])), (int) $user['id']);
                flash('success', 'Check-in berhasil.');
                redirect('front/reservations/view', ['id' => (int) $_POST['reservation_id']]);
            case 'room_move':
                ReservationService::moveRoom(
                    $pdo,
                    post_int('reservation_id', 1),
                    post_int('reservation_room_id', 1),
                    post_int('to_room_id', 1),
                    post_string('reason', 255, true),
                    (int) $user['id']
                );
                flash('success', 'Pindah kamar berhasil; tarif malam hari ini dan berikutnya dihitung ulang.');
                redirect('front/reservations/view', ['id' => (int) $_POST['reservation_id']]);
            case 'extend_stay':
                ReservationService::extend(
                    $pdo,
                    post_int('reservation_id', 1),
                    post_string('departure_date', 10, true),
                    (int) $user['id']
                );
                flash('success', 'Masa inap berhasil diperpanjang.');
                redirect('front/reservations/view', ['id' => (int) $_POST['reservation_id']]);
            case 'payment_add':
                $paymentAmount = post_int('amount', 1);
                PaymentService::add($pdo, post_int('reservation_id', 1), [[
                    'type' => (string) ($_POST['payment_type'] ?? ''),
                    'method' => (string) ($_POST['method'] ?? ''),
                    'amount' => $paymentAmount,
                    'cash_tendered' => post_optional_int('cash_tendered', $paymentAmount),
                    'approval' => post_string('approval', 30),
                    'last4' => post_string('last4', 4),
                ]], (int) $user['id']);
                flash('success', 'Pembayaran berhasil dicatat.');
                redirect('front/reservations/view', ['id' => (int) $_POST['reservation_id']]);
            case 'reservation_cancel':
            case 'reservation_no_show':
                $refundAmount = PaymentService::cancel(
                    $pdo,
                    post_int('reservation_id', 1),
                    post_string('reason', 255, true),
                    (int) $user['id'],
                    $action === 'reservation_no_show',
                    (string) ($_POST['refund_method'] ?? 'cash'),
                    post_string('approval', 30)
                );
                flash('success', $action === 'reservation_no_show' ? 'Reservasi ditandai no-show.' : 'Reservasi dibatalkan; refund ' . rupiah($refundAmount ?? 0) . '.');
                redirect('front/reservations/view', ['id' => (int) $_POST['reservation_id']]);
            case 'charge_void':
                FolioService::voidCharge($pdo, post_int('charge_id', 1), post_string('reason', 255, true), (int) $user['id']);
                flash('success', 'Charge berhasil di-void.');
                redirect('front/reservations/view', ['id' => (int) $_POST['reservation_id']]);
            case 'payment_void':
                PaymentService::void($pdo, post_int('payment_id', 1), post_string('reason', 255, true), (int) $user['id']);
                flash('success', 'Pembayaran berhasil di-void.');
                redirect('front/reservations/view', ['id' => (int) $_POST['reservation_id']]);
            case 'charge_add':
                FolioService::addCharge($pdo, [
                    'reservation_id' => post_int('reservation_id', 1),
                    'service_id' => post_int('service_id', 1),
                    'qty' => post_int('qty', 1),
                    'unit_price' => post_optional_int('unit_price'),
                    'description' => post_string('description', 200),
                    'room_id' => post_int('room_id'),
                    'reservation_room_id' => post_int('reservation_room_id'),
                ], (int) $user['id']);
                flash('success', 'Layanan berhasil ditambahkan.');
                redirect('front/reservations/view', ['id' => (int) $_POST['reservation_id']]);
            case 'checkout':
                $invoiceId = PaymentService::checkout($pdo, post_int('reservation_id', 1), (int) $user['id']);
                flash('success', 'Check-out berhasil. Invoice #' . $invoiceId . ' diterbitkan.');
                redirect('front/reservations/view', ['id' => (int) $_POST['reservation_id']]);
            case 'user_create':
                $username = post_string('username', 30, true);
                $name = post_string('full_name', 100, true);
                $role = (string) ($_POST['role'] ?? '');
                $password = (string) ($_POST['password'] ?? '');
                if (!preg_match('/^[a-z0-9._]{3,30}$/', $username) || !in_array($role, ['receptionist', 'manager'], true)) {
                    throw new InvalidArgumentException('Username atau role tidak valid.');
                }
                if (strlen($password) < 8 || !preg_match('/[A-Za-z]/', $password) || !preg_match('/[0-9]/', $password)) {
                    throw new InvalidArgumentException('Password minimal 8 karakter dan mengandung huruf serta angka.');
                }
                $pdo->beginTransaction();
                $insert = $pdo->prepare("INSERT INTO users (username, full_name, role, password_hash, must_change_password) VALUES (:username, :name, :role, :hash, 1)");
                $insert->execute(['username' => $username, 'name' => $name, 'role' => $role, 'hash' => password_hash($password, PASSWORD_DEFAULT)]);
                $id = (int) $pdo->lastInsertId();
                audit_log($pdo, 'USER_CREATE', 'user', $id, 'Akun dibuat', null, ['username' => $username, 'role' => $role]);
                $pdo->commit();
                flash('success', 'Akun pengguna dibuat.');
                redirect('admin/users');
            case 'user_toggle':
                $targetId = post_int('user_id', 1);
                if ($targetId === (int) $user['id']) {
                    throw new RuntimeException('Anda tidak dapat menonaktifkan akun sendiri.');
                }
                $pdo->beginTransaction();
                $targetQuery = $pdo->prepare('SELECT * FROM users WHERE id = :id FOR UPDATE');
                $targetQuery->execute(['id' => $targetId]);
                $targetUser = $targetQuery->fetch();
                if (!$targetUser) {
                    throw new RuntimeException('Pengguna tidak ditemukan.');
                }
                $openShift = $pdo->prepare("SELECT COUNT(*) FROM shifts WHERE user_id = :id AND status = 'open'");
                $openShift->execute(['id' => $targetId]);
                if ((int) $openShift->fetchColumn() > 0) {
                    throw new RuntimeException('Pengguna dengan shift terbuka tidak dapat dinonaktifkan.');
                }
                $active = (int) $targetUser['is_active'] === 1 ? 0 : 1;
                $pdo->prepare('UPDATE users SET is_active = :active WHERE id = :id')->execute(['active' => $active, 'id' => $targetId]);
                audit_log($pdo, $active ? 'USER_ACTIVATE' : 'USER_DEACTIVATE', 'user', $targetId, 'Status akun diubah');
                $pdo->commit();
                flash('success', 'Status akun diperbarui.');
                redirect('admin/users');
            case 'user_update':
                $targetId = post_int('user_id', 1);
                $name = post_string('full_name', 100, true);
                $role = (string) ($_POST['role'] ?? '');
                if (!in_array($role, ['receptionist', 'manager'], true)) {
                    throw new InvalidArgumentException('Role pengguna tidak valid.');
                }
                $pdo->beginTransaction();
                $targetQuery = $pdo->prepare('SELECT * FROM users WHERE id = :id FOR UPDATE');
                $targetQuery->execute(['id' => $targetId]);
                $target = $targetQuery->fetch();
                if (!$target || $target['role'] === 'admin') {
                    throw new RuntimeException('Akun ini tidak dapat diubah melalui halaman pengguna.');
                }
                if ($role !== $target['role']) {
                    $openShift = $pdo->prepare("SELECT COUNT(*) FROM shifts WHERE user_id = :id AND status = 'open'");
                    $openShift->execute(['id' => $targetId]);
                    if ((int) $openShift->fetchColumn() > 0) {
                        throw new RuntimeException('Role tidak dapat diubah selama pengguna memiliki shift terbuka.');
                    }
                }
                $pdo->prepare('UPDATE users SET full_name = :name, role = :role WHERE id = :id')
                    ->execute(['name' => $name, 'role' => $role, 'id' => $targetId]);
                audit_log($pdo, 'USER_UPDATE', 'user', $targetId, 'Data pengguna diperbarui', [
                    'full_name' => $target['full_name'], 'role' => $target['role'],
                ], ['full_name' => $name, 'role' => $role]);
                $pdo->commit();
                flash('success', 'Data pengguna diperbarui.');
                redirect('admin/users');
            case 'user_reset_password':
                $targetId = post_int('user_id', 1);
                $temporaryPassword = '';
                do {
                    $temporaryPassword = bin2hex(random_bytes(5));
                } while (!preg_match('/[a-f]/', $temporaryPassword) || !preg_match('/[0-9]/', $temporaryPassword));
                $pdo->beginTransaction();
                $targetQuery = $pdo->prepare('SELECT id, username, role FROM users WHERE id = :id FOR UPDATE');
                $targetQuery->execute(['id' => $targetId]);
                $target = $targetQuery->fetch();
                if (!$target) {
                    throw new RuntimeException('Pengguna tidak ditemukan.');
                }
                $pdo->prepare(
                    'UPDATE users SET password_hash = :hash, must_change_password = 1,
                     failed_login_count = 0, locked_until = NULL WHERE id = :id'
                )->execute(['hash' => password_hash($temporaryPassword, PASSWORD_DEFAULT), 'id' => $targetId]);
                audit_log($pdo, 'USER_RESET_PASSWORD', 'user', $targetId, 'Password sementara dibuat');
                $pdo->commit();
                flash('success', 'Password sementara untuk ' . $target['username'] . ': ' . $temporaryPassword . '. Salin sekarang; tidak akan ditampilkan lagi.');
                redirect('admin/users');
            case 'hotel_profile_update':
                $name = post_string('name', 120, true);
                $address = post_string('address', 255, true);
                $phone = post_string('phone', 30);
                $footer = post_string('invoice_footer', 255);
                $checkinTime = post_string('checkin_time', 5, true);
                $checkoutTime = post_string('checkout_time', 5, true);
                if (!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $checkinTime)
                    || !preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $checkoutTime)) {
                    throw new InvalidArgumentException('Format jam harus HH:MM.');
                }
                $weekendInput = $_POST['weekend_days'] ?? [];
                if (!is_array($weekendInput)) {
                    $weekendInput = [];
                }
                $weekendDays = array_values(array_unique(array_filter(
                    array_map('intval', $weekendInput),
                    static fn(int $day): bool => $day >= 1 && $day <= 7
                )));
                if ($weekendDays === []) {
                    throw new InvalidArgumentException('Pilih minimal satu hari weekend.');
                }
                $cancelRefund = post_int('cancel_refund_percent');
                $noShowRefund = post_int('noshow_refund_percent');
                if ($cancelRefund > 100 || $noShowRefund > 100) {
                    throw new InvalidArgumentException('Persentase refund harus 0 sampai 100.');
                }
                $profileQuery = $pdo->query('SELECT * FROM hotel_profile WHERE id = 1');
                $oldProfile = $profileQuery->fetch();
                if (!$oldProfile) {
                    throw new RuntimeException('Profil hotel belum tersedia; jalankan seed database.');
                }
                $newLogo = null;
                if (isset($_FILES['logo']) && (int) $_FILES['logo']['error'] !== UPLOAD_ERR_NO_FILE) {
                    $file = $_FILES['logo'];
                    if ((int) $file['error'] !== UPLOAD_ERR_OK || (int) $file['size'] > 1048576 || !is_uploaded_file($file['tmp_name'])) {
                        throw new InvalidArgumentException('Logo harus berupa berkas valid maksimal 1 MB.');
                    }
                    $image = getimagesize($file['tmp_name']);
                    if ($image === false) {
                        throw new InvalidArgumentException('Berkas yang dipilih bukan gambar yang valid.');
                    }
                    $mime = $image['mime'] ?? '';
                    $extensions = ['image/png' => 'png', 'image/jpeg' => 'jpg'];
                    if (!isset($extensions[$mime]) || (int) $image[0] < 1 || (int) $image[1] < 1
                        || (int) $image[0] > 3000 || (int) $image[1] > 3000) {
                        throw new InvalidArgumentException('Logo harus berupa gambar PNG/JPG berdimensi maksimal 3000 × 3000.');
                    }
                    $newLogo = bin2hex(random_bytes(16)) . '.' . $extensions[$mime];
                    if (!move_uploaded_file($file['tmp_name'], __DIR__ . '/storage/logo/' . $newLogo)) {
                        throw new RuntimeException('Logo tidak dapat disimpan ke folder storage.');
                    }
                }
                $logoPath = $newLogo ?? $oldProfile['logo_path'];
                try {
                    $pdo->beginTransaction();
                    $update = $pdo->prepare(
                        'UPDATE hotel_profile SET name = :name, address = :address, phone = :phone,
                         invoice_footer = :footer, logo_path = :logo, checkin_time = :checkin,
                         checkout_time = :checkout, weekend_days = :weekend, cancel_refund_percent = :cancel,
                         noshow_refund_percent = :noshow WHERE id = 1'
                    );
                    $update->execute([
                        'name' => $name, 'address' => $address, 'phone' => $phone ?: null,
                        'footer' => $footer ?: null, 'logo' => $logoPath, 'checkin' => $checkinTime . ':00',
                        'checkout' => $checkoutTime . ':00', 'weekend' => implode(',', $weekendDays),
                        'cancel' => $cancelRefund, 'noshow' => $noShowRefund,
                    ]);
                    audit_log($pdo, 'HOTEL_PROFILE_UPDATE', 'hotel_profile', 1, 'Profil dan kebijakan hotel diperbarui', [
                        'name' => $oldProfile['name'], 'address' => $oldProfile['address'], 'phone' => $oldProfile['phone'],
                        'weekend_days' => $oldProfile['weekend_days'], 'cancel_refund_percent' => $oldProfile['cancel_refund_percent'],
                        'noshow_refund_percent' => $oldProfile['noshow_refund_percent'],
                    ], [
                        'name' => $name, 'address' => $address, 'phone' => $phone, 'weekend_days' => implode(',', $weekendDays),
                        'cancel_refund_percent' => $cancelRefund, 'noshow_refund_percent' => $noShowRefund,
                    ]);
                    $pdo->commit();
                } catch (Throwable $exception) {
                    if ($pdo->inTransaction()) {
                        $pdo->rollBack();
                    }
                    if ($newLogo !== null && is_file(__DIR__ . '/storage/logo/' . $newLogo)) {
                        unlink(__DIR__ . '/storage/logo/' . $newLogo);
                    }
                    throw $exception;
                }
                if ($newLogo !== null && !empty($oldProfile['logo_path']) && $oldProfile['logo_path'] !== $newLogo
                    && preg_match('/^[a-f0-9]{32}\.(png|jpg)$/', $oldProfile['logo_path'])) {
                    $oldLogoPath = __DIR__ . '/storage/logo/' . $oldProfile['logo_path'];
                    if (is_file($oldLogoPath)) {
                        unlink($oldLogoPath);
                    }
                }
                flash('success', 'Profil hotel dan kebijakan berhasil diperbarui.');
                redirect('admin/hotel-profile');
            case 'room_type_create':
                $name = post_string('name', 60, true);
                $capacity = post_int('capacity', 1);
                if ($capacity > 10) {
                    throw new InvalidArgumentException('Kapasitas maksimal 10 orang.');
                }
                $pdo->beginTransaction();
                $pdo->prepare('INSERT INTO room_types (name, description, capacity) VALUES (:name, :description, :capacity)')
                    ->execute(['name' => $name, 'description' => post_string('description', 255) ?: null, 'capacity' => $capacity]);
                $id = (int) $pdo->lastInsertId();
                audit_log($pdo, 'ROOM_TYPE_CREATE', 'room_type', $id, 'Tipe kamar dibuat', null, ['name' => $name]);
                $pdo->commit();
                flash('success', 'Tipe kamar ditambahkan.');
                redirect('admin/room-types');
            case 'room_type_toggle':
                $typeId = post_int('room_type_id', 1);
                $pdo->beginTransaction();
                $typeQuery = $pdo->prepare('SELECT * FROM room_types WHERE id = :id FOR UPDATE');
                $typeQuery->execute(['id' => $typeId]);
                $type = $typeQuery->fetch();
                if (!$type) {
                    throw new RuntimeException('Tipe kamar tidak ditemukan.');
                }
                $active = (int) $type['is_active'] === 1 ? 0 : 1;
                if ($active === 0) {
                    $activeRooms = $pdo->prepare('SELECT COUNT(*) FROM rooms WHERE room_type_id = :type AND is_active = 1');
                    $activeRooms->execute(['type' => $typeId]);
                    if ((int) $activeRooms->fetchColumn() > 0) {
                        throw new RuntimeException('Tipe kamar tidak dapat dinonaktifkan selama masih memiliki kamar aktif.');
                    }
                }
                $pdo->prepare('UPDATE room_types SET is_active = :active WHERE id = :id')->execute(['active' => $active, 'id' => $typeId]);
                audit_log($pdo, $active ? 'ROOM_TYPE_UPDATE' : 'ROOM_TYPE_DEACTIVATE', 'room_type', $typeId, 'Status tipe kamar diubah', ['is_active' => $type['is_active']], ['is_active' => $active]);
                $pdo->commit();
                flash('success', $active ? 'Tipe kamar diaktifkan.' : 'Tipe kamar dinonaktifkan.');
                redirect('admin/room-types');
            case 'room_create':
                $number = strtoupper(post_string('room_number', 10, true));
                if (!preg_match('/^[A-Z0-9]{1,10}$/', $number)) {
                    throw new InvalidArgumentException('Nomor kamar hanya boleh berupa huruf dan angka.');
                }
                $pdo->beginTransaction();
                $pdo->prepare('INSERT INTO rooms (room_number, room_type_id, floor) VALUES (:number, :type, :floor)')
                    ->execute(['number' => $number, 'type' => post_int('room_type_id', 1), 'floor' => post_int('floor', 1)]);
                $id = (int) $pdo->lastInsertId();
                audit_log($pdo, 'ROOM_CREATE', 'room', $id, 'Kamar dibuat', null, ['room_number' => $number]);
                $pdo->commit();
                flash('success', 'Kamar ditambahkan.');
                redirect('admin/rooms');
            case 'room_toggle':
                $roomId = post_int('room_id', 1);
                $pdo->beginTransaction();
                $roomQuery = $pdo->prepare('SELECT * FROM rooms WHERE id = :id FOR UPDATE');
                $roomQuery->execute(['id' => $roomId]);
                $room = $roomQuery->fetch();
                if (!$room || $room['status'] === 'occupied') {
                    throw new RuntimeException('Kamar sedang ditempati atau tidak dapat diubah.');
                }
                $active = (int) $room['is_active'] === 1 ? 0 : 1;
                $pdo->prepare('UPDATE rooms SET is_active = :active WHERE id = :id')->execute(['active' => $active, 'id' => $roomId]);
                audit_log($pdo, $active ? 'ROOM_ACTIVATE' : 'ROOM_DEACTIVATE', 'room', $roomId, 'Status kamar diubah', ['is_active' => $room['is_active']], ['is_active' => $active]);
                $pdo->commit();
                flash('success', $active ? 'Kamar diaktifkan.' : 'Kamar dinonaktifkan.');
                redirect('admin/rooms');
            case 'room_ooo':
                $roomId = post_int('room_id', 1);
                $reason = post_string('reason', 255, true);
                $pdo->beginTransaction();
                $roomQuery = $pdo->prepare('SELECT status, is_active FROM rooms WHERE id = :id FOR UPDATE');
                $roomQuery->execute(['id' => $roomId]);
                $room = $roomQuery->fetch();
                if (!$room || (int) $room['is_active'] !== 1 || !in_array($room['status'], ['available', 'dirty'], true)) {
                    throw new RuntimeException('Hanya kamar aktif yang tersedia atau kotor dapat ditandai perbaikan.');
                }
                $pdo->prepare("UPDATE rooms SET status = 'out_of_order', out_of_order_reason = :reason WHERE id = :id")
                    ->execute(['reason' => $reason, 'id' => $roomId]);
                audit_log($pdo, 'ROOM_OUT_OF_ORDER', 'room', $roomId, $reason, ['status' => $room['status']], ['status' => 'out_of_order']);
                $pdo->commit();
                flash('success', 'Kamar ditandai dalam perbaikan.');
                redirect('admin/rooms');
            case 'room_restore':
                $roomId = post_int('room_id', 1);
                $pdo->beginTransaction();
                $roomQuery = $pdo->prepare("SELECT status FROM rooms WHERE id = :id FOR UPDATE");
                $roomQuery->execute(['id' => $roomId]);
                if ($roomQuery->fetchColumn() !== 'out_of_order') {
                    throw new RuntimeException('Hanya kamar yang dalam perbaikan dapat dipulihkan.');
                }
                $pdo->prepare("UPDATE rooms SET status = 'dirty', out_of_order_reason = NULL WHERE id = :id")->execute(['id' => $roomId]);
                audit_log($pdo, 'ROOM_RESTORE', 'room', $roomId, 'Kamar dipulihkan dan perlu dibersihkan', ['status' => 'out_of_order'], ['status' => 'dirty']);
                $pdo->commit();
                flash('success', 'Kamar dipulihkan ke status kotor.');
                redirect('admin/rooms');
            case 'service_create':
            case 'service_update':
                $serviceId = $action === 'service_update' ? post_int('service_id', 1) : null;
                $name = post_string('name', 100, true);
                $category = (string) ($_POST['category'] ?? '');
                $price = post_int('price');
                $openPrice = isset($_POST['is_open_price']) ? 1 : 0;
                $inventoryId = post_optional_int('inventory_item_id') ?: null;
                if (!in_array($category, ['laundry', 'minibar', 'fine', 'other'], true)
                    || ($openPrice && !in_array($category, ['fine', 'other'], true))
                    || ($category === 'minibar' && $inventoryId === null)) {
                    throw new InvalidArgumentException('Kategori, harga terbuka, atau tautan item minibar tidak valid.');
                }
                if ($category === 'minibar') {
                    $itemCheck = $pdo->prepare("SELECT id FROM inventory_items WHERE id = :id AND kind = 'minibar' AND is_active = 1");
                    $itemCheck->execute(['id' => $inventoryId]);
                    if ($itemCheck->fetchColumn() === false) {
                        throw new InvalidArgumentException('Pilih item persediaan minibar yang aktif.');
                    }
                }
                $pdo->beginTransaction();
                if ($serviceId === null) {
                    $pdo->prepare(
                        'INSERT INTO services (name, category, price, is_open_price, inventory_item_id)
                         VALUES (:name, :category, :price, :open_price, :item)'
                    )->execute(['name' => $name, 'category' => $category, 'price' => $price, 'open_price' => $openPrice, 'item' => $inventoryId]);
                    $serviceId = (int) $pdo->lastInsertId();
                    audit_log($pdo, 'SERVICE_CREATE', 'service', $serviceId, 'Layanan dibuat', null, [
                        'name' => $name, 'category' => $category, 'price' => $price,
                    ]);
                } else {
                    $oldQuery = $pdo->prepare('SELECT * FROM services WHERE id = :id FOR UPDATE');
                    $oldQuery->execute(['id' => $serviceId]);
                    $oldService = $oldQuery->fetch();
                    if (!$oldService) {
                        throw new RuntimeException('Layanan tidak ditemukan.');
                    }
                    $pdo->prepare(
                        'UPDATE services SET name = :name, category = :category, price = :price,
                         is_open_price = :open_price, inventory_item_id = :item WHERE id = :id'
                    )->execute([
                        'name' => $name, 'category' => $category, 'price' => $price,
                        'open_price' => $openPrice, 'item' => $inventoryId, 'id' => $serviceId,
                    ]);
                    audit_log($pdo, 'SERVICE_UPDATE', 'service', $serviceId, 'Layanan diperbarui', $oldService, [
                        'name' => $name, 'category' => $category, 'price' => $price,
                        'is_open_price' => $openPrice, 'inventory_item_id' => $inventoryId,
                    ]);
                }
                $pdo->commit();
                flash('success', 'Data layanan berhasil disimpan.');
                redirect('admin/services');
            case 'service_toggle':
                $serviceId = post_int('service_id', 1);
                $pdo->beginTransaction();
                $query = $pdo->prepare('SELECT * FROM services WHERE id = :id FOR UPDATE');
                $query->execute(['id' => $serviceId]);
                $service = $query->fetch();
                if (!$service) {
                    throw new RuntimeException('Layanan tidak ditemukan.');
                }
                $active = (int) $service['is_active'] === 1 ? 0 : 1;
                $pdo->prepare('UPDATE services SET is_active = :active WHERE id = :id')->execute(['active' => $active, 'id' => $serviceId]);
                audit_log($pdo, $active ? 'SERVICE_UPDATE' : 'SERVICE_DEACTIVATE', 'service', $serviceId, 'Status layanan diubah', ['is_active' => $service['is_active']], ['is_active' => $active]);
                $pdo->commit();
                flash('success', $active ? 'Layanan diaktifkan.' : 'Layanan dinonaktifkan.');
                redirect('admin/services');
            case 'inventory_item_create':
            case 'inventory_item_update':
                $itemId = $action === 'inventory_item_update' ? post_int('item_id', 1) : null;
                $name = post_string('name', 80, true);
                $kind = (string) ($_POST['kind'] ?? '');
                $unit = post_string('unit', 20, true);
                $minimum = post_int('min_stock');
                if (!in_array($kind, ['minibar', 'amenity'], true)) {
                    throw new InvalidArgumentException('Jenis item persediaan tidak valid.');
                }
                $pdo->beginTransaction();
                if ($itemId === null) {
                    $pdo->prepare('INSERT INTO inventory_items (name, kind, unit, min_stock) VALUES (:name, :kind, :unit, :minimum)')
                        ->execute(['name' => $name, 'kind' => $kind, 'unit' => $unit, 'minimum' => $minimum]);
                    $itemId = (int) $pdo->lastInsertId();
                    audit_log($pdo, 'INVENTORY_ITEM_CREATE', 'inventory_item', $itemId, 'Item persediaan dibuat', null, [
                        'name' => $name, 'kind' => $kind, 'unit' => $unit, 'min_stock' => $minimum,
                    ]);
                } else {
                    $oldQuery = $pdo->prepare('SELECT * FROM inventory_items WHERE id = :id FOR UPDATE');
                    $oldQuery->execute(['id' => $itemId]);
                    $oldItem = $oldQuery->fetch();
                    if (!$oldItem) {
                        throw new RuntimeException('Item persediaan tidak ditemukan.');
                    }
                    if ($kind !== $oldItem['kind'] && ($oldItem['kind'] === 'amenity' || $kind === 'amenity')) {
                        $usage = $pdo->prepare('SELECT COUNT(*) FROM amenity_standards WHERE item_id = :id');
                        $usage->execute(['id' => $itemId]);
                        $serviceUsage = $pdo->prepare('SELECT COUNT(*) FROM services WHERE inventory_item_id = :id AND category = "minibar"');
                        $serviceUsage->execute(['id' => $itemId]);
                        if ((int) $usage->fetchColumn() > 0 || (int) $serviceUsage->fetchColumn() > 0) {
                            throw new RuntimeException('Jenis item tidak dapat diubah karena item sudah digunakan sebagai standar amenities.');
                        }
                    }
                    $pdo->prepare('UPDATE inventory_items SET name = :name, kind = :kind, unit = :unit, min_stock = :minimum WHERE id = :id')
                        ->execute(['name' => $name, 'kind' => $kind, 'unit' => $unit, 'minimum' => $minimum, 'id' => $itemId]);
                    audit_log($pdo, 'INVENTORY_ITEM_UPDATE', 'inventory_item', $itemId, 'Item persediaan diperbarui', $oldItem, [
                        'name' => $name, 'kind' => $kind, 'unit' => $unit, 'min_stock' => $minimum,
                    ]);
                }
                $pdo->commit();
                flash('success', 'Item persediaan berhasil disimpan.');
                redirect('admin/inventory-items');
            case 'inventory_item_toggle':
                $itemId = post_int('item_id', 1);
                $pdo->beginTransaction();
                $query = $pdo->prepare('SELECT * FROM inventory_items WHERE id = :id FOR UPDATE');
                $query->execute(['id' => $itemId]);
                $item = $query->fetch();
                if (!$item) {
                    throw new RuntimeException('Item persediaan tidak ditemukan.');
                }
                $active = (int) $item['is_active'] === 1 ? 0 : 1;
                $pdo->prepare('UPDATE inventory_items SET is_active = :active WHERE id = :id')->execute(['active' => $active, 'id' => $itemId]);
                audit_log($pdo, 'INVENTORY_ITEM_UPDATE', 'inventory_item', $itemId, 'Status item persediaan diubah', ['is_active' => $item['is_active']], ['is_active' => $active]);
                $pdo->commit();
                flash('success', $active ? 'Item diaktifkan.' : 'Item dinonaktifkan.');
                redirect('admin/inventory-items');
            case 'rate_update':
                $typeId = post_int('room_type_id', 1);
                $base = post_int('base_rate', 1000);
                $weekend = trim((string) ($_POST['weekend_rate'] ?? ''));
                $pdo->beginTransaction();
                $oldQuery = $pdo->prepare('SELECT base_rate FROM room_types WHERE id = :id FOR UPDATE');
                $oldQuery->execute(['id' => $typeId]);
                $oldBase = $oldQuery->fetchColumn();
                if ($oldBase === false) {
                    throw new RuntimeException('Tipe kamar tidak ditemukan.');
                }
                $pdo->prepare('UPDATE room_types SET base_rate = :rate WHERE id = :id')->execute(['rate' => $base, 'id' => $typeId]);
                $oldWeekendQuery = $pdo->prepare("SELECT id, rate FROM rate_rules WHERE room_type_id = :type AND rule_type = 'weekend' AND is_active = 1 LIMIT 1 FOR UPDATE");
                $oldWeekendQuery->execute(['type' => $typeId]);
                $oldWeekend = $oldWeekendQuery->fetch();
                if ($weekend === '') {
                    if ($oldWeekend) {
                        $pdo->prepare('UPDATE rate_rules SET is_active = 0 WHERE id = :id')->execute(['id' => $oldWeekend['id']]);
                    }
                } elseif (!ctype_digit($weekend) || (int) $weekend < 1000) {
                    throw new InvalidArgumentException('Tarif weekend minimal Rp 1.000 atau kosong.');
                } elseif ($oldWeekend) {
                    $pdo->prepare('UPDATE rate_rules SET rate = :rate WHERE id = :id')->execute(['rate' => (int) $weekend, 'id' => $oldWeekend['id']]);
                } else {
                    $pdo->prepare("INSERT INTO rate_rules (room_type_id, rule_type, name, rate) VALUES (:type, 'weekend', 'Tarif akhir pekan', :rate)")
                        ->execute(['type' => $typeId, 'rate' => (int) $weekend]);
                }
                audit_log($pdo, 'RATE_BASE_UPDATE', 'room_type', $typeId, 'Tarif kamar diperbarui', ['base_rate' => $oldBase, 'weekend_rate' => $oldWeekend['rate'] ?? null], ['base_rate' => $base, 'weekend_rate' => $weekend !== '' ? (int) $weekend : null]);
                $pdo->commit();
                flash('success', 'Tarif diperbarui.');
                redirect('manager/rates');
            case 'season_create':
            case 'season_update':
                $seasonId = $action === 'season_update' ? post_int('season_id', 1) : null;
                $typeId = post_int('room_type_id', 1);
                $seasonName = post_string('name', 80, true);
                $startDate = post_string('start_date', 10, true);
                $endDate = post_string('end_date', 10, true);
                $start = DateTimeImmutable::createFromFormat('!Y-m-d', $startDate);
                $end = DateTimeImmutable::createFromFormat('!Y-m-d', $endDate);
                if (!$start || !$end || $start->format('Y-m-d') !== $startDate || $end->format('Y-m-d') !== $endDate || $end < $start) {
                    throw new InvalidArgumentException('Rentang tanggal musim tidak valid.');
                }
                $seasonRate = post_int('rate', 1000);
                $pdo->beginTransaction();
                $roomType = $pdo->prepare('SELECT id FROM room_types WHERE id = :id AND is_active = 1 FOR UPDATE');
                $roomType->execute(['id' => $typeId]);
                if ($roomType->fetchColumn() === false) {
                    throw new RuntimeException('Tipe kamar tidak aktif.');
                }
                $overlapSql = "SELECT id FROM rate_rules WHERE room_type_id = :type AND rule_type = 'high_season'
                               AND is_active = 1 AND start_date <= :new_end AND end_date >= :new_start";
                $overlapParams = ['type' => $typeId, 'new_end' => $endDate, 'new_start' => $startDate];
                if ($seasonId !== null) {
                    $overlapSql .= ' AND id <> :excluded';
                    $overlapParams['excluded'] = $seasonId;
                }
                $overlap = $pdo->prepare($overlapSql . ' LIMIT 1 FOR UPDATE');
                $overlap->execute($overlapParams);
                if ($overlap->fetchColumn() !== false) {
                    throw new RuntimeException('Rentang high season tidak boleh tumpang tindih untuk tipe kamar yang sama.');
                }
                if ($seasonId === null) {
                    $pdo->prepare(
                        "INSERT INTO rate_rules (room_type_id, rule_type, name, start_date, end_date, rate)
                         VALUES (:type, 'high_season', :name, :start, :end, :rate)"
                    )->execute(['type' => $typeId, 'name' => $seasonName, 'start' => $startDate, 'end' => $endDate, 'rate' => $seasonRate]);
                    $seasonId = (int) $pdo->lastInsertId();
                    audit_log($pdo, 'RATE_RULE_CREATE', 'rate_rule', $seasonId, 'Tarif high season dibuat', null, [
                        'room_type_id' => $typeId, 'name' => $seasonName, 'start_date' => $startDate,
                        'end_date' => $endDate, 'rate' => $seasonRate,
                    ]);
                } else {
                    $oldQuery = $pdo->prepare("SELECT * FROM rate_rules WHERE id = :id AND rule_type = 'high_season' AND is_active = 1 FOR UPDATE");
                    $oldQuery->execute(['id' => $seasonId]);
                    $oldSeason = $oldQuery->fetch();
                    if (!$oldSeason) {
                        throw new RuntimeException('Aturan high season tidak ditemukan.');
                    }
                    $pdo->prepare(
                        'UPDATE rate_rules SET room_type_id = :type, name = :name, start_date = :start,
                         end_date = :end, rate = :rate WHERE id = :id'
                    )->execute(['type' => $typeId, 'name' => $seasonName, 'start' => $startDate, 'end' => $endDate, 'rate' => $seasonRate, 'id' => $seasonId]);
                    audit_log($pdo, 'RATE_RULE_UPDATE', 'rate_rule', $seasonId, 'Tarif high season diperbarui', $oldSeason, [
                        'room_type_id' => $typeId, 'name' => $seasonName, 'start_date' => $startDate,
                        'end_date' => $endDate, 'rate' => $seasonRate,
                    ]);
                }
                $pdo->commit();
                flash('success', 'Aturan high season disimpan.');
                redirect('manager/rates/seasons');
            case 'season_deactivate':
                $seasonId = post_int('season_id', 1);
                $pdo->beginTransaction();
                $seasonQuery = $pdo->prepare("SELECT * FROM rate_rules WHERE id = :id AND rule_type = 'high_season' AND is_active = 1 FOR UPDATE");
                $seasonQuery->execute(['id' => $seasonId]);
                $season = $seasonQuery->fetch();
                if (!$season) {
                    throw new RuntimeException('Aturan high season tidak ditemukan atau sudah nonaktif.');
                }
                $pdo->prepare('UPDATE rate_rules SET is_active = 0 WHERE id = :id')->execute(['id' => $seasonId]);
                audit_log($pdo, 'RATE_RULE_DEACTIVATE', 'rate_rule', $seasonId, 'Tarif high season dinonaktifkan', $season, null);
                $pdo->commit();
                flash('success', 'Aturan high season dinonaktifkan.');
                redirect('manager/rates/seasons');
            case 'stock_restock':
            case 'stock_transfer':
            case 'stock_adjust':
                $itemId = post_int('item_id', 1);
                $roomId = post_optional_int('room_id');
                $note = post_string('note', 255, $action !== 'stock_transfer');
                $delta = $action === 'stock_adjust'
                    ? filter_var($_POST['delta'] ?? null, FILTER_VALIDATE_INT)
                    : post_int('quantity', 1);
                if ($delta === false) {
                    throw new InvalidArgumentException('Jumlah perubahan stok harus berupa bilangan bulat.');
                }
                if ($delta === 0) {
                    throw new InvalidArgumentException('Jumlah perubahan stok tidak boleh nol.');
                }
                $pdo->beginTransaction();
                $itemQuery = $pdo->prepare('SELECT * FROM inventory_items WHERE id = :id AND is_active = 1 FOR UPDATE');
                $itemQuery->execute(['id' => $itemId]);
                $item = $itemQuery->fetch();
                if (!$item) {
                    throw new RuntimeException('Item persediaan tidak aktif atau tidak ditemukan.');
                }
                if ($action === 'stock_restock') {
                    $oldStock = (int) $item['central_stock'];
                    $pdo->prepare('UPDATE inventory_items SET central_stock = central_stock + :qty WHERE id = :id')
                        ->execute(['qty' => $delta, 'id' => $itemId]);
                    $movementType = 'restock_central';
                    $centralDelta = $delta;
                    $roomDelta = 0;
                    $auditAction = 'STOCK_RESTOCK';
                    $description = 'Stok pusat ditambah';
                    $newStock = $oldStock + $delta;
                } elseif ($action === 'stock_transfer') {
                    if ($item['kind'] !== 'minibar' || $roomId < 1) {
                        throw new InvalidArgumentException('Transfer hanya untuk item minibar dan kamar yang valid.');
                    }
                    $roomQuery = $pdo->prepare('SELECT id FROM rooms WHERE id = :id AND is_active = 1 FOR UPDATE');
                    $roomQuery->execute(['id' => $roomId]);
                    if ($roomQuery->fetchColumn() === false) {
                        throw new RuntimeException('Kamar tidak aktif atau tidak ditemukan.');
                    }
                    $oldStock = (int) $item['central_stock'];
                    if ($oldStock < $delta) {
                        throw new RuntimeException('Stok pusat tidak mencukupi untuk transfer.');
                    }
                    $pdo->prepare('UPDATE inventory_items SET central_stock = central_stock - :qty WHERE id = :id')
                        ->execute(['qty' => $delta, 'id' => $itemId]);
                    $pdo->prepare(
                        'INSERT INTO room_minibar_stock (room_id, item_id, qty)
                         VALUES (:room, :item, :qty)
                         ON DUPLICATE KEY UPDATE qty = qty + VALUES(qty)'
                    )->execute(['room' => $roomId, 'item' => $itemId, 'qty' => $delta]);
                    $movementType = 'transfer_to_room';
                    $centralDelta = -$delta;
                    $roomDelta = $delta;
                    $auditAction = 'STOCK_TRANSFER';
                    $description = 'Stok minibar ditransfer ke kamar';
                    $newStock = $oldStock - $delta;
                } else {
                    if (!in_array((string) ($_POST['location'] ?? ''), ['central', 'room'], true)) {
                        throw new InvalidArgumentException('Lokasi penyesuaian stok tidak valid.');
                    }
                    $location = (string) $_POST['location'];
                    if ($location === 'central') {
                        $oldStock = (int) $item['central_stock'];
                        if ($oldStock + $delta < 0) {
                            throw new RuntimeException('Penyesuaian tidak boleh membuat stok pusat negatif.');
                        }
                        $pdo->prepare('UPDATE inventory_items SET central_stock = central_stock + :delta WHERE id = :id')
                            ->execute(['delta' => $delta, 'id' => $itemId]);
                        $movementType = 'adjustment_central';
                        $centralDelta = $delta;
                        $roomDelta = 0;
                        $newStock = $oldStock + $delta;
                    } else {
                        if ($item['kind'] !== 'minibar' || $roomId < 1) {
                            throw new InvalidArgumentException('Penyesuaian stok kamar hanya untuk item minibar.');
                        }
                        $roomQuery = $pdo->prepare('SELECT id FROM rooms WHERE id = :id AND is_active = 1 FOR UPDATE');
                        $roomQuery->execute(['id' => $roomId]);
                        if ($roomQuery->fetchColumn() === false) {
                            throw new RuntimeException('Kamar tidak aktif atau tidak ditemukan.');
                        }
                        $stockQuery = $pdo->prepare('SELECT qty FROM room_minibar_stock WHERE room_id = :room AND item_id = :item FOR UPDATE');
                        $stockQuery->execute(['room' => $roomId, 'item' => $itemId]);
                        $oldStock = $stockQuery->fetchColumn();
                        if ($oldStock === false) {
                            $oldStock = 0;
                            $pdo->prepare('INSERT INTO room_minibar_stock (room_id, item_id, qty) VALUES (:room, :item, 0)')
                                ->execute(['room' => $roomId, 'item' => $itemId]);
                        } else {
                            $oldStock = (int) $oldStock;
                        }
                        $pdo->prepare('UPDATE room_minibar_stock SET qty = qty + :delta WHERE room_id = :room AND item_id = :item')
                            ->execute(['delta' => $delta, 'room' => $roomId, 'item' => $itemId]);
                        $movementType = 'adjustment_room';
                        $centralDelta = 0;
                        $roomDelta = $delta;
                        $newStock = $oldStock + $delta;
                    }
                    $auditAction = 'STOCK_ADJUST';
                    $description = 'Stok disesuaikan: ' . $note;
                }
                $pdo->prepare(
                    'INSERT INTO stock_movements (item_id, room_id, movement_type, central_delta, room_delta, note, created_by)
                     VALUES (:item, :room, :type, :central, :room_delta, :note, :user)'
                )->execute([
                    'item' => $itemId,
                    'room' => $action === 'stock_restock' || ($action === 'stock_adjust' && ($_POST['location'] ?? '') === 'central') ? null : $roomId,
                    'type' => $movementType,
                    'central' => $centralDelta,
                    'room_delta' => $roomDelta,
                    'note' => $note !== '' ? $note : $description,
                    'user' => $user['id'],
                ]);
                audit_log($pdo, $auditAction, 'inventory_item', $itemId, $description, ['stock' => $oldStock], ['stock' => $newStock, 'room_id' => $roomId]);
                $pdo->commit();
                flash('success', 'Perubahan stok berhasil dicatat.');
                redirect('manager/inventory');
            case 'amenity_standard_save':
            case 'amenity_standard_remove':
                $typeId = post_int('room_type_id', 1);
                $itemId = post_int('item_id', 1);
                $pdo->beginTransaction();
                $typeQuery = $pdo->prepare('SELECT name FROM room_types WHERE id = :id AND is_active = 1 FOR UPDATE');
                $typeQuery->execute(['id' => $typeId]);
                $typeName = $typeQuery->fetchColumn();
                $itemQuery = $pdo->prepare("SELECT name, kind FROM inventory_items WHERE id = :id AND is_active = 1 FOR UPDATE");
                $itemQuery->execute(['id' => $itemId]);
                $item = $itemQuery->fetch();
                if ($typeName === false || !$item || $item['kind'] !== 'amenity') {
                    throw new RuntimeException('Pilih tipe kamar dan item amenities yang aktif.');
                }
                $oldQuery = $pdo->prepare('SELECT qty_per_checkout FROM amenity_standards WHERE room_type_id = :type AND item_id = :item FOR UPDATE');
                $oldQuery->execute(['type' => $typeId, 'item' => $itemId]);
                $oldQty = $oldQuery->fetchColumn();
                if ($action === 'amenity_standard_remove') {
                    if ($oldQty === false) {
                        throw new RuntimeException('Standar amenities tidak ditemukan.');
                    }
                    $pdo->prepare('DELETE FROM amenity_standards WHERE room_type_id = :type AND item_id = :item')
                        ->execute(['type' => $typeId, 'item' => $itemId]);
                    $newQty = null;
                } else {
                    $newQty = post_int('qty_per_checkout', 1);
                    $pdo->prepare(
                        'INSERT INTO amenity_standards (room_type_id, item_id, qty_per_checkout)
                         VALUES (:type, :item, :qty)
                         ON DUPLICATE KEY UPDATE qty_per_checkout = VALUES(qty_per_checkout)'
                    )->execute(['type' => $typeId, 'item' => $itemId, 'qty' => $newQty]);
                }
                audit_log($pdo, 'AMENITY_STANDARD_UPDATE', 'amenity_standard', $typeId . '-' . $itemId, 'Standar amenities diperbarui', [
                    'qty_per_checkout' => $oldQty === false ? null : (int) $oldQty,
                ], ['qty_per_checkout' => $newQty]);
                $pdo->commit();
                flash('success', 'Standar amenities diperbarui.');
                redirect('manager/inventory/standards');
            default:
                throw new RuntimeException('Aksi tidak dikenali.');
        }
    } catch (Throwable $exception) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('SIMHOTEL request error: ' . $exception->getMessage());
        if ($exception instanceof PDOException) {
            $errorMessage = $exception->getCode() === '23000'
                ? 'Data yang sama sudah terdaftar atau tidak memenuhi relasi data.'
                : 'Penyimpanan gagal. Periksa konfigurasi database dan coba kembali.';
        } else {
            $errorMessage = $exception->getMessage();
        }
    }
}

require __DIR__ . '/app/pages/application.php';
