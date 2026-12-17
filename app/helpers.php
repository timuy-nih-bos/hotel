<?php
declare(strict_types=1);

function e(mixed $value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function rupiah(int|string $amount): string
{
    return 'Rp ' . number_format((int) $amount, 0, ',', '.');
}

function tanggal_id(?string $value, bool $withTime = true): string
{
    if ($value === null || $value === '') {
        return '-';
    }
    $timestamp = strtotime($value);
    if ($timestamp === false) {
        return '-';
    }
    $months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    $result = date('j', $timestamp) . ' ' . $months[(int) date('n', $timestamp) - 1] . ' ' . date('Y', $timestamp);
    return $withTime ? $result . ' ' . date('H:i', $timestamp) : $result;
}

function hari_tanggal_id(?string $value = null): string
{
    $value ??= date('Y-m-d');
    $timestamp = strtotime($value);
    if ($timestamp === false) {
        return '-';
    }
    $days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    return $days[(int) date('w', $timestamp)] . ', ' . tanggal_id(date('Y-m-d', $timestamp), false);
}

function redirect(string $page, array $query = []): never
{
    $params = ['page' => $page] + $query;
    header('Location: index.php?' . http_build_query($params));
    exit;
}

function csrf_token(): string
{
    if (empty($_SESSION['_csrf'])) {
        $_SESSION['_csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['_csrf'];
}

function csrf_field(): string
{
    return '<input type="hidden" name="_csrf" value="' . e(csrf_token()) . '">';
}

function form_once_field(string $action): string
{
    $tokens = $_SESSION['_once_tokens'] ?? [];
    foreach ($tokens as $token => $stored) {
        if (time() - (int) $stored['created'] > 3600) {
            unset($tokens[$token]);
        }
    }
    while (count($tokens) >= 100) {
        array_shift($tokens);
    }
    $token = bin2hex(random_bytes(24));
    $tokens[$token] = ['action' => $action, 'created' => time()];
    $_SESSION['_once_tokens'] = $tokens;
    return '<input type="hidden" name="_once" value="' . e($token) . '">';
}

function consume_form_once(string $action): void
{
    $token = (string) ($_POST['_once'] ?? '');
    $stored = $_SESSION['_once_tokens'][$token] ?? null;
    if (!is_array($stored) || $stored['action'] !== $action || time() - (int) $stored['created'] > 3600) {
        throw new RuntimeException('Formulir ini sudah digunakan atau kedaluwarsa. Muat ulang halaman.');
    }
    unset($_SESSION['_once_tokens'][$token]);
}

function verify_csrf(): void
{
    $sent = $_POST['_csrf'] ?? '';
    if (!is_string($sent) || !hash_equals(csrf_token(), $sent)) {
        http_response_code(419);
        throw new RuntimeException('Sesi formulir tidak valid. Muat ulang halaman dan coba kembali.');
    }
}

function flash(string $type, string $message): void
{
    $_SESSION['_flash'][] = ['type' => $type, 'message' => $message];
}

function pull_flashes(): array
{
    $messages = $_SESSION['_flash'] ?? [];
    unset($_SESSION['_flash']);
    return $messages;
}

function post_string(string $key, int $maxLength = 255, bool $required = false): string
{
    $value = trim((string) ($_POST[$key] ?? ''));
    if ($required && $value === '') {
        throw new InvalidArgumentException('Kolom wajib diisi.');
    }
    if (mb_strlen($value) > $maxLength) {
        throw new InvalidArgumentException('Nilai terlalu panjang.');
    }
    return $value;
}

function post_int(string $key, int $minimum = 0): int
{
    $value = filter_var($_POST[$key] ?? null, FILTER_VALIDATE_INT);
    if ($value === false || $value < $minimum) {
        throw new InvalidArgumentException('Nilai angka tidak valid.');
    }
    return $value;
}

function post_optional_int(string $key, int $default = 0, int $minimum = 0): int
{
    $value = trim((string) ($_POST[$key] ?? ''));
    if ($value === '') {
        return $default;
    }
    $parsed = filter_var($value, FILTER_VALIDATE_INT);
    if ($parsed === false || $parsed < $minimum) {
        throw new InvalidArgumentException('Nilai angka tidak valid.');
    }
    return $parsed;
}

function page_title(string $page): string
{
    $titles = [
        'dashboard' => 'Dashboard',
        'front/rooms' => 'Papan Status Kamar',
        'front/reservations' => 'Reservasi',
        'front/reservations/new' => 'Reservasi Baru',
        'front/shift' => 'Shift & Kas',
        'admin/users' => 'Manajemen Pengguna',
        'admin/hotel-profile' => 'Profil Hotel & Kebijakan',
        'admin/room-types' => 'Tipe Kamar',
        'admin/rooms' => 'Data Kamar',
        'admin/services' => 'Layanan & Produk',
        'admin/inventory-items' => 'Item Persediaan',
        'manager/rates' => 'Tarif Kamar',
        'manager/rates/seasons' => 'Tarif Musiman',
        'manager/inventory' => 'Stok Persediaan',
        'manager/inventory/restock' => 'Pergerakan Stok',
        'manager/inventory/standards' => 'Standar Amenities',
        'manager/inventory/usage' => 'Pemakaian Persediaan',
        'manager/audit-log' => 'Audit Log',
        '403' => 'Akses Ditolak',
        '404' => 'Halaman Tidak Ditemukan',
        'change-password' => 'Ganti Password',
    ];
    return $titles[$page] ?? 'SIMHOTEL';
}
