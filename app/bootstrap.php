<?php
declare(strict_types=1);

$config = require __DIR__ . '/../config/config.php';
date_default_timezone_set($config['timezone']);

if (session_status() !== PHP_SESSION_ACTIVE) {
    ini_set('session.use_strict_mode', '1');
    ini_set('session.cookie_httponly', '1');
    ini_set('session.cookie_samesite', 'Lax');
    session_set_cookie_params([
        'httponly' => true,
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'samesite' => 'Lax',
        'path' => '/',
    ]);
    session_start();
}

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/audit.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/services/NumberService.php';
require_once __DIR__ . '/services/RateService.php';
require_once __DIR__ . '/services/ReservationService.php';
require_once __DIR__ . '/services/FolioService.php';
require_once __DIR__ . '/services/PaymentService.php';
require_once __DIR__ . '/services/ShiftService.php';

try {
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $config['db']['host'],
        $config['db']['port'],
        $config['db']['name']
    );
    $pdo = new PDO($dsn, $config['db']['user'], $config['db']['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $pdo->exec("SET time_zone = '+07:00'");
} catch (PDOException $exception) {
    error_log('SIMHOTEL database connection failed: ' . $exception->getMessage());
    http_response_code(503);
    if (PHP_SAPI === 'cli') {
        throw $exception;
    }
    echo '<!doctype html><html lang="id"><meta charset="utf-8"><title>Sistem belum siap</title>'
        . '<body><h1>Sistem belum siap</h1><p>Koneksi database gagal. Periksa '
        . '<code>config/config.php</code>, lalu impor <code>database/schema.sql</code>.</p></body></html>';
    exit;
}

if (!isset($_SESSION['_last_activity'])) {
    $_SESSION['_last_activity'] = time();
} elseif (time() - (int) $_SESSION['_last_activity'] > 3600) {
    $_SESSION = [];
    session_regenerate_id(true);
    $_SESSION['_last_activity'] = time();
} else {
    $_SESSION['_last_activity'] = time();
}
