<?php
declare(strict_types=1);
$user = current_user();
$title = page_title($page);
$openShift = null;
if ($user !== null && $user['role'] === 'receptionist') {
    $shiftQuery = $pdo->prepare("SELECT id FROM shifts WHERE user_id = :user AND status = 'open' LIMIT 1");
    $shiftQuery->execute(['user' => $user['id']]);
    $openShift = $shiftQuery->fetchColumn();
}
?>
<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title><?= e($title) ?> | SIMHOTEL</title>
    <link rel="stylesheet" href="assets/css/app.css">
    <script defer src="assets/js/app.js"></script>
</head>
<body class="<?= $user !== null ? 'app-body role-' . e($user['role']) : 'login-body' ?>">
<div class="shell">
<?php if ($user !== null): ?>
    <aside class="sidebar">
        <a class="brand" href="index.php?page=dashboard"><span class="brand-mark">S</span><span>SIMHOTEL<small>OPERASIONAL HOTEL</small></span></a>
        <div class="nav-caption">MENU UTAMA</div>
        <nav>
            <a href="index.php?page=dashboard" class="<?= $page === 'dashboard' ? 'active' : '' ?>">Dashboard</a>
            <a href="index.php?page=front/rooms" class="<?= $page === 'front/rooms' ? 'active' : '' ?>">Status kamar</a>
            <?php if ($user['role'] === 'receptionist'): ?>
                <a href="index.php?page=front/reservations">Reservasi & tamu</a>
                <a href="index.php?page=front/shift">Shift & kas</a>
            <?php elseif ($user['role'] === 'admin'): ?>
                <div class="nav-caption">ADMINISTRASI</div>
                <a href="index.php?page=admin/users">Pengguna</a>
                <a href="index.php?page=admin/hotel-profile">Profil hotel</a>
                <a href="index.php?page=admin/room-types">Tipe kamar</a>
                <a href="index.php?page=admin/rooms">Data kamar</a>
                <a href="index.php?page=admin/services">Layanan & produk</a>
                <a href="index.php?page=admin/inventory-items">Item persediaan</a>
            <?php else: ?>
                <div class="nav-caption">MANAJEMEN</div>
                <a href="index.php?page=manager/rates">Tarif kamar</a>
                <a href="index.php?page=manager/rates/seasons">Tarif musiman</a>
                <a href="index.php?page=manager/inventory">Stok persediaan</a>
                <a href="index.php?page=manager/inventory/standards">Standar amenities</a>
                <a href="index.php?page=manager/inventory/usage">Riwayat stok</a>
                <a href="index.php?page=manager/audit-log">Audit log</a>
            <?php endif; ?>
        </nav>
        <div class="sidebar-bottom">
            <span class="user-avatar"><?= e(mb_substr($user['full_name'], 0, 1)) ?></span>
            <span class="user-summary"><?= e($user['full_name']) ?><small><?= e(ucfirst($user['role'])) ?></small></span>
        </div>
    </aside>
    <main class="main">
        <header class="topbar"><div><span class="eyebrow">HOTEL NUSANTARA / SISTEM OPERASIONAL</span><h1><?= e($title) ?></h1></div><div class="topbar-actions"><?php if ($user['role'] === 'receptionist'): ?><a class="shift-indicator <?= $openShift !== false ? 'shift-open' : 'shift-closed' ?>" href="index.php?page=front/shift"><?= $openShift !== false ? 'Shift terbuka' : 'Shift belum dibuka' ?></a><?php endif; ?>
            <form method="post" class="logout-form"><?= csrf_field() ?><input type="hidden" name="action" value="logout"><button class="button button-light" type="submit">Keluar</button></form>
        </div></header>
        <div class="content">
            <?php foreach (pull_flashes() as $message): ?>
                <div class="notice notice-<?= e($message['type']) ?>"><?= e($message['message']) ?></div>
            <?php endforeach; ?>
            <?php if ($errorMessage !== null): ?><div class="notice notice-error"><?= e($errorMessage) ?></div><?php endif; ?>
<?php else: ?>
    <main class="login-main">
        <?php if ($errorMessage !== null): ?><div class="notice notice-error"><?= e($errorMessage) ?></div><?php endif; ?>
<?php endif; ?>
